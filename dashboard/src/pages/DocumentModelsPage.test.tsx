// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DOCUMENT_MODELS } from '@/lib/documentModels';
import { DocumentModelsPage } from './DocumentModelsPage';

vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });

describe('modelos de documento', () => {
  it.each(DOCUMENT_MODELS.map((model) => [model.id, model] as const))('monta a prévia de %s com o gerador real', async (_id, model) => {
    const preview = await model.preview();
    if ('images' in preview) {
      expect(preview.images.every((src) => src.endsWith('.webp'))).toBe(true);
      return;
    }
    expect(preview.html).toContain('Serra Azul do Norte');
    expect(preview.html).not.toMatch(/\bundefined\b|\[object Object\]|>NaN</);
  });

  it('não põe o CREA do engenheiro sob a assinatura do vistoriador', async () => {
    const preview = await DOCUMENT_MODELS.find((model) => model.id === 'vistoria-geral')!.preview();
    const page = new DOMParser().parseFromString('html' in preview ? preview.html : '', 'text/html');
    const signed = page.querySelector('[data-funcao="vistoriador"]');
    expect(signed?.textContent).toContain('Mariana Lopes Teixeira');
    expect(signed?.textContent).not.toContain('CREA');
  });

  it('filtra por tipo e abre os detalhes do modelo', () => {
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><DocumentModelsPage /></MemoryRouter></QueryClientProvider>);
    fireEvent.click(screen.getByRole('radio', { name: /Termo de interdição/ }));
    expect(screen.queryByRole('button', { name: 'Relatório gerado pelo painel' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Termo de interdição' }));
    const dialog = screen.getByRole('dialog', { name: 'Termo de interdição' });
    expect(within(dialog).getByText('interdiction-term-v3')).toBeInTheDocument();
    expect(within(dialog).getByText('Não diz qual foi o risco que motivou a interdição.')).toBeInTheDocument();
  });
});
