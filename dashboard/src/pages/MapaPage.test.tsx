// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapaPage } from './MapaPage';

const enquadre = vi.hoisted(() => ({ fitBounds: vi.fn(), jumpTo: vi.fn() }));

vi.mock('maplibre-gl', () => {
  class Falso {
    addControl() {} on(evento: string, fn: () => void) { if (evento === 'load') fn(); } off() {} remove() {}
    fitBounds = enquadre.fitBounds; jumpTo = enquadre.jumpTo; extend() { return this; } setLngLat() { return this; } setPopup() { return this; } addTo() { return this; }
    setHTML() { return this; } setText() { return this; } flyTo() {}
  }
  return { Map: Falso, Marker: Falso, Popup: Falso, NavigationControl: Falso, ScaleControl: Falso, AttributionControl: Falso, LngLatBounds: Falso };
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
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

const abrirExportacao = () => fireEvent.click(screen.getByRole('button', { name: 'Exportar para o Google Earth' }));

describe('MapaPage — exportar para Google Earth', () => {
  it('mostra a quantidade, avisa a coordenada inválida e baixa o .kml', () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x'; });
    URL.revokeObjectURL = vi.fn();
    const nomes: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nomes.push(this.download); });
    render(<MapaPage />);
    abrirExportacao();
    expect(screen.getByRole('status').textContent).toBe('2 vistorias e 1 agendamento');
    expect(screen.getByText(/1 registro fica de fora/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nome do arquivo'), { target: { value: 'Belém/centro.kml' } });
    fireEvent.click(screen.getByRole('button', { name: 'Baixar arquivo' }));
    expect(nomes).toEqual(['Belém-centro.kml']);
    expect(blobs).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    click.mockRestore();
  });

  it('segue os filtros e a camada de agendamentos', () => {
    render(<MapaPage />);
    fireEvent.click(screen.getByLabelText('Agendamentos'));
    fireEvent.change(screen.getByLabelText('Filtrar por responsável'), { target: { value: 'Beltrano' } });
    abrirExportacao();
    expect(screen.getByRole('status').textContent).toBe('1 vistoria');
    expect(screen.getByText(/Os filtros ativos no mapa valem aqui/)).toBeTruthy();
  });

  it('a janela liga e desliga pontos e informações, com o exemplo acompanhando', () => {
    render(<MapaPage />);
    abrirExportacao();
    const exemplo = () => screen.getByRole('region', { name: 'Exemplo de ponto' }).textContent;
    expect(exemplo()).toContain('Rua A');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Endereço' }));
    expect(exemplo()).not.toContain('Rua A');
    fireEvent.click(screen.getByRole('checkbox', { name: /Agendamentos pendentes/ }));
    expect(screen.getByRole('status').textContent).toBe('2 vistorias');
    fireEvent.click(screen.getByRole('checkbox', { name: /R1 — Risco baixo/ }));
    expect((screen.getByRole('button', { name: 'Baixar arquivo' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('filtra por tipo: o .kml segue o filtro e traz o tipo, e Limpar desfaz', async () => {
    dados = { ...dados, vistorias: { data: [vistoria('1', { tipo: 'risco_inundacao' }), vistoria('2', { tipo: 'vistoria_geral' })], isLoading: false, isError: false } };
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x'; });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<MapaPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Tipo de vistoria' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Alagamento e inundação/ }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    abrirExportacao();
    fireEvent.click(screen.getByRole('button', { name: 'Baixar arquivo' }));
    const xml = await new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsText(blobs[0]); });
    expect(xml).toContain('Alagamento e inundação');
    expect(xml).not.toContain('Vistoria geral');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar' }));
    abrirExportacao();
    expect(screen.getByRole('status').textContent).toBe('2 vistorias e 1 agendamento');
    click.mockRestore();
  });

  it('enquadra ao abrir e ao filtrar; depois que a pessoa mexe, só pelo botão', () => {
    enquadre.fitBounds.mockClear();
    enquadre.jumpTo.mockClear();
    render(<MapaPage />);
    expect(enquadre.fitBounds).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByLabelText('Filtrar por responsável'), { target: { value: 'Beltrano' } });
    expect(enquadre.jumpTo).toHaveBeenCalledWith({ center: [-48.5, -1.4], zoom: 16 });
    enquadre.jumpTo.mockClear();
    fireEvent.pointerDown(document.querySelector('.lg\\:h-\\[calc\\(100vh-220px\\)\\]')!);
    fireEvent.change(screen.getByLabelText('Filtrar por responsável'), { target: { value: 'all' } });
    expect(enquadre.jumpTo).not.toHaveBeenCalled();
    expect(enquadre.fitBounds).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Enquadrar' }));
    expect(enquadre.fitBounds).toHaveBeenCalledTimes(2);
  });

  it('sem pontos, mostra o Brasil', () => {
    enquadre.jumpTo.mockClear();
    dados = { vistorias: { data: [], isLoading: false, isError: false }, agendamentos: { data: [], isLoading: false, isError: false } };
    render(<MapaPage />);
    expect(enquadre.jumpTo).toHaveBeenCalledWith({ center: [-54, -14.5], zoom: 3 });
  });

  it('não exporta com a carga incompleta', () => {
    dados = { ...dados, vistorias: { data: undefined, isLoading: false, isError: true } };
    render(<MapaPage />);
    expect((screen.getByRole('button', { name: 'Exportar para o Google Earth' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('erro nos agendamentos só impede exportar com a camada ligada', () => {
    dados = { ...dados, agendamentos: { data: [agenda], isLoading: false, isError: true } };
    render(<MapaPage />);
    const botao = screen.getByRole('button', { name: 'Exportar para o Google Earth' }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Agendamentos'));
    expect(botao.disabled).toBe(false);
    abrirExportacao();
    expect((screen.getByLabelText(/Agendamentos pendentes/) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('2 vistorias');
  });
});
