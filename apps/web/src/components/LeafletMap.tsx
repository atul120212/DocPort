'use client';

import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

export interface MapPinItem {
  id: string;
  title: string;
  subtitle?: string;
  lat: number;
  lng: number;
}

export function LeafletMap({
  pins,
  center = [27.8974, 78.088],
  zoom = 13,
  heightClass = 'h-72',
  draggable = false,
  onPinDrag,
}: {
  pins: MapPinItem[];
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  draggable?: boolean;
  onPinDrag?: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (cancelled || !containerRef.current) return;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }

      const first = pins[0];
      const mapCenter: [number, number] = first ? [first.lat, first.lng] : center;
      const map = L.map(containerRef.current).setView(mapCenter, zoom);
      mapRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      const icon = L.divIcon({
        className: 'adf-map-pin',
        html: `<div style="width:26px;height:26px;border-radius:50%;background:#059669;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      for (const pin of pins) {
        const marker = L.marker([pin.lat, pin.lng], { icon, draggable }).addTo(map);
        marker.bindPopup(
          `<strong>${pin.title}</strong>${pin.subtitle ? `<br/><span>${pin.subtitle}</span>` : ''}`,
        );
        if (draggable && onPinDrag) {
          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            onPinDrag(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
          });
        }
      }
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [JSON.stringify(pins), draggable]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${heightClass}`}
      aria-label="OpenStreetMap clinic locations"
    />
  );
}
