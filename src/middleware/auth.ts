import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, and } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import {
  users,
  businessMemberships,
  businesses,
  drivers,
} from '../db/schema.ts';

export type AppUser = typeof users.$inferSelect;
export type AppBusiness = typeof businesses.$inferSelect;
export type AppMembership = typeof businessMemberships.$inferSelect;

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: AppUser;
  business?: AppBusiness;
  membership?: AppMembership;
}

const DEFAULT_SUPER_ADMINS = new Set(
  [
    'evanswarui35@gmail.com',
    ...(process.env['SUPER_ADMIN_EMAILS'] ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  ].map((s) => s.toLowerCase()),
);

export function sanitizeDbError(error: unknown, fallback = 'Database operation failed. Please try again.'): Error {
  console.error('[DB]', error);
  return new Error(fallback, { cause: error });
}

export async function upsertAuthenticatedUser(decoded: DecodedIdToken): Promise<AppUser> {
  const email = (decoded.email ?? '').toLowerCase();
  const fullName = decoded.name ?? email.split('@')[0] ?? 'User';
  const avatarUrl = decoded.picture ?? '';
  const shouldBeSuperAdmin = email !== '' && DEFAULT_SUPER_ADMINS.has(email);

  try {
    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      const nextSuperAdmin = existing.isSuperAdmin || shouldBeSuperAdmin;
      const [updated] = await db
        .update(users)
        .set({
          email: email || existing.email,
          avatarUrl: avatarUrl || existing.avatarUrl,
          fullName: existing.fullName || fullName,
          isSuperAdmin: nextSuperAdmin,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning();
      return updated;
    }

    const [inserted] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        fullName,
        avatarUrl,
        isSuperAdmin: shouldBeSuperAdmin,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();

    // Auto-link any invited driver records matching this user's email
    if (email) {
      const matchingDrivers = await db
        .select()
        .from(drivers)
        .where(eq(drivers.email, email));
      for (const drv of matchingDrivers) {
        if (!drv.userId) {
          await db
            .update(drivers)
            .set({ userId: inserted.id })
            .where(eq(drivers.id, drv.id));
          await db
            .insert(businessMemberships)
            .values({
              businessId: drv.businessId,
              userId: inserted.id,
              role: 'driver',
              isActive: drv.status === 'active',
            })
            .onConflictDoNothing();
        }
      }
    }

    return inserted;
  } catch (error) {
    throw sanitizeDbError(error, 'Failed to sync user account.');
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await upsertAuthenticatedUser(decoded);
    if (dbUser.isSuspended) {
      res.status(403).json({ error: 'This account has been suspended. Contact support.' });
      return;
    }
    req.firebaseUser = decoded;
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('[Auth] Token verification error:', error);
    res.status(401).json({ error: 'Invalid or expired sign-in session. Please sign in again.' });
  }
};

export const requireBusiness = (allowedRoles?: Array<'owner' | 'manager' | 'driver'>) => {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.dbUser) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const requestedBizIdHeader = req.headers['x-business-id'];
      const requestedBizId = requestedBizIdHeader ? Number(requestedBizIdHeader) : null;

      let memberships = await db
        .select({
          membership: businessMemberships,
          business: businesses,
        })
        .from(businessMemberships)
        .innerJoin(businesses, eq(businessMemberships.businessId, businesses.id))
        .where(
          and(
            eq(businessMemberships.userId, req.dbUser.id),
            eq(businessMemberships.isActive, true),
          ),
        );

      if (requestedBizId && Number.isInteger(requestedBizId)) {
        const match = memberships.find((m) => m.business.id === requestedBizId);
        if (!match) {
          res.status(403).json({ error: 'You do not have access to this business workspace.' });
          return;
        }
        memberships = [match];
      }

      if (memberships.length === 0) {
        res.status(404).json({ error: 'No business workspace found. Please complete onboarding.' });
        return;
      }

      const active = memberships[0];
      if (active.business.status === 'suspended' && !req.dbUser.isSuperAdmin) {
        res.status(403).json({ error: 'This business workspace is currently suspended.' });
        return;
      }

      if (
        allowedRoles &&
        !allowedRoles.includes(active.membership.role as 'owner' | 'manager' | 'driver')
      ) {
        res.status(403).json({ error: 'You do not have permission for this action.' });
        return;
      }

      req.business = active.business;
      req.membership = active.membership;
      next();
    } catch (error) {
      console.error('[RBAC] Business lookup failed:', error);
      res.status(500).json({ error: 'Failed to verify workspace permissions.' });
    }
  };
};

export const requireSuperAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.dbUser || !req.dbUser.isSuperAdmin) {
    res.status(403).json({ error: 'Super Administrator access is required.' });
    return;
  }
  next();
};

// Lightweight in-memory sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(bucket: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

// Validate Origin header on state-changing routes when provided (CSRF defense-in-depth)
export function validateOrigin(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host || '';
  if (!host) {
    next();
    return;
  }
  try {
    const parsedOrigin = new URL(origin);
    const allowedHosts = host.split(',').map((h) => h.trim().toLowerCase());
    if (
      allowedHosts.includes(parsedOrigin.host.toLowerCase()) ||
      parsedOrigin.hostname === 'localhost' ||
      parsedOrigin.hostname === '127.0.0.1'
    ) {
      next();
      return;
    }
  } catch {
    // malformed origin
  }
  res.status(403).json({ error: 'Request origin is not permitted.' });
}
