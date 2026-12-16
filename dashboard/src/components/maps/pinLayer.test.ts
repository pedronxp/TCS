// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinLayer, groupPins, pinLabel, type MapPinItem } from './pinLayer';

const mocks = vi.hoisted(() => ({ markers: [] as HTMLElement[], popups: [] as HTMLElement[] }));

vi.mock('maplibre-gl', () => ({
  Marker: class {
    el: HTMLElement;
    constructor({ element }: { element: HTMLElement }) { this.el = element; }
    setLngLat() { return this; }
    addTo() { mocks.markers.push(this.el); return this; }
    remove() { mocks.markers.splice(mocks.markers.indexOf(this.el), 1); }
  },
  Popup: class {
    el?: HTMLElement;
    setLngLat() { return this; }
    setDOMContent(el: HTMLElement) { this.el = el; return this; }
    addTo() { mocks.popups.push(this.el!); return this; }
    remove() {}
  },
  LngLatBounds: class { extend() { return this; } },
}));

const item = (id: string, extra: Partial<MapPinItem> = {}): MapPinItem => ({
  id, lng: 0, lat: 0, type: 'risco_inundacao', risk: 'r2', protocol: `TCS-${id}`, date: '2026-01-02', responsible: 'Fulano', ...extra,
});
const map = { project: ([lng, lat]: [number, number]) => ({ x: lng * 1000, y: lat * 1000 }), getZoom: () => 12, fitBounds: vi.fn(), on: vi.fn(), off: vi.fn() };

beforeEach(() => { mocks.markers.length = 0; mocks.popups.length = 0; map.fitBounds.mockClear(); });

describe('pino dos mapas', () => {
  it('diz tipo, risco, protocolo e data no rótulo; agendamento não tem risco', () => {
    expect(pinLabel(item('1'))).toBe('Alagamento e inundação, R2 — Risco baixo, TCS-1, 02/01/2026');
    expect(pinLabel(item('2', { type: 'agendamento', risk: null }))).toBe('Agendamento, TCS-2, 02/01/2026');
  });

  it('agrupa só o que fica perto na tela', () => {
    const groups = groupPins([item('1'), item('2', { lng: 0.01 }), item('3', { lng: 1 })], (p) => ({ x: p.lng * 1000, y: 0 }));
    expect(groups.map((group) => group.length)).toEqual([2, 1]);
  });

  it('é um botão de teclado: abre os detalhes e usa desenho escuro no R2', () => {
    createPinLayer(map as never).update([item('1')]);
    const pin = mocks.markers[0] as HTMLButtonElement;
    expect(pin.tagName).toBe('BUTTON');
    expect(pin.innerHTML).toContain('#2B2000');
    pin.click();
    expect(mocks.popups[0].textContent).toContain('Responsável: Fulano');
    expect(mocks.popups[0].textContent).toContain('TCS-1');
  });

  it('R1, R3 e R4 usam desenho branco', () => {
    createPinLayer(map as never).update([item('1', { risk: 'r3' })]);
    expect(mocks.markers[0].innerHTML).toContain('stroke="#FFFFFF"');
    expect(mocks.markers[0].innerHTML).not.toContain('#1F0E00');
  });

  it('mesma coordenada abre lista e escolher um item seleciona', () => {
    const onSelect = vi.fn();
    createPinLayer(map as never).update([item('1'), item('2', { risk: 'r4' })], null, { onSelect });
    const group = mocks.markers[0];
    expect(group.getAttribute('aria-label')).toContain('Grupo de 2 registros');
    expect(group.innerHTML).toContain('#C62A21');
    group.click();
    mocks.popups[0].querySelectorAll('button')[1].click();
    expect(onSelect).toHaveBeenCalledWith('2');
    expect(map.fitBounds).not.toHaveBeenCalled();
  });

  it('pontos diferentes aproximam o mapa', () => {
    createPinLayer(map as never).update([item('1'), item('2', { lng: 0.01 })]);
    mocks.markers[0].click();
    expect(map.fitBounds).toHaveBeenCalledOnce();
  });
});
