import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapMarkerPoint {
  id: string | number;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
}

interface MapPanelProps {
  markers: MapMarkerPoint[];
  heightClass?: string;
  emptyMessage?: string;
}

export const MapPanel: React.FC<MapPanelProps> = ({
  markers,
  heightClass = 'h-96',
  emptyMessage = 'No real driver GPS coordinates shared yet. Drivers must explicitly grant location permission on their mobile device.',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [-1.2921, 36.8219], // Nairobi city center default viewport
      zoom: 12,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (markers.length === 0) return;

    const bounds: L.LatLngExpression[] = [];
    for (const m of markers) {
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) continue;
      const pos: L.LatLngExpression = [m.lat, m.lng];
      bounds.push(pos);

      const icon = L.divIcon({
        className: 'custom-dispatch-pin',
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:#0D9488;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(11,21,40,0.35);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      const marker = L.marker(pos, { icon }).addTo(layer);
      const popupEl = document.createElement('div');
      const titleEl = document.createElement('strong');
      titleEl.textContent = m.label;
      popupEl.appendChild(titleEl);
      if (m.sublabel) {
        const subEl = document.createElement('div');
        subEl.style.fontSize = '12px';
        subEl.style.color = '#475569';
        subEl.textContent = m.sublabel;
        popupEl.appendChild(subEl);
      }
      marker.bindPopup(popupEl);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 15);
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 15 });
    }
  }, [markers]);

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 bg-slate-100`}>
      <div ref={containerRef} className="w-full h-full" />
      {markers.length === 0 && (
        <div className="absolute bottom-3 left-3 right-3 bg-white/95 backdrop-blur border border-slate-200 rounded-lg px-4 py-2.5 text-xs text-slate-700 z-[4]">
          {emptyMessage}
        </div>
      )}
    </div>
  );
};
