// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlansCatalogPage } from './PlansCatalogPage';

const billing = vi.hoisted(() => ({ active: true }));
vi.mock('@/hooks/useBillingActive', () => ({ useBillingActive: () => billing.active }));

beforeEach(() => { billing.active = true; });
afterEach(cleanup);

describe('catálogo público de planos', () => {
  it('com a cobrança desligada mostra o que cada plano inclui, sem valores nem pagamento', async () => {
    billing.active = false;
    const user = userEvent.setup();
    const { container } = render(<MemoryRouter><PlansCatalogPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1, name: 'Escolha o plano da sua operação.' })).toBeVisible();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(container.textContent).not.toMatch(/R\$|\/ mês|plano anual|mensalidade|valor-base|proposta|carência|preço/i);
    expect(screen.queryByRole('link', { name: 'Continuar para criar conta' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Solicitar acesso ao Individual Básico' })).toHaveAttribute('href', expect.stringContaining('mailto:comercial@tcs.app'));
    expect(screen.getAllByText('30 vistorias por mês').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Perguntas frequentes' })).toBeVisible();
    expect((await axe(container)).violations).toEqual([]);

    await user.click(screen.getByRole('radio', { name: 'Municipal' }));
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Falar com a equipe sobre o Municipal Básico' })).toHaveAttribute('href', expect.stringContaining('mailto:comercial@tcs.app'));
    expect(screen.getByText('Sob medida')).toBeVisible();
    expect(container.textContent).not.toMatch(/R\$|\/ mês|plano anual|valor-base|proposta|preço/i);
  }, 20_000);

  it('separa planos individuais e municipais com valores e limites aprovados quando a cobrança está ligada', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><PlansCatalogPage /></MemoryRouter>);

    const individual = screen.getByRole('region', { name: 'Para quem realiza e entrega as próprias vistorias' });
    expect(within(individual).getAllByRole('article')).toHaveLength(2);
    expect(within(individual).getByText(/R\$\s*79,90/)).toBeVisible();
    expect(screen.getByText('O plano anual equivale a 10 mensalidades. Para prefeituras no plano Municipal Completo, os valores-base podem ser customizados de acordo com as diretrizes do contrato.')).toBeVisible();
    expect(screen.queryByText('Recomendado')).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Municipal' }));
    const municipal = screen.getByRole('region', { name: 'Para prefeituras que coordenam agentes e território' });
    expect(within(municipal).getAllByRole('article')).toHaveLength(3);
    expect(within(municipal).getByText(/R\$\s*1\.490,00/)).toBeVisible();
  });

  it('explica o próximo passo nos CTAs quando a cobrança está ligada', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><PlansCatalogPage /></MemoryRouter>);
    const individualCtas = screen.getAllByRole('link', { name: 'Continuar para criar conta' });
    expect(individualCtas).toHaveLength(2);
    individualCtas.forEach((cta) => expect(cta).toHaveAttribute('href', '/criar-conta'));
    expect(individualCtas.every((cta) => !cta.getAttribute('href')?.includes('plan='))).toBe(true);
    await user.click(screen.getByRole('radio', { name: 'Municipal' }));
    expect(screen.getByRole('link', { name: 'Solicitar proposta do Municipal Básico' })).toHaveAttribute('href', expect.stringContaining('mailto:comercial@tcs.app'));
  });

  it('compara os recursos a partir dos limites aprovados', () => {
    billing.active = false;
    render(<MemoryRouter><PlansCatalogPage /></MemoryRouter>);
    const table = screen.getByRole('table', { name: 'Recursos dos planos individuais' });
    expect(within(table).getByRole('row', { name: /Vistorias por mês 30 150/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /Armazenamento 1 GB 5 GB/ })).toBeVisible();
  });

  it('não apresenta carência ou teste sem explicar a semântica contratual', () => {
    render(<MemoryRouter><PlansCatalogPage /></MemoryRouter>);
    expect(screen.queryByText(/carência/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/teste de \d+ dias/i)).not.toBeInTheDocument();
  });

  it('não apresenta violações automatizadas de acessibilidade', async () => {
    const { container } = render(<MemoryRouter><PlansCatalogPage /></MemoryRouter>);
    const result = await axe(container);
    expect(result.violations).toEqual([]);
  });
});
