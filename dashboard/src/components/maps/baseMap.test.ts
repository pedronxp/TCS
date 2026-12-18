import { describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { FALLBACK_STYLE, setBundledMapWorker, watchBaseMap } from './baseMap';

function fakeMap() {
  const handlers: Record<string, (event?: unknown) => void> = {};
  const map = {
    on: (name: string, fn: () => void) => { handlers[name] = fn; },
    setStyle: vi.fn(),
    areTilesLoaded: vi.fn(() => false),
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
    emit('error', { error: new Error('sem resposta'), sourceId: 'openstreetmap' });
    expect(map.setStyle).toHaveBeenCalledOnce();
    expect(onFail).toHaveBeenCalledOnce();
  });

  it('um bloco com falha não troca o mapa; a fonte inteira troca', () => {
    const { map, emit } = fakeMap();
    watchBaseMap(map as unknown as maplibregl.Map);
    emit('style.load');
    emit('data', { tile: {}, sourceId: 'openmaptiles' });
    emit('error', { tile: {}, sourceId: 'openmaptiles' });
    emit('idle');
    emit('error', { error: new Error('ícone') });
    expect(map.setStyle).not.toHaveBeenCalled();
    emit('error', { sourceId: 'openmaptiles' });
    expect(map.setStyle).toHaveBeenCalledOnce();
  });

  it('troca quando o estilo abre mas nenhum bloco responde, e avisa se o reserva também não abrir', () => {
    const { map, emit } = fakeMap();
    const onFail = vi.fn();
    watchBaseMap(map as unknown as maplibregl.Map, onFail);
    emit('style.load');
    emit('error', { tile: {}, sourceId: 'openmaptiles' });
    expect(map.setStyle).not.toHaveBeenCalled();
    emit('idle');
    expect(map.setStyle).toHaveBeenCalledOnce();
    emit('idle');
    expect(onFail).not.toHaveBeenCalled();
    emit('error', { tile: {}, sourceId: 'openstreetmap' });
    emit('idle');
    expect(onFail).toHaveBeenCalledOnce();
  });

  it('troca quando o serviço cai no meio do uso', () => {
    const { map, emit } = fakeMap();
    watchBaseMap(map as unknown as maplibregl.Map);
    emit('style.load');
    emit('data', { tile: {}, sourceId: 'openmaptiles' });
    for (let i = 0; i < 3; i += 1) emit('error', { tile: {}, sourceId: 'openmaptiles' });
    map.areTilesLoaded.mockReturnValue(true);
    expect(map.setStyle).not.toHaveBeenCalled();
    emit('error', { tile: {}, sourceId: 'openmaptiles' });
    expect(map.setStyle).toHaveBeenCalledOnce();
  });
});

describe('setBundledMapWorker', () => {
  it('aponta o mapa para o arquivo auxiliar empacotado pelo build', () => {
    const setWorkerUrl = vi.fn();
    setBundledMapWorker({ setWorkerUrl });
    expect(setWorkerUrl).toHaveBeenCalledTimes(1);
    expect(setWorkerUrl.mock.calls[0][0]).toMatch(/maplibre-gl-worker/);
  });

  it('não quebra quando a biblioteca não tem essa função', () => {
    expect(() => setBundledMapWorker({})).not.toThrow();
  });
});
