// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
          subscription_id: 'sub-1', inspection_count: 4, orphan_count: 4,
        }),
        account({ user_id: 'dup', name: 'Lucia Souza (antiga)', email: 'lucia2@x.test', situation: 'test', test_inspection_count: 2 }),
      ],
      member_orphans: [
        { organization_id: 'org', organization_name: 'Prefeitura', municipality: 'Cataguases', total: 5, same_city: 4, accounts: 2 },
      ],
      organizations: [{ id: 'org', name: 'Prefeitura', municipality: 'Cataguases' }],
    },
    error: null as Error | null,
    rpc: vi.fn(),
    confirm: vi.fn(),
    invalidate: vi.fn(),
  };
});

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: state.invalidate }),
  useQuery: ({ queryKey, enabled }: { queryKey: string[]; enabled?: boolean }) => {
    const base = { isLoading: false, error: null, refetch: vi.fn() };
    if (enabled === false) return { ...base, data: undefined };
    if (queryKey[0] === 'internal-account-links') {
      return { ...base, error: state.error, data: state.error ? undefined : state.overview };
    }
    if (queryKey[0] === 'internal-account-link-preview') {
      return { ...base, data: { total: 3, same_city: 2, first_at: null, last_at: null, organization_city: 'Cataguases' } };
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
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ can: (permission: string) => state.permissions.has(permission) }),
}));

async function confirmWithPassword(button: string) {
  fireEvent.change(screen.getByLabelText('Justificativa'), { target: { value: 'motivo de teste' } });
  fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 'senha' } });
  fireEvent.click(screen.getByRole('button', { name: button }));
  await waitFor(() => expect(state.invalidate).toHaveBeenCalled());
}

beforeEach(() => {
  state.permissions = new Set(['customer.read', 'customer.write', 'commercial.write']);
  state.error = null;
  state.rpc.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
  state.confirm.mockReset().mockResolvedValue(undefined);
  state.invalidate.mockReset();
});
afterEach(cleanup);

