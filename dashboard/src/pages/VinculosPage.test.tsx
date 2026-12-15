// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VinculosPage } from './VinculosPage';

const state = vi.hoisted(() => {
  const account = (over: Record<string, unknown>) => ({
    has_profile: true,
    staff_role: null,
    organization_name: null,
    member_role: null,
    subscription_id: null,
    subscription_status: null,
    ends_at: null,
    plan_name: null,
    last_sign_in_at: null,
    last_inspection_at: null,
    inspection_count: 0,
    orphan_count: 0,
    test_inspection_count: 0,
    duplicate_ids: [],
    cities: [],
    ...over,
  });
  return {
    permissions: new Set<string>(),
    overview: {
      accounts: [
        account({
          user_id: 'ind', name: 'Ana Individual', email: 'ana@x.test', situation: 'unlinked',
          inspection_count: 3, orphan_count: 3, cities: [{ city: 'Cataguases', total: 3, orphan: 3 }],
        }),
        account({
          user_id: 'dono', name: 'Dono', email: 'dono@x.test', situation: 'internal', staff_role: 'owner',
          inspection_count: 2, orphan_count: 2, cities: [{ city: 'Leopoldina', total: 2, orphan: 2 }],
        }),
        account({
          user_id: 'venc', name: 'Lúcia Souza', email: 'lucia@x.test', situation: 'individual_expired',
          subscription_id: 'sub-1', inspection_count: 4, orphan_count: 4, duplicate_ids: ['dup'],
        }),
        account({ user_id: 'dup', name: 'Lucia Souza (antiga)', email: 'lucia2@x.test', situation: 'test', test_inspection_count: 2, duplicate_ids: ['venc'] }),
        account({ user_id: 'mem', name: 'Membro Antigo', email: 'mem@x.test', situation: 'member', organization_name: 'Prefeitura' }),
      ],
      member_orphans: [
        { user_id: 'mem', name: 'Membro Antigo', organization_id: 'org', organization_name: 'Prefeitura', municipality: 'Cataguases', total: 5, same_city: 4 },
      ],
      organizations: [{ id: 'org', name: 'Prefeitura', municipality: 'Cataguases' }],
    },
    error: null as Error | null,
    previewError: null as Error | null,
    rpc: vi.fn(),
    confirm: vi.fn(),
    invalidate: vi.fn(),
    toast: vi.fn(),
  };
});

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: state.invalidate }),
  useQuery: ({ queryKey, enabled }: { queryKey: string[]; enabled?: boolean }) => {
    const base = { isLoading: false, error: null, dataUpdatedAt: 0, refetch: vi.fn() };
    if (enabled === false) return { ...base, data: undefined };
    if (queryKey[0] === 'internal-account-links') {
      return { ...base, error: state.error, data: state.error ? undefined : state.overview };
    }
    if (queryKey[0] === 'internal-account-link-preview') {
      return state.previewError
        ? { ...base, error: state.previewError, data: undefined }
        : { ...base, data: { total: 3, same_city: 2, first_at: null, last_at: null, organization_city: 'Cataguases' } };
    }
    if (queryKey[0] === 'internal-orphan-inspections') {
      return {
        ...base,
        data: [
          { id: 'v1', city: 'Cataguases', inspected_at: '2026-05-01', address: 'Rua A', protocol: null },
          { id: 'v2', city: 'Leopoldina', inspected_at: '2026-06-01', address: 'Rua B', protocol: null },
        ],
      };
    }
    return { ...base, data: [{ id: 'plan', name: 'Individual' }] };
  },
}));

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: state.rpc } }));
vi.mock('@/lib/sensitiveAction', () => ({ confirmSensitiveAction: state.confirm }));
vi.mock('sonner', () => ({ toast: { success: state.toast } }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ can: (permission: string) => state.permissions.has(permission) }),
}));

const openAccount = (name: string) => fireEvent.click(screen.getByRole('button', { name: `Distribuir conta de ${name}` }));
const destination = (title: RegExp) => screen.getByRole('button', { name: title });

