// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapaPage } from './MapaPage';

vi.mock('maplibre-gl', () => {
  class Falso {
    addControl() {} on() {} remove() {} setLngLat() { return this; } setPopup() { return this; } addTo() { return this; }
    setHTML() { return this; } setText() { return this; } flyTo() {}
  }
  return { Map: Falso, Marker: Falso, Popup: Falso, NavigationControl: Falso, ScaleControl: Falso };
});

let dados: Record<string, unknown>;
vi.mock('@/hooks/useMapaDados', () => ({ useMapaDados: () => dados }));

const vistoria = (id: string, extra: object = {}) => ({
  id, lat: -1.4, lng: -48.5, nivelRisco: 'r1', riscoClassificado: true, endereco: 'Rua A', municipio: 'Belém',
  agenteNome: 'Fulano', dataVistoria: '2026-01-02', protocolo: 'TCS-CAT-2026-000001', ...extra,
});
const agenda = { id: 'a1', lat: -1.4, lng: -48.5, titulo: 'Visita', endereco: 'Rua B', municipio: 'Belém', agente_nome: 'Ciclano', data_agendada: null, status: 'pendente' };

beforeEach(() => {
  dados = {
    vistorias: { data: [vistoria('1'), vistoria('2', { agenteNome: 'Beltrano' }), vistoria('3', { lat: 120 })], isLoading: false, isError: false },
    agendamentos: { data: [agenda], isLoading: false, isError: false },
  };
});
afterEach(cleanup);

describe('MapaPage — exportar para Google Earth', () => {
  it('mostra a quantidade, avisa a coordenada inválida e baixa o .kml', () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x'; });
    URL.revokeObjectURL = vi.fn();
    const nomes: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nomes.push(this.download); });
    render(<MapaPage />);
    const botao = screen.getByRole('button', { name: /Exportar para Google Earth \(2 vistorias e 1 agendamento\)/ });
    expect(screen.getByText(/1 registro fica de fora/)).toBeTruthy();
    fireEvent.click(botao);
    expect(nomes[0]).toMatch(/\.kml$/);
    expect(blobs).toHaveLength(1);
    click.mockRestore();
  });

  it('segue os filtros e a camada de agendamentos', () => {
    render(<MapaPage />);
    fireEvent.click(screen.getByLabelText('Agendamentos'));
    fireEvent.change(screen.getByLabelText('Filtrar por responsável'), { target: { value: 'Beltrano' } });
    expect(screen.getByRole('button', { name: /\(1 vistoria\)/ })).toBeTruthy();
  });

  it('não exporta com a carga incompleta', () => {
    dados = { ...dados, vistorias: { data: undefined, isLoading: false, isError: true } };
    render(<MapaPage />);
    expect((screen.getByRole('button', { name: /Exportar para Google Earth/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
