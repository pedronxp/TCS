import { cn } from '@/lib/utils';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Button } from '@/components/ui/Button';
import { createPinLayer, type MapPinItem, type PinLayer, type PinRisk } from '@/components/maps/pinLayer';
import { MapLegend } from '@/components/maps/MapLegend';
import type { InspectionTypeKey } from '@/lib/inspectionTypes';

export interface PortalMapPoint {
  id: string;
  protocol: string;
  status: string;
  address: string;
  formularioId: string | null;
  /** Tipo já resolvido; sem ele o pino usa o desenho genérico. */
  type?: InspectionTypeKey;
  date?: string | null;
  agentName?: string | null;
  latitude: number | null;
  longitude: number | null;
  /** R1–R4 já normalizado; define a cor do marcador. */
  risk?: 'R1' | 'R2' | 'R3' | 'R4' | null;
}

type SelectionProps = { selectedId?: string | null; onSelect?: (id: string) => void };

type LocatedPortalMapPoint = PortalMapPoint & { latitude: number; longitude: number };

const toPin = (point: LocatedPortalMapPoint): MapPinItem => ({
  id: point.id,
  lng: point.longitude,
  lat: point.latitude,
  type: point.type ?? 'generico',
  risk: (point.risk?.toLowerCase() ?? null) as PinRisk,
  protocol: point.protocol,
  date: point.date ?? null,
  responsible: point.agentName,
  address: point.address,
});

const rasterStyle: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    openstreetmap: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
      maxzoom: 19,
    },
  },
  layers: [{ id: 'openstreetmap', type: 'raster', source: 'openstreetmap' }],
};

export function PortalMap({ points, selectedId = null, onSelect, fill = false }: { points: PortalMapPoint[]; fill?: boolean } & SelectionProps) {
  const located = useMemo(
    () => points.filter((point): point is LocatedPortalMapPoint =>
      typeof point.latitude === 'number'
      && Number.isFinite(point.latitude)
      && point.latitude >= -90
      && point.latitude <= 90
      && typeof point.longitude === 'number'
      && Number.isFinite(point.longitude)
      && point.longitude >= -180
      && point.longitude <= 180),
    [points],
  );

  if (located.length === 0) {
    return <div className={cn('grid min-h-80 place-items-center bg-card p-8 text-center text-sm text-muted-foreground', fill ? 'h-full' : 'rounded-lg shadow-card')}>Nenhuma vistoria com coordenadas neste escopo.</div>;
  }
  return <PortalMapCanvas points={located} selectedId={selectedId} onSelect={onSelect} fill={fill} />;
}

function PortalMapCanvas({ points, selectedId, onSelect, fill = false }: { points: LocatedPortalMapPoint[]; fill?: boolean } & SelectionProps) {
  const latestSelect = useRef(onSelect);
  useEffect(() => {
    latestSelect.current = onSelect;
  }, [onSelect]);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const pins = useRef<PinLayer | null>(null);
  const latestPoints = useRef(points);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    latestPoints.current = points;
  }, [points]);

  useEffect(() => {
    if (!container.current) return;
    const firstPoint = latestPoints.current[0];
    const instance = new maplibregl.Map({
      container: container.current,
      style: rasterStyle,
      center: [firstPoint.longitude, firstPoint.latitude],
      zoom: 12,
      attributionControl: false,
    });
    map.current = instance;
    instance.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    instance.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    instance.once('load', () => {
      fitMapToPoints(instance, latestPoints.current);
      setReady(true);
      setFailed(false);
    });
    instance.on('error', () => setFailed(true));
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      pins.current?.destroy();
      pins.current = null;
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    pins.current ??= createPinLayer(instance);
    pins.current.update(points.map(toPin), selectedId, latestSelect.current ? { onSelect: (id) => latestSelect.current?.(id) } : {});
  }, [points, selectedId]);

  function fit() {
    if (!map.current) return;
    fitMapToPoints(map.current, points);
  }
  return (
    <section className={cn('overflow-hidden bg-card', fill ? 'h-full' : 'rounded-lg shadow-card')} aria-label="Mapa de vistorias">
      <div className={cn('relative', fill && 'h-full')}>
        <div ref={container} className={cn('portal-map w-full bg-secondary', fill ? 'h-full' : 'h-[520px] min-h-[360px]')} data-map-ready={ready} />
        {!ready && !failed && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-background/60"><span className="rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold">Carregando mapa…</span></div>}
        {failed && <p className="absolute inset-x-4 top-4 rounded-md border border-warning/30 bg-warning-soft p-3 text-sm text-foreground">O mapa-base não respondeu. Use a lista de vistorias.</p>}
        <Button variant="secondary" size="sm" className="absolute right-[52px] top-3 bg-card shadow-card" onClick={fit}><Maximize2 aria-hidden="true" />Enquadrar</Button>
        <MapLegend types={points.map((point) => point.type ?? 'generico')} className="absolute left-3 top-3 z-10" />
      </div>
    </section>
  );
}

function fitMapToPoints(instance: maplibregl.Map, points: LocatedPortalMapPoint[]) {
  if (points.length === 1) {
    instance.jumpTo({ center: [points[0].longitude, points[0].latitude], zoom: 12 });
    return;
  }
  const bounds = points.reduce(
    (next, point) => next.extend([point.longitude, point.latitude]),
    new maplibregl.LngLatBounds(),
  );
  instance.fitBounds(bounds, { padding: 64, maxZoom: 15, duration: 0 });
}
