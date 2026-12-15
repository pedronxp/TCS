// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommercialPage } from './CommercialPage';

const supabaseMock = vi.hoisted(() => ({ maybeSingle: vi.fn() }));

vi.mock('@/lib/supabase', () => ({
  supabaseConfigurationAvailable: true,
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: supabaseMock.maybeSingle }),
      }),
    }),
  },
}));

beforeEach(() => {
  supabaseMock.maybeSingle.mockResolvedValue({ data: null, error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('página pública de apresentação do sistema', () => {
  it('apresenta o sistema sem preço nem pagamento', async () => {
    const { container } = render(<MemoryRouter><CommercialPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { level: 1, name: 'Registre a vistoria uma vez. Use a evidência até a decisão.' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'O que o TCS faz.' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Em operação, todos os dias.' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Segurança e governança' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Planos pelo que cada operação precisa.' })).toBeVisible();

    // Funções reais do sistema presentes
    expect(screen.getByRole('heading', { level: 3, name: 'Vistoria offline' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: 'Risco R1–R4 calculado' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: 'Laudo e ciência do morador' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: 'Painel municipal' })).toBeVisible();

    // Planos só pelo que incluem: nada de valor, mensalidade ou teste
    expect(container.textContent).not.toMatch(/R\$|mensalidade|\/ mês|plano anual|a partir de|preç|valor-base|carência/i);
    expect(screen.getByText(/sem pagamento pelo site/i)).toBeVisible();
    expect(screen.queryByText(/comercial@tcs\.app/)).not.toBeInTheDocument();
  });

  it('leva aos planos e às duas portas de acesso (portal e console)', () => {
    render(<MemoryRouter><CommercialPage /></MemoryRouter>);

    expect(screen.getByRole('link', { name: 'Ver planos' })).toHaveAttribute('href', '/planos');
    expect(screen.getByRole('link', { name: 'Ver planos e solicitar acesso' })).toHaveAttribute('href', '/planos');
    expect(screen.getAllByRole('link', { name: /Entrar no portal/ }).every((link) => link.getAttribute('href') === '/entrar')).toBe(true);
    expect(screen.getByRole('link', { name: /Console TCS/ })).toHaveAttribute('href', '/login');
  });

  it('mostra só protocolos fictícios na prévia, mesmo com dados públicos', async () => {
    supabaseMock.maybeSingle.mockResolvedValue({
      data: {
        total_vistorias: 128,
        pendencias: 7,
        agentes: 12,
        latest_protocols: [{ protocolo: 'tcs-2042', risco: 'r2' }],
        updated_at: '2026-08-08T18:30:00.000Z',
      },
      error: null,
    });

    render(<MemoryRouter><CommercialPage /></MemoryRouter>);

    const numbers = within(screen.getByRole('region', { name: 'Números públicos da plataforma' }));
    expect(await numbers.findByText(/Atualizado em 08\/08\/2026.*15:30/)).toBeVisible();
    expect(numbers.getByText('128')).toBeVisible();
    expect(numbers.getByText('7')).toBeVisible();
    expect(numbers.getByText('12')).toBeVisible();

    const preview = within(screen.getByLabelText('Prévia da operação municipal'));
    // Página pública: protocolo real nunca aparece, só os exemplos.
    expect(screen.queryByText(/TCS-2042/i)).not.toBeInTheDocument();
    expect(preview.getAllByText(/^TCS-EXEMPLO-/)).toHaveLength(4);
    expect(screen.getByText('Telas ilustrativas, com dados fictícios.')).toBeVisible();
  });

  it('avisa quando os números públicos não estão disponíveis', async () => {
    render(<MemoryRouter><CommercialPage /></MemoryRouter>);
    expect(await screen.findByText('Os números públicos da plataforma não estão disponíveis agora.')).toBeVisible();
  });

  it('lista só controles de segurança que o sistema tem hoje', () => {
    const { container } = render(<MemoryRouter><CommercialPage /></MemoryRouter>);

    expect(screen.getByText('Isolamento por organização com Row Level Security no banco')).toBeVisible();
    expect(screen.getByText('Senha confirmada de novo em ações sensíveis, como rotação de séries de protocolo')).toBeVisible();
    expect(screen.getByText('LGPD: só os dados pessoais necessários; o CPF só aparece no Termo de Interdição quando o painel ativa essa opção')).toBeVisible();
    expect(container.textContent).not.toMatch(/MFA|2FA|duas etapas|autenticador|nenhum CPF/i);
    expect(screen.getByText('privacidade@tcs.app')).toBeVisible();
  });

  it('não apresenta semântica comercial', () => {
    render(<MemoryRouter><CommercialPage /></MemoryRouter>);
    expect(screen.queryByText(/\d+ dias de teste/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/carência/i)).not.toBeInTheDocument();
  });

  it('não apresenta violações automatizadas de acessibilidade', async () => {
    const { container } = render(<MemoryRouter><CommercialPage /></MemoryRouter>);
    await waitFor(() => expect(supabaseMock.maybeSingle).toHaveBeenCalled());
    const result = await axe(container);
    expect(result.violations).toEqual([]);
  });
});