async function confirmWithPassword(button: string) {
  const submit = screen.getByRole('button', { name: button });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'motivo de teste' } });
  fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 'senha' } });
  fireEvent.click(submit);
  await waitFor(() => expect(state.toast).toHaveBeenCalled());
  expect(state.confirm).toHaveBeenCalledWith('senha');
}

beforeEach(() => {
  state.permissions = new Set(['customer.read', 'customer.write', 'commercial.write', 'staff.manage']);
  state.error = null;
  state.previewError = null;
  state.rpc.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
  state.confirm.mockReset().mockResolvedValue(undefined);
  state.invalidate.mockReset();
  state.toast.mockReset();
});
afterEach(cleanup);

describe('Vínculos', () => {
  it('mostra seis contadores, esconde membros e filtra por cidade', async () => {
    const { container } = render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    const counters = within(screen.getByRole('group', { name: 'Contadores' }));
    expect(counters.getAllByRole('button')).toHaveLength(6);
    expect(counters.getByRole('button', { name: /Sem vínculo\s*1/ })).toBeInTheDocument();
    expect(screen.queryByText('mem@x.test')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filtrar por cidade'), { target: { value: 'Leopoldina' } });
    expect(screen.queryByText('ana@x.test')).not.toBeInTheDocument();
    expect(screen.getByText('dono@x.test')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Buscar por nome ou e-mail'), { target: { value: 'zzz' } });
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByText('ana@x.test')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('avisa as possíveis duplicadas vindas do servidor', () => {
    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    expect(screen.getByText(/Possíveis duplicatas\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver só estas' }));
    expect(screen.queryByText('ana@x.test')).not.toBeInTheDocument();
    expect(screen.getAllByText('Possível duplicada')).toHaveLength(2);
    openAccount('Lúcia Souza');
    expect(screen.getByRole('button', { name: /lucia2@x.test/ })).toBeInTheDocument();
  });

  it('vincula com prévia, resumo, motivo e senha', async () => {
    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    openAccount('Ana Individual');
    fireEvent.click(destination(/Vincular a organização/));
    fireEvent.click(screen.getByRole('radio', { name: /Prefeitura/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Só da cidade da organização' }));
    expect(screen.getByText(/passam para a organização \(só as de Cataguases\)/)).toBeInTheDocument();
    expect(screen.getByText(/de outras cidades ficam com a conta/)).toBeInTheDocument();
    await confirmWithPassword('Vincular conta');
    expect(state.rpc).toHaveBeenCalledWith('internal_link_account', expect.objectContaining({
      p_user_id: 'ind', p_organization_id: 'org', p_role: 'agent', p_inspections: 'city', p_reason: 'motivo de teste',
    }));
  });

  it('não grava sem prévia e, com senha errada, avisa e limpa o campo', async () => {
    state.previewError = new Error('falhou');
    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    openAccount('Ana Individual');
    fireEvent.click(destination(/Vincular a organização/));
    fireEvent.click(screen.getByRole('radio', { name: /Prefeitura/ }));
    expect(screen.getByText('Não foi possível calcular a prévia')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'motivo de teste' } });
    fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 'senha' } });
    expect(screen.getByRole('button', { name: 'Vincular conta' })).toBeDisabled();
    cleanup();

    state.confirm.mockRejectedValue(new Error('Senha incorreta.'));
    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    openAccount('Ana Individual');
    fireEvent.click(destination(/Bloquear/));
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'motivo de teste' } });
    fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 'errada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear conta' }));
    expect(await screen.findByText('Senha incorreta. Nada foi alterado.')).toBeInTheDocument();
    expect(screen.getByLabelText('Sua senha')).toHaveValue('');
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('atribui vistorias escolhidas do dono sem torná-lo membro', async () => {
    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    openAccount('Dono');
    expect(screen.queryByRole('button', { name: /Vincular a organização/ })).not.toBeInTheDocument();
    fireEvent.click(destination(/Atribuir vistorias a uma organização/));
    fireEvent.click(screen.getByRole('radio', { name: /Prefeitura/ }));
    fireEvent.change(screen.getByLabelText('Cidade'), { target: { value: 'Cataguases' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Selecionar as 1 filtradas/ }));
    expect(screen.getByText(/O proprietário não vira membro/)).toBeInTheDocument();
    await confirmWithPassword('Atribuir vistorias');
    expect(state.rpc).toHaveBeenCalledWith('internal_assign_inspections', expect.objectContaining({
      p_user_id: 'dono', p_inspection_ids: ['v1'],
    }));
  });

  it('renova o acesso individual sem mexer em organização nem vistorias', async () => {
    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    openAccount('Lúcia Souza');
    fireEvent.click(destination(/Conceder ou renovar/));
    fireEvent.click(screen.getByRole('radio', { name: '90 dias' }));
    await confirmWithPassword('Conceder acesso');
    expect(state.rpc.mock.calls.map(([name]) => name)).toEqual(['mutate_internal_subscription']);
    expect(state.rpc.mock.calls[0][1]).toEqual(expect.objectContaining({ p_subscription_id: 'sub-1', p_action: 'update' }));
  });

  it('marca como teste, promove e corrige em lote pelas RPCs', async () => {
    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    openAccount('Ana Individual');
    fireEvent.click(destination(/Marcar como teste ou arquivar/));
    expect(screen.getByText(/3 vistorias saem de qualquer organização/)).toBeInTheDocument();
    await confirmWithPassword('Marcar como teste');
    expect(state.rpc).toHaveBeenLastCalledWith('internal_set_account_access', expect.objectContaining({ p_action: 'archive_test' }));

    state.toast.mockReset();
    openAccount('Ana Individual');
    fireEvent.click(destination(/Promover a equipe interna/));
    fireEvent.click(screen.getByRole('radio', { name: 'Auditoria' }));
    await confirmWithPassword('Promover');
    expect(state.rpc).toHaveBeenLastCalledWith('manage_internal_staff', expect.objectContaining({ p_role: 'auditor' }));

    state.toast.mockReset();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Corrigir 5 vistorias' }));
    await confirmWithPassword('Corrigir 5 vistorias');
    expect(state.rpc).toHaveBeenLastCalledWith('internal_backfill_member_inspections', expect.objectContaining({
      p_user_ids: ['mem'], p_scope: 'all',
    }));
  });

  it('oferece Trocar senha só para conta sem organização e fora da equipe interna, com customer.write', () => {
    const { unmount } = render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    openAccount('Ana Individual');
    fireEvent.click(screen.getByRole('button', { name: 'Trocar senha' }));
    expect(screen.getByRole('dialog', { name: 'Trocar senha do cliente' })).toBeVisible();
    unmount();
    cleanup();

    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Distribuir conta de Dono' }));
    expect(screen.queryByRole('button', { name: 'Trocar senha' })).not.toBeInTheDocument();
  });

  it('esconde Trocar senha sem customer.write', () => {
    state.permissions = new Set(['customer.read']);
    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    openAccount('Ana Individual');
    expect(screen.queryByRole('button', { name: 'Trocar senha' })).not.toBeInTheDocument();
  });

  it('sem customer.write só consulta, e erro de carga permite tentar de novo', () => {
    state.permissions = new Set(['customer.read']);
    const view = render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    openAccount('Ana Individual');
    expect(screen.getByText('Sua conta pode ver, mas não alterar vínculos.')).toBeInTheDocument();
    expect(destination(/Vincular a organização/)).toBeDisabled();
    expect(destination(/Promover a equipe interna/)).toBeDisabled();
    view.unmount();

    state.error = new Error('Esta função ainda não existe no banco: há migration pendente de aplicação.');
    render(<MemoryRouter><VinculosPage /></MemoryRouter>);
    expect(screen.getByText('Não foi possível carregar as contas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
});
