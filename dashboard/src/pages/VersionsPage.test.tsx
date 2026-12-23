// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VersionsPage } from './VersionsPage';

const state = vi.hoisted(() => ({ data: null as unknown, loading: false, error: null as Error | null }));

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
    data: state.data ?? versionData,
    isLoading: state.loading,
    error: state.error,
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

afterEach(() => {
  cleanup();
  state.data = null;
  state.loading = false;
  state.error = null;
});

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
    expect(screen.getByRole('region', { name: 'Melhorias' })).toHaveTextContent('Release estável');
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

  describe('APK mais recente', () => {
    const real = {
      settings: { published_version: '1.3.16', minimum_version: '1.3.16', development_version: '1.3.16', updated_at: '2026-07-01T00:00:00.000Z' },
      rows: [
        {
          version: '1.3.78',
          status: 'published',
          changelog: 'Novo: Lixeira no site.\nCorreção: Fotos e laudos de cidades com acento voltam a subir.',
          published_at: '2026-12-17T12:00:00.000Z',
          updated_at: '2026-12-17T12:00:00.000Z',
          adoption: 0,
          version_code: 84,
          apk_size_bytes: 70 * 1024 * 1024,
        },
        { version: '1.3.65', status: 'published', changelog: '', published_at: null, updated_at: '2026-11-01T00:00:00.000Z', adoption: 0, version_code: 65 },
        { version: '1.3.16', status: 'retired', changelog: 'Versão antiga', published_at: null, updated_at: '2026-07-01T00:00:00.000Z', adoption: 0 },
      ],
      updateConfig: {
        latest_version: '1.3.78',
        latest_version_code: 84,
        min_required_version_code: 65,
        apk_url: 'https://github.com/org/apks/releases/download/v1.3.78/app.apk',
        mandatory: false,
        updated_at: '2026-12-17T12:00:00.000Z',
      },
    };

    it('usa a configuração do aplicativo para produção e mínima, e destaca o APK', () => {
      state.data = real;
      render(<VersionsPage />);
      const cards = screen.getByRole('region', { name: 'Versões que orientam a operação' });
      expect(cards).toHaveTextContent('1.3.78');
      expect(cards).toHaveTextContent('1.3.65');
      expect(cards).not.toHaveTextContent('1.3.16');
      expect(cards).toHaveTextContent('Nenhuma versão em preparação.');
      expect(screen.queryByRole('heading', { name: 'Mudanças em desenvolvimento' })).not.toBeInTheDocument();
      const highlight = screen.getByLabelText('Aplicativo mais recente');
      expect(highlight).toHaveTextContent('1.3.78');
      expect(highlight).toHaveTextContent('70,0 MB');
      expect(highlight).toHaveTextContent('Build 84');
    });

    it('só marca a versão como obrigatória quando ela própria é a mínima exigida', () => {
      const show = (config: Partial<typeof real.updateConfig>) => {
        cleanup();
        state.data = { ...real, updateConfig: { ...real.updateConfig, ...config } };
        render(<VersionsPage />);
        return screen.getByLabelText('Aplicativo mais recente');
      };
      let highlight = show({ mandatory: true });
      expect(highlight).toHaveTextContent('Disponível');
      expect(highlight).not.toHaveTextContent('Atualização obrigatória');
      expect(highlight).toHaveTextContent('Versão mínima exigida: 1.3.65');

      highlight = show({ mandatory: true, min_required_version_code: 70 }); // piso fora do catálogo
      expect(highlight).toHaveTextContent('Versão mínima exigida: Build 70');

      highlight = show({ mandatory: true, min_required_version_code: 84 });
      expect(highlight).toHaveTextContent('Atualização obrigatória');
      expect(highlight).toHaveTextContent('Versão mínima exigida: 1.3.78');

      expect(show({ mandatory: false })).not.toHaveTextContent('Versão mínima exigida');
    });

    it('mostra as novidades antes de liberar o download', () => {
      state.data = real;
      render(<VersionsPage />);
      expect(screen.queryByRole('link', { name: /Baixar APK/ })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Baixar APK' }));
      const dialog = screen.getByRole('dialog', { name: 'Novidades da versão 1.3.78' });
      expect(dialog).toHaveTextContent('Lixeira no site.');
      expect(screen.getByRole('region', { name: 'Novidades' })).toBeVisible();
      expect(screen.getByRole('region', { name: 'Correções' })).toHaveTextContent('Fotos e laudos de cidades com acento voltam a subir.');
      expect(screen.getByRole('link', { name: 'Baixar APK 1.3.78' })).toHaveAttribute('href', real.updateConfig.apk_url);
    });

    it('sem arquivo seguro, o botão fica desligado e explica', () => {
      state.data = { ...real, updateConfig: { ...real.updateConfig, apk_url: 'http://inseguro/app.apk' } };
      render(<VersionsPage />);
      expect(screen.getByRole('button', { name: 'Baixar APK' })).toBeDisabled();
      expect(screen.getByText('O arquivo desta versão ainda não está disponível.')).toBeVisible();
    });

    it('mostra o estado vazio quando não há nenhuma versão publicada', () => {
      state.data = { settings: { published_version: '', minimum_version: '', development_version: '', updated_at: '' }, rows: [{ version: '0.0.1', status: 'retired', changelog: '', published_at: null, updated_at: '', adoption: 0 }], updateConfig: null };
      render(<VersionsPage />);
      expect(screen.getByText('Nenhum APK foi publicado ainda.')).toBeVisible();
    });

    it('mostra carregando e erro com nova tentativa', () => {
      state.loading = true;
      render(<VersionsPage />);
      expect(screen.queryByLabelText('Aplicativo mais recente')).not.toBeInTheDocument();
      cleanup();
      state.loading = false;
      state.error = new Error('falhou');
      render(<VersionsPage />);
      expect(screen.getByRole('button', { name: /tentar novamente/i })).toBeVisible();
    });
  });
});