describe('Vínculos', () => {
  it('mostra contadores, bloco de membros e filtra por cidade', async () => {
    const { container } = render(<VinculosPage />);
    const counters = within(screen.getByRole('group', { name: 'Contadores' }));
    expect(counters.getByRole('button', { name: /1\s*Sem vínculo/ })).toBeInTheDocument();
    expect(screen.getByText('Vistorias sem organização de membros ativos')).toBeInTheDocument();
    expect(screen.getByText('Ana Individual')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filtrar por cidade'), { target: { value: 'Leopoldina' } });
    expect(screen.queryByText('Ana Individual')).not.toBeInTheDocument();
    expect(screen.getByText('dono@x.test')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('vincula só depois de prévia, resumo, justificativa e senha', async () => {
    render(<VinculosPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Vincular: Ana Individual' }));
    fireEvent.change(screen.getByLabelText('Organização'), { target: { value: 'org' } });
    expect(screen.getByText(/3 vistoria\(s\) sem organização/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Vistorias que vão junto'), { target: { value: 'city' } });
    fireEvent.click(screen.getByRole('button', { name: 'Revisar vínculo' }));
    expect(screen.getByText(/2 vistoria\(s\) sem organização passam a pertencer/)).toBeInTheDocument();
    expect(state.rpc).not.toHaveBeenCalled();

    await confirmWithPassword('Vincular conta');
    expect(state.confirm).toHaveBeenCalledWith('senha');
    expect(state.rpc).toHaveBeenCalledWith('internal_link_account', expect.objectContaining({
      p_user_id: 'ind', p_organization_id: 'org', p_role: 'agent', p_inspections: 'city', p_reason: 'motivo de teste',
    }));
  });

  it('atribui vistorias escolhidas do dono sem torná-lo membro', async () => {
    render(<VinculosPage />);
    expect(screen.queryByRole('button', { name: 'Vincular: Dono' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Atribuir vistorias: Dono' }));
    fireEvent.change(screen.getByLabelText('Organização'), { target: { value: 'org' } });
    fireEvent.change(screen.getByLabelText('Cidade'), { target: { value: 'Cataguases' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Selecionar as 1 filtradas/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 1 vistoria(s)' }));
    expect(screen.getByText(/NÃO vira membro/)).toBeInTheDocument();

    await confirmWithPassword('Atribuir vistorias');
    expect(state.rpc).toHaveBeenCalledWith('internal_assign_inspections', expect.objectContaining({
      p_user_id: 'dono', p_inspection_ids: ['v1'],
    }));
  });

  it('concede plano, corrige em lote e arquiva pelas RPCs', async () => {
    render(<VinculosPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Conceder acesso: Ana Individual' }));
    fireEvent.change(screen.getByLabelText('Plano individual'), { target: { value: 'plan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Revisar acesso' }));
    await confirmWithPassword('Conceder acesso');
    expect(state.rpc).toHaveBeenLastCalledWith('mutate_internal_subscription', expect.objectContaining({
      p_customer_id: 'user:ind', p_action: 'create',
    }));

    state.invalidate.mockReset();
    fireEvent.click(await screen.findByRole('button', { name: 'Corrigir as da cidade' }));
    await confirmWithPassword('Corrigir vistorias');
    expect(state.rpc).toHaveBeenLastCalledWith('internal_backfill_member_inspections', expect.objectContaining({
      p_organization_id: 'org', p_scope: 'city',
    }));

    state.invalidate.mockReset();
    fireEvent.click(await screen.findByRole('button', { name: 'Arquivar: Ana Individual' }));
    await confirmWithPassword('Arquivar conta');
    expect(state.rpc).toHaveBeenLastCalledWith('internal_set_account_access', expect.objectContaining({
      p_user_id: 'ind', p_action: 'archive',
    }));
  });

  it('renova o acesso individual vencido sem mexer em organização nem vistorias', async () => {
    render(<VinculosPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Renovar acesso: Lúcia Souza' }));
    fireEvent.change(screen.getByLabelText('Plano individual'), { target: { value: 'plan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Revisar acesso' }));
    await confirmWithPassword('Conceder acesso');
    expect(state.rpc.mock.calls.map(([name]) => name)).toEqual(['mutate_internal_subscription']);
    expect(state.rpc.mock.calls[0][1]).toEqual(expect.objectContaining({ p_subscription_id: 'sub-1', p_action: 'update' }));
  });

  it('arquiva como teste e promove a programador, cada um com senha', async () => {
    state.permissions.add('staff.manage');
    render(<VinculosPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar como teste: Lúcia Souza' }));
    expect(screen.getByText(/4 vistoria\(s\) saem de qualquer organização/)).toBeInTheDocument();
    await confirmWithPassword('Arquivar como teste');
    expect(state.rpc).toHaveBeenLastCalledWith('internal_set_account_access', expect.objectContaining({
      p_user_id: 'venc', p_action: 'archive_test',
    }));

    state.invalidate.mockReset();
    fireEvent.click(await screen.findByRole('button', { name: 'Promover: Lúcia Souza' }));
    await confirmWithPassword('Promover');
    expect(state.confirm).toHaveBeenCalledTimes(2);
    expect(state.rpc).toHaveBeenLastCalledWith('manage_internal_staff', expect.objectContaining({
      p_user_id: 'venc', p_role: 'developer', p_status: 'active',
    }));
  });

  it('sinaliza possíveis duplicatas e só oferece liberar a conta de teste', () => {
    render(<VinculosPage />);
    expect(screen.queryByRole('button', { name: /^Promover/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Possíveis duplicatas (2)' }));
    expect(screen.queryByText('Ana Individual')).not.toBeInTheDocument();
    expect(screen.getAllByText('Possível duplicata')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Liberar: Lucia Souza (antiga)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vincular: Lucia Souza (antiga)' })).not.toBeInTheDocument();
  });

  it('sem customer.write só consulta, e erro de carga vira aviso', () => {
    state.permissions = new Set(['customer.read']);
    const view = render(<VinculosPage />);
    expect(screen.queryByRole('button', { name: /Vincular:|Arquivar:|Atribuir vistorias:/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Corrigir todas' })).not.toBeInTheDocument();
    view.unmount();

    state.error = new Error('Esta função ainda não existe no banco: há migration pendente de aplicação.');
    render(<VinculosPage />);
    expect(screen.getByText(/migration pendente/)).toBeInTheDocument();
  });
});
