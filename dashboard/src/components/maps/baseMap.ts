/**
 * Mapa-base dos três mapas do site. É vetorial (OpenFreeMap, dados do
 * OpenStreetMap, sem chave): ruas e nomes são desenhados na resolução da tela e
 * continuam nítidos em qualquer zoom. Se o serviço não responder, entra o mapa
 * de imagens do OpenStreetMap.
 */
import type * as maplibregl from 'maplibre-gl';

export const BASE_MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

const VECTOR_SOURCE = 'openmaptiles';
const FALLBACK_SOURCE = 'openstreetmap';

export const FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    [FALLBACK_SOURCE]: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxzoom: 19,
    },
  },
  layers: [{ id: FALLBACK_SOURCE, type: 'raster', source: FALLBACK_SOURCE }],
};

/** O estilo vem com nomes em inglês ("Brazil"); aqui vale o português, depois o nome local. */
const LABEL: maplibregl.ExpressionSpecification = ['coalesce', ['get', 'name:pt'], ['get', 'name'], ['get', 'name:latin']];

function labelsInPortuguese(map: maplibregl.Map) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol') continue;
    const field = layer.layout?.['text-field'];
    if (field && JSON.stringify(field).includes('name_en')) map.setLayoutProperty(layer.id, 'text-field', LABEL);
  }
}

/** Depois que o mapa já funcionou, quantos blocos seguidos precisam falhar para contar como queda do serviço. */
const FALHAS_SEGUIDAS = 4;

/** Liga os nomes em português e a troca para o mapa reserva. `onFail`: nem o reserva respondeu. */
export function watchBaseMap(map: maplibregl.Map, onFail?: () => void) {
  let styleLoaded = false;
  let fallback = false;
  let tileLoaded = false;
  let tileFailures = 0;

  const fail = () => {
    if (fallback) { onFail?.(); return; }
    fallback = true;
    tileLoaded = false;
    tileFailures = 0;
    map.setStyle(FALLBACK_STYLE, { diff: false });
  };
  // Um bloco que falha não derruba o mapa. Só conta quando nenhum abriu, ou quando vários falham em seguida.
  const checkTiles = () => {
    if (tileFailures >= (tileLoaded ? FALHAS_SEGUIDAS : 1)) fail();
  };
  const isBase = (sourceId?: string) => sourceId === (fallback ? FALLBACK_SOURCE : VECTOR_SOURCE);

  map.on('style.load', () => {
    styleLoaded = true;
    if (!fallback) labelsInPortuguese(map);
  });
  map.on('error', (event) => {
    const { sourceId, tile } = event as maplibregl.ErrorEvent & { sourceId?: string; tile?: unknown };
    if (tile) {
      if (isBase(sourceId)) tileFailures += 1;
      // A falha de um bloco não redesenha o mapa, então o 'idle' pode não vir depois dela.
      if (map.areTilesLoaded()) checkTiles();
      return;
    }
    if (!styleLoaded || isBase(sourceId)) fail();
  });
  map.on('data', (event) => {
    const { sourceId, tile } = event as maplibregl.MapSourceDataEvent;
    if (!tile || !isBase(sourceId)) return;
    tileLoaded = true;
    tileFailures = 0;
  });
  map.on('idle', checkTiles);
}
