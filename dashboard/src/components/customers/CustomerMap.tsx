import { useEffect, useMemo, useRef, useState } from 'react';
import { Layers3, Maximize2 } from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { CustomerMapPoint } from '@/types/domain';
import { Button } from '@/components/ui/Button';
import { createPinLayer, type MapPinItem, type PinLayer, type PinRisk } from '@/components/maps/pinLayer';
import { MapLegend } from '@/components/maps/MapLegend';
import { inspectionType } from '@/lib/inspectionTypes';

const rasterStyle: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    openstreetmap: {
      type: 'raster',
      tiles: [
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
        'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
      maxzoom: 19,
    },
  },
  layers: [{ id: 'openstreetmap', type: 'raster', source: 'openstreetmap', minzoom: 0, maxzoom: 22 }],
};

type LocatedPoint = CustomerMapPoint & { latitude: number; longitude: number };

const RISKS: Record<string, PinRisk> = { r1: 'r1', r2: 'r2', r3: 'r3', r4: 'r4', baixo: 'r1', medio: 'r2', alto: 'r3', critico: 'r4' };

export function CustomerMap({ points, forms, codes }: {
  points: CustomerMapPoint[];
  /** Formulário de cada vistoria, pelo id dela. */
  forms?: ReadonlyMap<string, string | null>;
  codes?: ReadonlyMap<string, string>;
}) {
  const node = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pinsRef = useRef<PinLayer | null>(null);
  const [mapError, setMapError] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const located = useMemo(
    () => points.filter(
      (point): point is LocatedPoint => typeof point.latitude === 'number'
        && Number.isFinite(point.latitude) && point.latitude >= -90 && point.latitude <= 90
        && typeof point.longitude === 'number'
        && Number.isFinite(point.longitude) && point.longitude >= -180 && point.longitude <= 180,
    ),
    [points],
  );
  const hasLocated = located.length > 0;
  const pins = useMemo<MapPinItem[]>(() => located.map((point) => ({
    id: point.id,
    lng: point.longitude,
    lat: point.latitude,
    type: inspectionType(forms?.get(point.id), codes),
    risk: RISKS[point.risk ?? ''] ?? null,
    protocol: point.protocol || null,
    date: point.occurred_at,
    address: point.address || 'Endereço protegido',
  })), [codes, forms, located]);

  useEffect(() => {
    if (!node.current || !hasLocated || mapRef.current) return;
    const firstPoint = located[0];
    const map = new maplibregl.Map({
      container: node.current,
      style: rasterStyle,
      center: [firstPoint.longitude, firstPoint.latitude],
      zoom: 12,
      minZoom: 3,
      maxZoom: 19,
      attributionControl: false,
    });
    mapRef.current = map;
    setMapReady(false);
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.once('load', () => { setMapError(false); setMapReady(true); });
    map.on('error', (event: maplibregl.ErrorEvent) => {
      if (event.error?.message?.toLowerCase().includes('style')) setMapError(true);
    });
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(node.current);

    return () => {
      resizeObserver.disconnect();
      pinsRef.current?.destroy();
      pinsRef.current = null;
      mapRef.current = null;
      map.remove();
    };
    // The map lifecycle follows only the empty/non-empty boundary; point changes are handled incrementally below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLocated]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    pinsRef.current ??= createPinLayer(map);
    pinsRef.current.update(pins, selectedId);
  }, [pins, selectedId]);

  function fitAll() {
    const map = mapRef.current;
    if (!map || !located.length) return;
    if (located.length === 1) {
      map.jumpTo({ center: [located[0].longitude, located[0].latitude], zoom: 14 });
      return;
    }
    const bounds = located.reduce(
      (nextBounds, point) => nextBounds.extend([point.longitude, point.latitude]),
      new maplibregl.LngLatBounds(),
    );
    map.fitBounds(bounds, { padding: 72, maxZoom: 15, duration: 0 });
  }

  function selectPoint(point: LocatedPoint) {
    setSelectedId(point.id);
    mapRef.current?.jumpTo({ center: [point.longitude, point.latitude] });
    pinsRef.current?.showDetails(point.id);
  }

  if (!located.length) {
    return (
      <section className="rounded-lg border border-dashed bg-card p-8 text-center" aria-label="Mapa das vistorias do cliente">
        <h3 className="text-sm font-semibold">Nenhuma vistoria com coordenadas válidas</h3>
        <p className="mt-2 text-sm text-muted-foreground">Os dados sem latitude e longitude válidas não foram estimados nem exibidos.</p>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-lg border bg-card" aria-label="Mapa das vistorias do cliente">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-info-soft text-info">
              <Layers3 className="h-4 w-4" aria-hidden="true" />
            </span>
            Cobertura geográfica
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {located.length} ponto{located.length === 1 ? '' : 's'} com coordenadas autorizadas
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={fitAll} disabled={!mapReady}>
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
          Enquadrar pontos
        </Button>
      </header>

      <div className="relative">
        <div ref={node} data-testid="customer-map" data-map-ready={mapReady} className="h-[520px] min-h-[360px] w-full bg-muted sm:h-[560px]" />
        {!mapReady && !mapError && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-background/60-[1px]" role="status">
            <span className="rounded-full border bg-card px-4 py-2 text-xs font-semibold shadow-sm">Carregando mapa…</span>
          </div>
        )}
        <MapLegend types={pins.map((pin) => pin.type)} className="absolute bottom-4 left-4 z-10" />
        {mapError && (
          <div className="absolute inset-x-4 top-4 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-foreground" role="alert">
            O mapa-base não respondeu. Use a lista textual de pontos abaixo.
          </div>
        )}
      </div>

      <div className="border-t p-4">
        <h3 className="text-sm font-semibold">Pontos em formato textual</h3>
        <p className="mt-1 text-xs text-muted-foreground">Selecione um item para localizar o mesmo ponto no mapa.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {located.map((point) => (
            <li key={point.id}>
              <Button type="button" variant="outline" className="h-auto w-full justify-start px-3 py-3 text-left" aria-pressed={selectedId === point.id} onClick={() => selectPoint(point)}>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{point.protocol || 'Vistoria'}</span>
                  <span className="mt-1 block truncate text-xs font-normal text-muted-foreground">
                    {point.address || 'Endereço protegido'} · risco {point.risk?.toUpperCase() || 'não informado'}
                  </span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
