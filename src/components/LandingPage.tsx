import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  MapPin,
  Phone,
  Mail,
  ShieldCheck,
  Truck,
  ClipboardCheck,
  Wallet,
  BarChart3,
  Smartphone,
} from 'lucide-react';
import { formatKes, type PlanDto } from '../shared/types.ts';

interface LandingPageProps {
  onSignIn: () => void;
  signingIn: boolean;
  authError: string;
}

const INDUSTRIES = [
  'Water delivery businesses',
  'Cooking gas (LPG) suppliers',
  'Courier and parcel services',
  'Online retail stores',
  'Furniture delivery teams',
  'Small logistics operators',
  'Local distributors',
  'Own-fleet businesses',
];

const FAQS = [
  {
    q: 'Does DispatchPro support Kenya Shillings (KES) and M-Pesa?',
    a: 'Yes. All order values, delivery charges, expenses, and subscription plans default to Kenya Shillings (KES). You can track M-Pesa, cash, and bank transfer references, and plug in your M-Pesa Daraja API credentials on the server to confirm live STK Push callbacks. We never store customer M-Pesa PINs.',
  },
  {
    q: 'How does driver location tracking work?',
    a: 'Driver GPS is strictly opt-in. Drivers share their real location from their mobile browser only after granting device permission. DispatchPro never simulates moving pins or displays fabricated coordinates.',
  },
  {
    q: 'Can customers track their deliveries without creating an account?',
    a: 'Yes. Every order generates a unique tracking link you can share with the customer. It displays delivery status, timeline updates, and consented driver location without exposing private account information.',
  },
  {
    q: 'Can one business see another business’s orders or payments?',
    a: 'No. Every database table isolates records by business workspace and verifies the signed-in user’s role and membership on the server before returning or changing any data.',
  },
  {
    q: 'What happens if I outgrow my monthly delivery or driver limit?',
    a: 'DispatchPro checks your active plan limits whenever you register a new driver or create a delivery order. You can upgrade between Basic (KSh 799/mo), Business (KSh 1,499/mo), and Enterprise (KSh 2,999/mo) anytime from your subscription panel.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onSignIn, signingIn, authError }) => {
  const [plans, setPlans] = useState<PlanDto[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contact, setContact] = useState({
    name: '',
    businessName: '',
    email: '',
    phone: '',
    message: '',
  });
  const [contactStatus, setContactStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [contactMsg, setContactMsg] = useState('');

  useEffect(() => {
    fetch('/api/plans')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed'))))
      .then((data) => {
        if (Array.isArray(data.plans)) setPlans(data.plans);
      })
      .catch(() => {
        // Fallback only reflects documented base pricing if server is warming up
        setPlans([]);
      });
  }, []);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus('submitting');
    setContactMsg('');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contact),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send message.');
      setContactStatus('success');
      setContactMsg(data.message || 'Thank you. We will get back to you shortly.');
      setContact({ name: '', businessName: '', email: '', phone: '', message: '' });
    } catch (err) {
      setContactStatus('error');
      setContactMsg(err instanceof Error ? err.message : 'Unable to send message right now.');
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Bar Contract: exactly 3 zones (wordmark | 5 links | 1 primary CTA) */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#0B1528] whitespace-nowrap shrink-0"
          >
            DispatchPro
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-[#0B1528] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[#0B1528] transition-colors whitespace-nowrap shrink-0">
              How it works
            </a>
            <a href="#industries" className="hover:text-[#0B1528] transition-colors whitespace-nowrap shrink-0">
              Industries
            </a>
            <a href="#pricing" className="hover:text-[#0B1528] transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#faq" className="hover:text-[#0B1528] transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md hover:bg-[#13223D] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {signingIn ? 'Signing in...' : 'Sign In'}
          </button>
        </div>
      </header>

      {authError && (
        <div className="bg-red-50 border-b border-red-200 text-red-800 px-6 py-3 text-sm text-center">
          {authError}
        </div>
      )}

      <main id="top">
        {/* Hero Split */}
        <section className="border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-12 lg:py-20">
            <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-sm font-medium text-teal-700 mb-3">
                  Built for Kenyan delivery fleets · KES billing
                </p>
                <h1
                  className="font-display font-bold tracking-tight text-[#0B1528] leading-[1.08] mb-5"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
                >
                  Run every delivery, driver, and shilling from one workspace.
                </h1>
                <p className="text-base md:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
                  Replace paper notebooks, scattered WhatsApp groups, and manual spreadsheets.
                  DispatchPro brings order management, driver mobile updates, proof of delivery,
                  vehicle expenses, and M-Pesa payment records together for businesses across Kenya.
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={signingIn}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {signingIn ? 'Connecting...' : 'Start with Google'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#pricing"
                    className="px-4 py-3 text-sm font-semibold text-[#0B1528] hover:text-teal-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    View KES plans
                  </a>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-xl overflow-hidden bg-slate-900">
                  <img
                    src="/src/assets/images/hero_dispatch_kenya_1798527038081.jpg"
                    alt="Modern Kenyan delivery van and electric courier motorbike at a Nairobi logistics depot"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#081020]/55 via-transparent to-transparent" />
                  <p className="absolute bottom-4 left-5 right-5 text-xs font-medium text-white/95">
                    Nairobi &amp; regional operations · Vans, pickups, and courier bikes
                  </p>
                </div>
              </div>
            </div>

            {/* 4-column full-width summary strip below the split */}
            <div className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-8">
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums">8 statuses</p>
                <p className="text-sm text-slate-600 mt-1">Pending to delivered with full audit trail</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums">KSh 799</p>
                <p className="text-sm text-slate-600 mt-1">Starting monthly plan for small teams</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums">4 roles</p>
                <p className="text-sm text-slate-600 mt-1">Owner, Manager, Driver &amp; Super Admin</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums">Opt-in GPS</p>
                <p className="text-sm text-slate-600 mt-1">Real device location only when permitted</p>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities Asymmetric Bento */}
        <section id="features" className="py-16 lg:py-24 bg-[#F6F8FA] border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-sm font-medium text-teal-700 mb-2">Platform capabilities</p>
              <h2 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-[#0B1528]" style={{ textWrap: 'balance' }}>
                Designed around how Kenyan dispatch teams actually work.
              </h2>
            </div>

            <div className="grid lg:grid-cols-12 gap-6">
              {/* Wide photo card */}
              <article className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="h-64 bg-slate-100 overflow-hidden">
                  <img
                    src="/src/assets/images/industry_water_gas_1798527037276.jpg"
                    alt="Water dispensers and LPG cooking gas cylinders loaded onto a pickup truck"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 lg:p-8">
                  <p className="text-xs font-medium text-slate-500 mb-2">01. Orders &amp; dispatch</p>
                  <h3 className="font-display text-xl font-bold text-[#0B1528] mb-2">
                    Unique order numbers, driver assignment, and customer tracking links
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Capture customer phones, estates, delivery instructions, delivery charges, and order values
                    in Kenya Shillings. Every status change logs who made it and when, while customers receive
                    a clean read-only tracking link.
                  </p>
                </div>
              </article>

              {/* Stacked cards right */}
              <div className="lg:col-span-5 flex flex-col gap-6">
                <article className="bg-white border border-slate-200 rounded-xl p-6 flex-1">
                  <ClipboardCheck className="w-5 h-5 text-teal-600 mb-3" />
                  <p className="text-xs font-medium text-slate-500 mb-1">02. Proof of delivery</p>
                  <h3 className="font-display text-lg font-bold text-[#0B1528] mb-2">
                    Signatures, photos, and confirmation timestamps
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Drivers capture recipient signatures directly on their phone screen, attach delivery photos,
                    and note drop-off confirmations linked permanently to the order record.
                  </p>
                </article>
                <article className="bg-white border border-slate-200 rounded-xl p-6 flex-1">
                  <Smartphone className="w-5 h-5 text-teal-600 mb-3" />
                  <p className="text-xs font-medium text-slate-500 mb-1">03. Mobile driver portal</p>
                  <h3 className="font-display text-lg font-bold text-[#0B1528] mb-2">
                    Large touch controls built for the road
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Drivers see only their assigned drops, update progress with one tap, report delivery
                    issues immediately, and control their own GPS location sharing consent.
                  </p>
                </article>
              </div>

              {/* Lower row */}
              <article className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="h-52 bg-slate-100 overflow-hidden">
                  <img
                    src="/src/assets/images/industry_parcel_courier_1798527038117.jpg"
                    alt="Dispatcher scanning parcel orders in an urban warehouse"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6">
                  <p className="text-xs font-medium text-slate-500 mb-1">04. Fleet &amp; maintenance</p>
                  <h3 className="font-display text-lg font-bold text-[#0B1528] mb-2">
                    Keep vans, pickups, and bikes road-ready
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Track registration numbers, driver assignments, service schedules, upcoming maintenance
                    reminders, mileage, and fuel consumption per vehicle.
                  </p>
                </div>
              </article>

              <article className="lg:col-span-7 bg-[#0B1528] text-white rounded-xl p-6 lg:p-8 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-medium text-teal-400 mb-2">05. Financial control</p>
                  <h3 className="font-display text-2xl font-bold mb-3">
                    Know your true margin on every delivery day.
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed max-w-xl mb-8">
                    Reconcile M-Pesa, cash, and bank transfer payments against order totals, track partial
                    deposits and customer balances, and record fuel, maintenance, parking, and driver
                    allowances in one clear KES ledger.
                  </p>
                </div>
                <div className="grid sm:grid-cols-3 gap-6 pt-6 border-t border-white/15">
                  <div>
                    <Wallet className="w-4 h-4 text-teal-400 mb-2" />
                    <p className="text-sm font-semibold">Payment verification</p>
                    <p className="text-xs text-slate-300 mt-1">Daraja-ready structure with zero PIN storage</p>
                  </div>
                  <div>
                    <Truck className="w-4 h-4 text-teal-400 mb-2" />
                    <p className="text-sm font-semibold">Daily cost ledger</p>
                    <p className="text-xs text-slate-300 mt-1">Receipt uploads with daily, weekly &amp; monthly totals</p>
                  </div>
                  <div>
                    <BarChart3 className="w-4 h-4 text-teal-400 mb-2" />
                    <p className="text-sm font-semibold">CSV &amp; PDF reports</p>
                    <p className="text-xs text-slate-300 mt-1">Export driver, failed delivery &amp; revenue sheets</p>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* How it Works */}
        <section id="how-it-works" className="py-16 lg:py-24 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-sm font-medium text-teal-700 mb-2">Workflow</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#0B1528]">
                From order creation to confirmed payment in three steps.
              </h2>
            </div>

            <div className="grid md:grid-cols-3 gap-8">
              <div className="border-t border-slate-200 pt-6">
                <p className="font-mono text-sm font-medium text-teal-700 mb-2">01</p>
                <h3 className="font-display text-lg font-bold text-[#0B1528] mb-2">
                  Set up your business &amp; fleet
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Register your company profile, choose a KES subscription plan, add drivers with licence
                  details, and register your bikes, pickups, or vans.
                </p>
              </div>
              <div className="border-t border-slate-200 pt-6">
                <p className="font-mono text-sm font-medium text-teal-700 mb-2">02</p>
                <h3 className="font-display text-lg font-bold text-[#0B1528] mb-2">
                  Assign &amp; track every drop
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Create orders with unique numbers, assign drivers and vehicles, and let drivers progress
                  stops from Accepted to Picked Up, In Transit, and Delivered on mobile.
                </p>
              </div>
              <div className="border-t border-slate-200 pt-6">
                <p className="font-mono text-sm font-medium text-teal-700 mb-2">03</p>
                <h3 className="font-display text-lg font-bold text-[#0B1528] mb-2">
                  Confirm proof, payments &amp; margins
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Review captured customer signatures and photos, verify M-Pesa or cash collections, log
                  fuel expenses, and export operational reports.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Target Industries */}
        <section id="industries" className="py-16 lg:py-20 bg-[#F6F8FA] border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6">
            <div className="grid lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-4">
                <p className="text-sm font-medium text-teal-700 mb-2">Industries served</p>
                <h2 className="font-display text-3xl font-bold tracking-tight text-[#0B1528] mb-3">
                  Built for real local distribution teams.
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Whether you run two riders in Westlands or thirty vehicles across Nairobi, Mombasa,
                  Nakuru, and Kisumu, DispatchPro adapts to your dispatch workflow.
                </p>
              </div>
              <div className="lg:col-span-8 grid sm:grid-cols-2 gap-x-8 gap-y-4">
                {INDUSTRIES.map((industry) => (
                  <div
                    key={industry}
                    className="py-3.5 border-b border-slate-200 flex items-center gap-3 text-sm font-medium text-[#0B1528]"
                  >
                    <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>{industry}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Pricing Plans (Live from DB) */}
        <section id="pricing" className="py-16 lg:py-24 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-sm font-medium text-teal-700 mb-2">Simple KES pricing</p>
              <h2 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-[#0B1528]">
                Transparent monthly plans as your fleet grows.
              </h2>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {(plans.length > 0
                ? plans
                : [
                    {
                      id: 1,
                      slug: 'basic',
                      name: 'Basic',
                      description: 'For solo operators and small teams replacing notebooks.',
                      priceKes: 799,
                      maxDrivers: 2,
                      maxMonthlyDeliveries: 100,
                      features: [
                        'Up to 2 drivers',
                        'Up to 100 deliveries monthly',
                        'Basic order management',
                        'Basic reports',
                      ],
                      includesFleet: false,
                      includesExpenses: false,
                      includesAdvancedReports: false,
                      isActive: true,
                      sortOrder: 1,
                    },
                    {
                      id: 2,
                      slug: 'business',
                      name: 'Business',
                      description: 'For growing water, gas, courier, and retail teams.',
                      priceKes: 1499,
                      maxDrivers: 10,
                      maxMonthlyDeliveries: 1000,
                      features: [
                        'Up to 10 drivers',
                        'Up to 1,000 deliveries monthly',
                        'Fleet management',
                        'Expense management',
                        'Advanced reports',
                      ],
                      includesFleet: true,
                      includesExpenses: true,
                      includesAdvancedReports: true,
                      isActive: true,
                      sortOrder: 2,
                    },
                    {
                      id: 3,
                      slug: 'enterprise',
                      name: 'Enterprise',
                      description: 'For distributors needing full operational control.',
                      priceKes: 2999,
                      maxDrivers: 30,
                      maxMonthlyDeliveries: 10000,
                      features: [
                        'Up to 30 drivers',
                        'Higher delivery limits',
                        'Advanced analytics',
                        'Full operational management',
                        'Priority support',
                      ],
                      includesFleet: true,
                      includesExpenses: true,
                      includesAdvancedReports: true,
                      isActive: true,
                      sortOrder: 3,
                    },
                  ]
              ).map((plan) => {
                const isRecommended = plan.slug === 'business';
                return (
                  <div
                    key={plan.slug}
                    className={`rounded-xl p-7 flex flex-col justify-between border ${
                      isRecommended
                        ? 'bg-[#0B1528] text-white border-[#0B1528]'
                        : 'bg-white text-slate-900 border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2 mb-2">
                        <h3 className="font-display text-xl font-bold">{plan.name}</h3>
                        {isRecommended && (
                          <span className="text-xs font-medium text-teal-400">Most chosen</span>
                        )}
                      </div>
                      <p className={`text-sm mb-6 ${isRecommended ? 'text-slate-300' : 'text-slate-600'}`}>
                        {plan.description}
                      </p>
                      <div className="mb-6 pb-6 border-b border-current/15">
                        <span className="font-mono text-3xl font-bold tabular-nums">
                          {formatKes(plan.priceKes)}
                        </span>
                        <span className={`text-sm ml-1 ${isRecommended ? 'text-slate-300' : 'text-slate-500'}`}>
                          / month
                        </span>
                      </div>
                      <ul className="space-y-3 text-sm mb-8">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <Check className={`w-4 h-4 shrink-0 mt-0.5 ${isRecommended ? 'text-teal-400' : 'text-teal-600'}`} />
                            <span className={isRecommended ? 'text-slate-100' : 'text-slate-700'}>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={onSignIn}
                      className={`w-full py-2.5 px-4 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                        isRecommended
                          ? 'bg-teal-500 hover:bg-teal-400 text-[#0B1528]'
                          : 'bg-[#0B1528] hover:bg-[#13223D] text-white'
                      }`}
                    >
                      Get started with {plan.name}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Demonstration Testimonials — clearly labeled */}
        <section className="py-16 lg:py-20 bg-[#F6F8FA] border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6">
            <div className="mb-10">
              <p className="text-sm font-medium text-teal-700 mb-1">
                Example customer scenarios · Demonstration content
              </p>
              <h2 className="font-display text-2xl lg:text-3xl font-bold text-[#0B1528]">
                How Kenyan teams put DispatchPro to work
              </h2>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <blockquote className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
                <p className="text-sm text-slate-700 leading-relaxed mb-6">
                  “Before moving off paper delivery books, reconciling 20L water bottle drops against M-Pesa
                  messages took every evening. Now drivers confirm each drop with a signature on their phone
                  and our unpaid balances stay visible by customer.”
                </p>
                <footer className="flex items-center gap-3.5">
                  <img
                    src="/src/assets/images/avatar_business_owner_1798527037756.jpg"
                    alt="Demonstration profile portrait"
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover bg-slate-200"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#0B1528]">David Ochieng (Demo)</p>
                    <p className="text-xs text-slate-500">Owner, PureSpring Water Distributors · Nairobi</p>
                  </div>
                </footer>
              </blockquote>

              <blockquote className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
                <p className="text-sm text-slate-700 leading-relaxed mb-6">
                  “Assigning our pickup trucks and logging diesel receipts alongside each service date stopped
                  surprise breakdowns on Mombasa Road. The weekly CSV report saves our accounts team hours
                  every Friday.”
                </p>
                <footer className="flex items-center gap-3.5">
                  <img
                    src="/src/assets/images/avatar_ops_manager_1798527039008.jpg"
                    alt="Demonstration profile portrait"
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover bg-slate-200"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#0B1528]">Faith Mutua (Demo)</p>
                    <p className="text-xs text-slate-500">Operations Manager, SwiftGas &amp; Parcel · Syokimau</p>
                  </div>
                </footer>
              </blockquote>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="py-16 lg:py-24 border-b border-slate-200">
          <div className="max-w-3xl mx-auto px-6">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#0B1528] mb-8">
              Frequently asked questions
            </h2>
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left font-medium text-[#0B1528] hover:text-teal-700 cursor-pointer"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {open && <p className="pb-5 text-sm text-slate-600 leading-relaxed">{item.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Contact */}
        <section id="contact" className="py-16 lg:py-24 bg-[#F6F8FA]">
          <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-10">
            <div className="lg:col-span-5">
              <p className="text-sm font-medium text-teal-700 mb-2">Contact sales &amp; onboarding</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#0B1528] mb-4">
                Talk to our team in Nairobi.
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-8">
                Need help setting up your vehicles, configuring M-Pesa Daraja callbacks, or onboarding a
                larger distribution fleet? Send us a message below.
              </p>
              <div className="space-y-4 text-sm text-slate-700">
                <div className="flex items-center gap-3">
                  <MapPin className="w-4 h-4 text-teal-600" />
                  <span>Westlands Commercial District, Nairobi, Kenya</span>
                </div>
                <div className="flex items-center gap-3">
                  <Phone className="w-4 h-4 text-teal-600" />
                  <span>+254 700 000 410 (Mon–Sat, 8:00–18:00 EAT)</span>
                </div>
                <div className="flex items-center gap-3">
                  <Mail className="w-4 h-4 text-teal-600" />
                  <span>hello@dispatchpro.co.ke</span>
                </div>
              </div>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 lg:p-8 space-y-4"
            >
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Full name</label>
                  <input
                    required
                    type="text"
                    value={contact.name}
                    onChange={(e) => setContact({ ...contact, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                    placeholder="Jane Kamau"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Business name</label>
                  <input
                    type="text"
                    value={contact.businessName}
                    onChange={(e) => setContact({ ...contact, businessName: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                    placeholder="Kilimani Water & Gas"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Email address</label>
                  <input
                    required
                    type="email"
                    value={contact.email}
                    onChange={(e) => setContact({ ...contact, email: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                    placeholder="jane@business.co.ke"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Phone number</label>
                  <input
                    required
                    type="tel"
                    value={contact.phone}
                    onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                    placeholder="+254 712 345 678"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">How can we help?</label>
                <textarea
                  required
                  rows={4}
                  value={contact.message}
                  onChange={(e) => setContact({ ...contact, message: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  placeholder="Tell us about your fleet size and delivery volume..."
                />
              </div>

              {contactStatus === 'success' && (
                <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2">
                  {contactMsg}
                </p>
              )}
              {contactStatus === 'error' && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2">
                  {contactMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={contactStatus === 'submitting'}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#0B1528] hover:bg-[#13223D] rounded-md transition-colors disabled:opacity-60 cursor-pointer"
              >
                {contactStatus === 'submitting' ? 'Sending...' : 'Send inquiry'}
              </button>
            </form>
          </div>
        </section>
      </main>

      <footer className="bg-[#0B1528] text-slate-300 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm">
          <div>
            <p className="font-display font-bold text-white">DispatchPro</p>
            <p className="text-xs text-slate-400 mt-1">
              Delivery, fleet &amp; operations platform · Kenya
            </p>
          </div>
          <div className="flex flex-wrap gap-6 text-xs text-slate-400">
            <a href="#features" className="hover:text-white">Features</a>
            <a href="#pricing" className="hover:text-white">Pricing</a>
            <a href="#faq" className="hover:text-white">FAQ</a>
            <a href="#contact" className="hover:text-white">Contact</a>
          </div>
        </div>
      </footer>
    </div>
  );
};
