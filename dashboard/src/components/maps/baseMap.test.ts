import { describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { FALLBACK_STYLE, watchBaseMap } from './baseMap';

function fakeMap() {
  const handlers: Record<string, (event?: unknown) => void> = {};
  const map = {
    on: (name: string, fn: () => void) => { handlers[name] = fn; },
    setStyle: vi.fn(),
    setLayoutProperty: vi.fn(),
    getStyle: () => ({
      layers: [
        { id: 'agua', type: 'fill' },
        { id: 'rua', type: 'symbol', layout: { 'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']] } },
        { id: 'rodovia', type: 'symbol', layout: { 'text-field': ['to-string', ['get', 'ref']] } },
      ],
    }),
  };
  return { map, emit: (name: string, event?: unknown) => handlers[name](event) };
}

describe('watchBaseMap', () => {
  it('põe os nomes em português sem mexer no número das rodovias', () => {
    const { map, emit } = fakeMap();
    watchBaseMap(map as unknown as maplibregl.Map);
    emit('style.load');
    expect(map.setLayoutProperty).toHaveBeenCalledOnce();
    expect(map.setLayoutProperty).toHaveBeenCalledWith('rua', 'text-field', expect.arrayContaining([['get', 'name:pt']]));
  });

  it('troca para o mapa reserva uma vez e só avisa se ele também falhar', () => {
    const { map, emit } = fakeMap();
    const onFail = vi.fn();
    watchBaseMap(map as unknown as maplibregl.Map, onFail);
    emit('error', { error: new Error('sem resposta') });
    expect(map.setStyle).toHaveBeenCalledExactlyOnceWith(FALLBACK_STYLE, { diff: false });
    expect(onFail).not.toHaveBeenCalled();
    emit('style.load');
    expect(map.setLayoutProperty).not.toHaveBeenCalled();
    emit('error', { error: new Error('sem resposta') });
    expect(map.setStyle).toHaveBeenCalledOnce();
    expect(onFail).toHaveBeenCalledOnce();
  });

  it('um bloco com falha não troca o mapa; a fonte inteira troca', () => {
    const { map, emit } = fakeMap();
    watchBaseMap(map as unknown as maplibregl.Map);
    emit('style.load');
    emit('error', { tile: {}, sourceId: 'openmaptiles' });
    emit('error', { error: new Error('ícone') });
    expect(map.setStyle).not.toHaveBeenCalled();
    emit('error', { sourceId: 'openmaptiles' });
    expect(map.setStyle).toHaveBeenCalledOnce();
  });
});
