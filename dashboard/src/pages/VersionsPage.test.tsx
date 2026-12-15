// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VersionsPage } from './VersionsPage';

const versionData = vi.hoisted(() => ({
  settings: {
    published_version: '2.17.0',
    minimum_version: '2.16.4',
    development_version: '2.18.0-dev.12',
    updated_at: '2026-07-25T00:00:00.000Z',
  },
  rows: [
    {
      version: '2.18.0-dev.12',
      status: 'development',
      changelog: 'Novo mapa offline\nCorreção de sessões expiradas\nReforço de MFA administrativo',
      published_at: null,
      updated_at: '2026-07-26T00:00:00.000Z',
      adoption: 6,
    },
    {
      version: '2.17.0',
      status: 'published',
      changelog: 'Release estável',
      published_at: '2026-07-20T00:00:00.000Z',
      updated_at: '2026-07-20T00:00:00.000Z',
      adoption: 145,
    },
    {
      version: '2.16.4',
      status: 'retired',
      changelog: 'Versão mínima anterior',
      published_at: '2026-06-20T00:00:00.000Z',
      updated_at: '2026-06-20T00:00:00.000Z',
      adoption: 3,
    },
  ],
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: versionData,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ can: () => true, user: { id: 'staff-1' }, profile: { role: 'developer' } }),
}));

vi.mock('@/hooks/useAdministrativeMutation', () => ({
  useAdministrativeMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

vi.mock('@/pages/BuildsPage', () => ({ BuildsPanel: () => <section aria-label="Builds" /> }));

afterEach(cleanup);

describe('Gestão de versões', () => {
  it('mostra os três cartões irmãos, o catálogo com canal e adoção e as mudanças em desenvolvimento', () => {
    render(<VersionsPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Versões e builds' })).toBeVisible();
    const cards = screen.getByRole('region', { name: 'Versões que orientam a operação' });
    expect(cards).toHaveTextContent('Em produção');
    expect(cards).toHaveTextContent('2.17.0');
    expect(cards).toHaveTextContent('Mínima suportada');
    expect(cards).toHaveTextContent('2.16.4');
    expect(cards).toHaveTextContent('Em desenvolvimento');
    expect(cards).toHaveTextContent('2.18.0-dev.12');
    expect(cards).toHaveTextContent('94%');

    expect(screen.getByRole('heading', { name: 'Catálogo de versões' })).toBeVisible();
    for (const header of ['Versão', 'Canal', 'Changelog', 'Publicada', 'Adoção']) {
      expect(screen.getByRole('columnheader', { name: header })).toBeVisible();
    }
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('2.18.0-dev.12');
    expect(rows[0]).toHaveTextContent('Em desenvolvimento');
    expect(rows[1]).toHaveTextContent('Em produção');
    expect(rows[2]).toHaveTextContent('Mínima suportada');
    expect(screen.getByRole('heading', { name: 'Mudanças em desenvolvimento' })).toBeVisible();
  });

  it('abre as notas da versão ao escolher uma linha do catálogo', () => {
    render(<VersionsPage />);
    fireEvent.click(screen.getByRole('row', { name: /2\.17\.0/ }));
    expect(screen.getByRole('dialog', { name: 'Notas da versão 2.17.0' })).toBeVisible();
    expect(screen.getByText('Release estável', { selector: 'div' })).toBeVisible();
  });

  it('oferece Nova versão no catálogo e Definir versão mínima já com a operação escolhida', () => {
    render(<VersionsPage />);
    expect(screen.getByRole('button', { name: 'Nova versão' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Definir versão mínima' }));
    expect(screen.getByRole('dialog', { name: 'Atualizar catálogo de versões' })).toBeVisible();
    expect(screen.getByLabelText('Operação')).toHaveValue('set_minimum');
    expect(screen.getByLabelText('Versão')).toHaveValue('2.16.4');
  });

  it('troca entre as abas Versões e Builds', () => {
    render(<VersionsPage />);
    expect(screen.getByRole('radio', { name: 'Versões' })).toBeChecked();
    expect(screen.getByRole('heading', { name: 'Catálogo de versões' })).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: 'Builds' }));
    expect(screen.queryByRole('heading', { name: 'Catálogo de versões' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Builds')).toBeVisible();
  });

  it('não apresenta violações automatizadas de acessibilidade', async () => {
    const { container } = render(<VersionsPage />);
    const result = await axe(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations).toEqual([]);
  });
});
