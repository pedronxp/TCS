import { cn } from '@/lib/utils';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Button } from '@/components/ui/Button';

export interface PortalMapPoint {
  id: string;
  protocol: string;
  status: string;
  address: string;
  formularioId: string | null;
  latitude: number | null;
  longitude: number | null;
  /** R1–R4 já normalizado; define a cor do marcador. */
  risk?: 'R1' | 'R2' | 'R3' | 'R4' | null;
}

// Preenchimento oficial da escala R1–R4 (00-fonte-de-verdade §3).
const RISK_FILL = { R1: '#1E7A4A', R2: '#F2C230', R3: '#DF6510', R4: '#C62A21' } as const;
const RISK_ON = { R1: '#FFFFFF', R2: '#2B2000', R3: '#1F0E00', R4: '#FFFFFF' } as const;
const RISK_LEGEND = [
  ['R4', 'Risco alto'],
  ['R3', 'Risco médio'],
  ['R2', 'Risco baixo'],
  ['R1', 'Sem risco'],
] as const;

type SelectionProps = { selectedId?: string | null; onSelect?: (id: string) => void };

type LocatedPortalMapPoint = PortalMapPoint & { latitude: number; longitude: number };
type MarkerEntry = { marker: maplibregl.Marker; signature: string };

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
  const markers = useRef(new Map<string, MarkerEntry>());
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
    const markerEntries = markers.current;
    return () => {
      observer.disconnect();
      markerEntries.forEach(({ marker }) => marker.remove());
      markerEntries.clear();
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const visibleIds = new Set(points.map((point) => point.id));
    markers.current.forEach(({ marker }, id) => {
      if (visibleIds.has(id)) return;
      marker.remove();
      markers.current.delete(id);
    });
    points.forEach((point) => {
      const selected = point.id === selectedId;
      const signature = `${markerSignature(point)}|${selected}|${latestSelect.current ? 'select' : 'popup'}`;
      const current = markers.current.get(point.id);
      if (current?.signature === signature) return;
      current?.marker.remove();
      markers.current.set(point.id, {
        marker: createMarker(point, selected, latestSelect.current ? (id) => latestSelect.current?.(id) : undefined).addTo(instance),
        signature,
      });
    });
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
        <div className="pointer-events-none absolute left-3 top-3 rounded-[10px] bg-card/95 px-3 py-2 text-xs shadow-card">
          <p className="mb-1 font-semibold">Risco</p>
          <ul className="space-y-1">
            {RISK_LEGEND.map(([code, label]) => (
              <li key={code} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: RISK_FILL[code] }} aria-hidden="true" />
                {code} · {label}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function createMarker(point: LocatedPortalMapPoint, selected = false, onSelect?: (id: string) => void) {
  const symbol = getPortalFormMarkerSymbol(point.formularioId);
  const risk = point.risk ?? null;
  const element = risk || symbol || onSelect ? createRiskMarkerElement(point, risk, symbol, selected, onSelect) : undefined;
  const marker = new maplibregl.Marker(element ? { element } : { color: '#2F708E', scale: 0.85 })
    .setLngLat([point.longitude, point.latitude]);
  if (onSelect) return marker;
  const popup = document.createElement('div');
  const title = document.createElement('strong');
  const detail = document.createElement('p');
  title.textContent = point.protocol;
  detail.textContent = `${point.status} · ${point.address}`;
  popup.append(title, detail);
  return marker.setPopup(new maplibregl.Popup({ offset: 18 }).setDOMContent(popup));
}

function createRiskMarkerElement(point: LocatedPortalMapPoint, risk: LocatedPortalMapPoint['risk'], symbol: string | null, selected: boolean, onSelect?: (id: string) => void) {
  const element = document.createElement(onSelect ? 'button' : 'span');
  const size = selected ? 'h-9 min-w-9' : 'h-7 min-w-7';
  element.className = `grid ${size} place-items-center rounded-full border-2 px-1 text-[11px] font-bold shadow-md`;
  element.style.background = risk ? RISK_FILL[risk] : 'hsl(var(--card))';
  element.style.color = risk ? RISK_ON[risk] : 'hsl(var(--foreground))';
  element.style.borderColor = selected ? 'hsl(var(--foreground))' : '#FFFFFF';
  element.textContent = risk ?? symbol ?? '•';
  if (onSelect && element instanceof HTMLButtonElement) {
    element.type = 'button';
    element.setAttribute('aria-label', `Marcador ${point.protocol}${risk ? `, ${risk}` : ''}`);
    element.setAttribute('aria-pressed', String(selected));
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      onSelect(point.id);
    });
  } else {
    element.setAttribute('aria-hidden', 'true');
  }
  return element;
}

function markerSignature(point: LocatedPortalMapPoint) {
  return [point.latitude, point.longitude, point.protocol, point.status, point.address, point.formularioId, point.risk ?? ''].join('|');
}

export function getPortalFormMarkerSymbol(formularioId: string | null | undefined) {
  switch (formularioId) {
    case 'inspecao_bueiro_drenagem_v1': return '▦';
    case 'risco_incendio_vegetacao_v1': return '🔥';
    case 'risco_inundacao_v1': return '💧';
    case 'avaliacao_arvore_cbmmg_v1': return '♣';
    default: return null;
  }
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
