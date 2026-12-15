import { useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { ActionSheet } from '@/components/accountLinks/ActionSheet';
import { Alert, AlertDescription } from '@/components/ui/Alert';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { supabase } from '@/lib/supabase';
import {
  accountLinkRpc,
  type LinkAccount,
  type LinkOrganization,
  type LinkPreview,
  type MemberOrphans,
  type OrphanInspection,
} from '@/hooks/useAccountLinks';

export function NativeSelect({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn('flex h-[30px] w-full rounded-[7px] border-0 bg-card px-2.5 text-sm shadow-[0_0_0_0.5px_rgba(0,0,0,0.12),0_1px_1px_rgba(0,0,0,0.05)] focus:outline-none focus:ring-[3px] focus:ring-ring/25 dark:bg-muted max-lg:h-11', className)}
    />
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

/** Escolha única em formato segmentado (rádios nativos). */
function Choice<T extends string>({ legend, name, value, options, onChange }: {
  legend: string;
  name: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([option, label]) => (
          <label
            key={option}
            className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm focus-within:ring-2 focus-within:ring-ring ${value === option ? 'bg-accent font-semibold' : ''}`}
          >
            <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function OrganizationList({ organizations, value, onChange }: {
  organizations: LinkOrganization[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const visible = organizations.filter((item) => `${item.name} ${item.municipality ?? ''}`.toLocaleLowerCase('pt-BR').includes(term));
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Organização</legend>
      <Input aria-label="Buscar organização" placeholder="Buscar por nome ou cidade" value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="mt-2 max-h-36 overflow-y-auto rounded-lg border p-1">
        {visible.map((item) => (
          <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-secondary">
            <input type="radio" name="organization" checked={value === item.id} onChange={() => onChange(item.id)} />
            <span className="font-medium">{item.name}</span>
            <span className="text-muted-foreground">{item.municipality}</span>
          </label>
        ))}
        {visible.length === 0 && <p className="px-2 py-2 text-sm text-muted-foreground">Nenhuma organização encontrada.</p>}
      </div>
    </fieldset>
  );
}

const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('pt-BR') : 'sem data');
const plural = (count: number) => `${count} ${count === 1 ? 'vistoria' : 'vistorias'}`;

type SheetProps = { account: LinkAccount; onClose: () => void; onDone: () => Promise<unknown> };

const ROLES = [['agent', 'Agente'], ['supervisor', 'Supervisor'], ['admin', 'Administrador']] as const;
const SCOPES = [['all', 'Todas'], ['city', 'Só da cidade da organização'], ['none', 'Nenhuma']] as const;

export function LinkSheet({ account, organizations, onClose, onDone }: SheetProps & { organizations: LinkOrganization[] }) {
  const [organizationId, setOrganizationId] = useState('');
  const [role, setRole] = useState<(typeof ROLES)[number][0]>('agent');
  const [scope, setScope] = useState<(typeof SCOPES)[number][0]>('none');
  const preview = useQuery({
    queryKey: ['internal-account-link-preview', account.user_id, organizationId],
    enabled: Boolean(organizationId),
    retry: false,
    queryFn: () => accountLinkRpc<LinkPreview>('internal_preview_account_link', {
      p_user_id: account.user_id,
      p_organization_id: organizationId,
    }),
  });
  const organization = organizations.find((item) => item.id === organizationId);
  const data = preview.data;
  const moving = !data ? 0 : scope === 'all' ? data.total : scope === 'city' ? data.same_city : 0;
  const staying = data ? data.total - moving : 0;
  const roleLabel = ROLES.find(([value]) => value === role)?.[1];

  return (
    <ActionSheet
      title="Vincular a organização"
      description={`${account.name} · ${account.email ?? 'sem e-mail'}`}
      confirmLabel="Vincular conta"
      ready={Boolean(organization && data && !preview.error)}
      onClose={onClose}
      summary={
        preview.error ? <p>Não foi possível calcular a prévia</p>
          : !organization || !data ? <p>Escolha a organização para calcular a prévia.</p> : (
            <>
              <p>{account.name} entra em <strong>{organization.name}</strong> como <strong>{roleLabel}</strong>.</p>
              {moving > 0 && <p><strong>{plural(moving)}</strong> passam para a organização{scope === 'city' ? ` (só as de ${data.organization_city ?? 'sua cidade'})` : ` (de ${day(data.first_at)} a ${day(data.last_at)})`}.</p>}
              {staying > 0 && <p>{plural(staying)} {scope === 'city' ? 'de outras cidades ' : ''}ficam com a conta.</p>}
              {data.total === 0 && <p>Esta conta não tem vistorias sem organização.</p>}
            </>
          )
      }
      run={async (reason, operationId) => {
        await accountLinkRpc('internal_link_account', {
          p_user_id: account.user_id,
          p_organization_id: organizationId,
          p_role: role,
          p_inspections: scope,
          p_reason: reason,
          p_operation_id: operationId,
        });
        await onDone();
        return `${account.name} vinculada a ${organization?.name} · ${plural(moving)} movidas`;
      }}
    >
      <OrganizationList organizations={organizations} value={organizationId} onChange={setOrganizationId} />
      <Choice legend="Papel" name="role" value={role} options={ROLES} onChange={setRole} />
      <Choice legend="Vistorias que vão junto" name="scope" value={scope} options={SCOPES} onChange={setScope} />
    </ActionSheet>
  );
}

export function AssignSheet({ account, organizations, onClose, onDone }: SheetProps & { organizations: LinkOrganization[] }) {
  const [organizationId, setOrganizationId] = useState('');
  const [city, setCity] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const list = useQuery({
    queryKey: ['internal-orphan-inspections', account.user_id],
    retry: false,
    queryFn: () => accountLinkRpc<OrphanInspection[]>('internal_list_orphan_inspections', { p_user_id: account.user_id }),
  });
  const rows = list.data ?? [];
  const cities = [...new Set(rows.map((row) => row.city))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const visible = rows.filter((row) => {
    const date = row.inspected_at?.slice(0, 10) ?? '';
    return (!city || row.city === city) && (!from || date >= from) && (!to || (date !== '' && date <= to));
  });
  const allSelected = visible.length > 0 && visible.every((row) => selected.has(row.id));
  const organization = organizations.find((item) => item.id === organizationId);
  const chosen = rows.filter((row) => selected.has(row.id));
  const who = account.staff_role === 'owner' ? 'O proprietário' : 'A conta';

  function toggle(ids: string[], checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
      return next;
    });
  }

  return (
    <ActionSheet
      title="Atribuir vistorias a uma organização"
      description={`${account.name} · ${account.email ?? 'sem e-mail'}`}
      confirmLabel="Atribuir vistorias"
      ready={Boolean(organization) && chosen.length > 0}
      onClose={onClose}
      summary={
        <>
          <p>{organization && chosen.length > 0
            ? `${plural(chosen.length)} (${[...new Set(chosen.map((row) => row.city))].join(', ')}) passam para ${organization.name}.`
            : 'Escolha a organização e as vistorias.'}</p>
          <p className="font-semibold">{who} não vira membro da organização. Só as vistorias mudam de dono.</p>
        </>
      }
      run={async (reason, operationId) => {
        await accountLinkRpc('internal_assign_inspections', {
          p_user_id: account.user_id,
          p_organization_id: organizationId,
          p_inspection_ids: chosen.map((row) => row.id),
          p_reason: reason,
          p_operation_id: operationId,
        });
        await onDone();
        return `${plural(chosen.length)} atribuídas a ${organization?.name}`;
      }}
    >
      <OrganizationList organizations={organizations} value={organizationId} onChange={setOrganizationId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id="assign-city" label="Cidade">
          <NativeSelect id="assign-city" value={city} onChange={(event) => setCity(event.target.value)}>
            <option value="">Todas</option>
            {cities.map((item) => <option key={item} value={item}>{item}</option>)}
          </NativeSelect>
        </Field>
        <Field id="assign-from" label="De">
          <Input id="assign-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field id="assign-to" label="Até">
          <Input id="assign-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </Field>
      </div>
      {list.error && <Alert variant="destructive" role="alert"><AlertDescription>{list.error.message}</AlertDescription></Alert>}
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox checked={allSelected} onCheckedChange={(checked) => toggle(visible.map((row) => row.id), checked === true)} />
        Selecionar as {visible.length} filtradas
      </label>
      <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border p-2">
        {visible.map((row) => (
          <li key={row.id}>
            <label className="flex items-center gap-2 rounded-md px-1 py-1 text-sm">
              <Checkbox checked={selected.has(row.id)} onCheckedChange={(checked) => toggle([row.id], checked === true)} />
              <span>{day(row.inspected_at)} · {row.city} · {row.address ?? row.protocol ?? 'sem endereço'}</span>
            </label>
          </li>
        ))}
      </ul>
    </ActionSheet>
  );
}

const DURATIONS = [['30', '30 dias'], ['90', '90 dias'], ['365', '1 ano']] as const;

export function AccessSheet({ account, canGrantPlan, canCreateKey, onClose, onDone, onKey }: SheetProps & {
  canGrantPlan: boolean;
  canCreateKey: boolean;
  onKey: (token: string) => void;
}) {
  const [mode, setMode] = useState<'plan' | 'key'>(canGrantPlan ? 'plan' : 'key');
  const [planId, setPlanId] = useState('');
  const [days, setDays] = useState<(typeof DURATIONS)[number][0]>('30');
  const [municipality, setMunicipality] = useState('');
  const [uf, setUf] = useState('');
  const plans = useQuery({
    queryKey: ['internal-account-links-plans'],
    enabled: canGrantPlan,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('plans')
        .select('id,name')
        .eq('audience', 'individual')
        .neq('status', 'retired')
        .order('name');
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });
  // Com um só plano individual não há o que escolher.
  const plan = plans.data?.length === 1 ? plans.data[0] : plans.data?.find((item) => item.id === planId);
  const duration = DURATIONS.find(([value]) => value === days)?.[1];
  const ready = mode === 'plan' ? Boolean(plan) : municipality.trim().length >= 2 && /^[A-Z]{2}$/.test(uf);

  return (
    <ActionSheet
      title="Conceder ou renovar acesso individual"
      description={`${account.name} · ${account.email ?? 'sem e-mail'}`}
      confirmLabel="Conceder acesso"
      ready={ready}
      onClose={onClose}
      summary={
        mode === 'plan' ? (
          <>
            <p>{account.name} recebe {plan ? <>o plano <strong>{plan.name}</strong></> : 'um plano individual'} por <strong>{duration}</strong>, sem cobrança.</p>
            <p>Organização e vistorias não mudam.</p>
            {account.situation === 'unapproved' && <p>A conta não está aprovada: depois, use “Liberar” para ela entrar.</p>}
          </>
        ) : <p>Nova chave individual de {duration} para {municipality.trim() || '…'}/{uf || '…'}, válida para resgate por 7 dias. Entregue a {account.name}.</p>
      }
      run={async (reason, operationId) => {
        if (mode === 'key') {
          const result = await accountLinkRpc<{ token?: string }>('create_individual_access_key', {
            p_municipio: municipality.trim(),
            p_uf: uf,
            p_access_days: Number(days),
            p_expires_in_minutes: 10_080,
            p_reason: reason,
            p_operation_id: operationId,
          });
          if (result.token) onKey(result.token);
          await onDone();
          return `Chave de ${duration} gerada para ${account.name}`;
        }
        const now = new Date();
        await accountLinkRpc('mutate_internal_subscription', {
          p_customer_id: `user:${account.user_id}`,
          p_subscription_id: account.subscription_id ?? '',
          p_action: account.subscription_id ? 'update' : 'create',
          p_payload: {
            plan_id: plan?.id,
            status: 'active',
            current_period_start: now.toISOString(),
            current_period_end: new Date(now.getTime() + Number(days) * 86_400_000).toISOString(),
            trial_ends_at: '',
            grace_ends_at: '',
          },
          p_reason: reason,
          p_operation_id: operationId,
        });
        await onDone();
        return `${account.name} com acesso individual por ${duration}`;
      }}
    >
      {canGrantPlan && canCreateKey && (
        <Choice legend="Forma" name="mode" value={mode} options={[['plan', 'Plano direto na conta'], ['key', 'Chave para resgatar']] as const} onChange={setMode} />
      )}
      {mode === 'plan' && (plans.data?.length ?? 0) > 1 && (
        <Field id="access-plan" label="Plano individual">
          <NativeSelect id="access-plan" value={planId} onChange={(event) => setPlanId(event.target.value)}>
            <option value="">Selecione</option>
            {plans.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </NativeSelect>
        </Field>
      )}
      {mode === 'key' && (
        <div className="grid grid-cols-[1fr_5rem] gap-3">
          <Field id="access-municipality" label="Município">
            <Input id="access-municipality" value={municipality} onChange={(event) => setMunicipality(event.target.value)} />
          </Field>
          <Field id="access-uf" label="UF">
            <Input id="access-uf" maxLength={2} value={uf} onChange={(event) => setUf(event.target.value.toUpperCase())} />
          </Field>
        </div>
      )}
      {plans.error && <Alert variant="destructive" role="alert"><AlertDescription>{plans.error.message}</AlertDescription></Alert>}
      <Choice legend="Duração" name="days" value={days} options={DURATIONS} onChange={setDays} />
    </ActionSheet>
  );
}

const STAFF_ROLES = [['support', 'Suporte'], ['auditor', 'Auditoria'], ['developer', 'Programador']] as const;

export function PromoteSheet({ account, onClose, onDone }: SheetProps) {
  const [role, setRole] = useState<(typeof STAFF_ROLES)[number][0]>('developer');
  const label = STAFF_ROLES.find(([value]) => value === role)?.[1];
  return (
    <ActionSheet
      title="Promover a equipe interna"
      description={`${account.name} · ${account.email ?? 'sem e-mail'}`}
      confirmLabel="Promover"
      ready
      onClose={onClose}
      summary={
        <>
          <p>{account.name} passa a ser equipe interna, papel <strong>{label}</strong>.</p>
          <p className="font-semibold">A conta passa a ver dados de todas as organizações.</p>
        </>
      }
      run={async (reason, operationId) => {
        await accountLinkRpc('manage_internal_staff', {
          p_user_id: account.user_id,
          p_role: role,
          p_status: 'active',
          p_reason: reason,
          p_operation_id: operationId,
        });
        await onDone();
        return `${account.name} promovida a ${label}`;
      }}
    >
      <Choice legend="Papel interno" name="staff-role" value={role} options={STAFF_ROLES} onChange={setRole} />
    </ActionSheet>
  );
}

export type AccessAction = 'block' | 'unblock' | 'archive' | 'archive_test';

/** Bloquear, liberar e "marcar como teste ou arquivar". */
export function StatusSheet({ account, initial, onClose, onDone }: SheetProps & { initial: 'block' | 'unblock' | 'archive_test' }) {
  const [action, setAction] = useState<AccessAction>(initial);
  const retiring = initial === 'archive_test';
  const content = {
    block: {
      title: 'Bloquear conta',
      button: 'Bloquear conta',
      text: `${account.name} perde o acesso e as sessões abertas são encerradas. Nada é apagado.`,
      done: `${account.name} bloqueada`,
    },
    unblock: {
      title: 'Liberar conta',
      button: 'Liberar conta',
      text: account.test_inspection_count > 0
        ? `${account.name} volta a poder entrar e ${plural(account.test_inspection_count)} de teste voltam como antes.`
        : `${account.name} volta a poder entrar no sistema (conta aprovada).`,
      done: `${account.name} liberada`,
    },
    archive: {
      title: 'Marcar como teste ou arquivar',
      button: 'Arquivar conta',
      text: `${account.name} sai da lista de pendências e perde o acesso. As vistorias ficam como estão. Nada é apagado.`,
      done: `${account.name} arquivada`,
    },
    archive_test: {
      title: 'Marcar como teste ou arquivar',
      button: 'Marcar como teste',
      text: `${account.name} é conta de teste e perde o acesso. ${plural(account.inspection_count)} saem de qualquer organização e dos relatórios. “Liberar” desfaz.`,
      done: `${account.name} marcada como teste`,
    },
  }[action];

  return (
    <ActionSheet
      title={content.title}
      description={`${account.name} · ${account.email ?? 'sem e-mail'}`}
      confirmLabel={content.button}
      destructive={action === 'block'}
      ready
      onClose={onClose}
      summary={<p>{content.text}</p>}
      run={async (reason, operationId) => {
        await accountLinkRpc('internal_set_account_access', {
          p_user_id: account.user_id,
          p_action: action,
          p_reason: reason,
          p_operation_id: operationId,
        });
        await onDone();
        return content.done;
      }}
    >
      {retiring && (
        <Choice legend="Escolha" name="retire" value={action} options={[['archive_test', 'Teste'], ['archive', 'Arquivar']] as const} onChange={setAction} />
      )}
    </ActionSheet>
  );
}

export function BackfillSheet({ rows, onClose, onDone }: {
  rows: MemberOrphans[];
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [scope, setScope] = useState<'all' | 'city'>('all');
  const count = (row: MemberOrphans) => (scope === 'all' ? row.total : row.same_city);
  const total = rows.reduce((sum, row) => sum + count(row), 0);
  return (
    <ActionSheet
      title="Corrigir vistorias de membros"
      description="Cada pessoa leva as vistorias soltas para a organização de que já é membro."
      confirmLabel={`Corrigir ${plural(total)}`}
      ready={total > 0}
      onClose={onClose}
      summary={
        <ul>
          {rows.map((row) => <li key={row.user_id}>{row.name}: {plural(count(row))} para {row.organization_name}</li>)}
        </ul>
      }
      run={async (reason, operationId) => {
        await accountLinkRpc('internal_backfill_member_inspections', {
          p_user_ids: rows.map((row) => row.user_id),
          p_scope: scope,
          p_reason: reason,
          p_operation_id: operationId,
        });
        await onDone();
        return `${plural(total)} corrigidas`;
      }}
    >
      <Choice legend="Escopo" name="backfill-scope" value={scope} options={[['all', 'Todas'], ['city', 'Só da cidade da organização']] as const} onChange={setScope} />
    </ActionSheet>
  );
}
