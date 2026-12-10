import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { JourneyLeg, StopSummary, TransportMode } from '../models/domain';

interface RouteMapProps {
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  stops?: StopSummary[];
  legs?: JourneyLeg[];
  originPoint?: { label: string; lat: number; lon: number };
  destPoint?: { label: string; lat: number; lon: number };
  onStopSelect?: (stop: StopSummary) => void;
}

const MODE_COLORS: Record<TransportMode, string> = {
  walk: '#64748B',
  bus: '#F59E0B',
  metro: '#2563EB',
  rail: '#10B981',
  auto: '#06B6D4',
  cab: '#8B5CF6',
  bike_taxi: '#EC4899',
};

export function RouteMap({
  center = [18.5204, 73.8567],
  zoom = 12,
  heightClass = 'h-56',
  stops = [],
  legs = [],
  originPoint,
  destPoint,
  onStopSelect,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;
    // Skip Leaflet canvas initialization in headless jsdom without layout
    if (navigator.userAgent.includes('jsdom')) return;

    if (!mapRef.current) {
      mapRef.current = L.map(el, {
        center,
        zoom,
        zoomControl: true,
        attributionControl: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(mapRef.current);
    }

    const map = mapRef.current;
    const layerGroup = L.layerGroup().addTo(map);
    const boundsPoints: [number, number][] = [];

    stops.forEach((stop) => {
      const color =
        stop.provider_code === 'pune_metro'
          ? '#2563EB'
          : stop.provider_code === 'indian_railways'
            ? '#10B981'
            : '#F59E0B';
      const marker = L.circleMarker([stop.lat, stop.lon], {
        radius: 6,
        color: '#FFFFFF',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      });
      marker.bindTooltip(stop.name);
      if (onStopSelect) {
        marker.on('click', () => onStopSelect(stop));
      }
      marker.addTo(layerGroup);
      boundsPoints.push([stop.lat, stop.lon]);
    });

    legs.forEach((leg) => {
      if (leg.coordinates.length >= 2) {
        L.polyline(leg.coordinates, {
          color: MODE_COLORS[leg.mode] ?? '#2563EB',
          weight: leg.mode === 'walk' ? 3 : 5,
          dashArray: leg.mode === 'walk' ? '6,6' : undefined,
        }).addTo(layerGroup);
        leg.coordinates.forEach((pt) => boundsPoints.push(pt));
      }
    });

    if (originPoint) {
      L.circleMarker([originPoint.lat, originPoint.lon], {
        radius: 7,
        color: '#FFFFFF',
        weight: 2,
        fillColor: '#10B981',
        fillOpacity: 1,
      })
        .bindTooltip(`Origin: ${originPoint.label}`)
        .addTo(layerGroup);
      boundsPoints.push([originPoint.lat, originPoint.lon]);
    }

    if (destPoint) {
      L.circleMarker([destPoint.lat, destPoint.lon], {
        radius: 7,
        color: '#FFFFFF',
        weight: 2,
        fillColor: '#EF4444',
        fillOpacity: 1,
      })
        .bindTooltip(`Destination: ${destPoint.label}`)
        .addTo(layerGroup);
      boundsPoints.push([destPoint.lat, destPoint.lon]);
    }

    if (boundsPoints.length >= 2) {
      map.fitBounds(boundsPoints, { padding: [24, 24], maxZoom: 14 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 14);
    }

    return () => {
      layerGroup.remove();
    };
  }, [center, zoom, stops, legs, originPoint, destPoint, onStopSelect]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-label="Interactive Pune transit map"
      className={`w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-900 ${heightClass}`}
    />
  );
}
