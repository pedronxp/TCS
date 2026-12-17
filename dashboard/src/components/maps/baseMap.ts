/**
 * Mapa-base dos três mapas do site. É vetorial (OpenFreeMap, dados do
 * OpenStreetMap, sem chave): ruas e nomes são desenhados na resolução da tela e
 * continuam nítidos em qualquer zoom. Se o serviço não responder, entra o mapa
 * de imagens do OpenStreetMap.
 */
import type * as maplibregl from 'maplibre-gl';

export const BASE_MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

const VECTOR_SOURCE = 'openmaptiles';

export const FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    openstreetmap: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxzoom: 19,
    },
  },
  layers: [{ id: 'openstreetmap', type: 'raster', source: 'openstreetmap' }],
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

/** Liga os nomes em português e a troca para o mapa reserva. `onFail`: nem o reserva respondeu. */
export function watchBaseMap(map: maplibregl.Map, onFail?: () => void) {
  let styleLoaded = false;
  let fallback = false;

  map.on('style.load', () => {
    styleLoaded = true;
    if (!fallback) labelsInPortuguese(map);
  });
  map.on('error', (event) => {
    const { sourceId, tile } = event as maplibregl.ErrorEvent & { sourceId?: string; tile?: unknown };
    if (fallback) { onFail?.(); return; }
    // Um bloco que falha não derruba o mapa; só o estilo ou a fonte inteira.
    if (tile || (styleLoaded && sourceId !== VECTOR_SOURCE)) return;
    fallback = true;
    map.setStyle(FALLBACK_STYLE, { diff: false });
  });
}
