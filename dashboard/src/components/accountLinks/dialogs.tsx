import { useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, AlertDescription } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { supabase } from '@/lib/supabase';
import {
  accountLinkRpc,
  type LinkAccount,
  type LinkOrganization,
  type LinkPreview,
  type OrphanInspection,
} from '@/hooks/useAccountLinks';

/** Ação já revisada, à espera de justificativa e senha. */
export interface PendingAction {
  title: string;
  summary: string;
  confirmLabel: string;
  run: (reason: string) => Promise<void>;
}

export function NativeSelect({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring ${className}`}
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

function Frame({ title, description, onClose, children }: {
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="mt-4 space-y-4">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

function Failure({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription>{error instanceof Error ? error.message : 'Operação não concluída.'}</AlertDescription>
    </Alert>
  );
}

function OrganizationSelect({ id, organizations, value, onChange }: {
  id: string;
  organizations: LinkOrganization[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field id={id} label="Organização">
      <NativeSelect id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Selecione</option>
        {organizations.map((item) => (
          <option key={item.id} value={item.id}>{item.name}{item.municipality ? ` — ${item.municipality}` : ''}</option>
        ))}
      </NativeSelect>
    </Field>
  );
}

const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('pt-BR') : 'sem data');

const ROLES = [
  ['agent', 'Agente'],
  ['supervisor', 'Supervisor'],
  ['admin', 'Administrador'],
  ['master', 'Coordenador geral'],
] as const;

export function LinkDialog({ account, organizations, onClose, onReview }: {
  account: LinkAccount;
  organizations: LinkOrganization[];
  onClose: () => void;
  onReview: (action: PendingAction) => void;
}) {
  const [organizationId, setOrganizationId] = useState('');
  const [role, setRole] = useState('agent');
  const [scope, setScope] = useState<'all' | 'city' | 'none'>('none');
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

  function review() {
    if (!organization) return;
    const roleLabel = ROLES.find(([value]) => value === role)?.[1];
    onReview({
      title: 'Confirmar vínculo',
      summary: `${account.name} entra em ${organization.name} como ${roleLabel}. ${moving} vistoria(s) sem organização passam a pertencer a ela.`,
      confirmLabel: 'Vincular conta',
      run: async (reason) => {
        await accountLinkRpc('internal_link_account', {
          p_user_id: account.user_id,
          p_organization_id: organization.id,
          p_role: role,
          p_inspections: scope,
          p_reason: reason,
          p_operation_id: crypto.randomUUID(),
        });
      },
    });
  }

  return (
    <Frame title="Vincular a organização" description={`${account.name} · ${account.email ?? 'sem e-mail'}`} onClose={onClose}>
      <OrganizationSelect id="link-organization" organizations={organizations} value={organizationId} onChange={setOrganizationId} />
      <Field id="link-role" label="Papel">
        <NativeSelect id="link-role" value={role} onChange={(event) => setRole(event.target.value)}>
          {ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
      </Field>
      {data && (
        <p className="rounded-lg border bg-muted/40 p-3 text-sm">
          {data.total === 0
            ? 'Esta conta não tem vistorias sem organização.'
            : `${data.total} vistoria(s) sem organização, de ${day(data.first_at)} a ${day(data.last_at)}; ${data.same_city} em ${data.organization_city ?? 'cidade não informada'}.`}
        </p>
      )}
      <Failure error={preview.error} />
      <Field id="link-scope" label="Vistorias que vão junto">
        <NativeSelect id="link-scope" value={scope} onChange={(event) => setScope(event.target.value as typeof scope)}>
          <option value="none">Nenhuma</option>
          <option value="city">Só as da cidade da organização</option>
          <option value="all">Todas</option>
        </NativeSelect>
      </Field>
      <Button type="button" className="w-full" disabled={!organization || !data} onClick={review}>Revisar vínculo</Button>
    </Frame>
  );
}

export function AssignDialog({ account, organizations, onClose, onReview }: {
  account: LinkAccount;
  organizations: LinkOrganization[];
  onClose: () => void;
  onReview: (action: PendingAction) => void;
}) {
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

  function toggle(ids: string[], checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
      return next;
    });
  }

  function review() {
    if (!organization) return;
    const chosen = rows.filter((row) => selected.has(row.id));
    const chosenCities = [...new Set(chosen.map((row) => row.city))].join(', ');
    onReview({
      title: 'Confirmar atribuição de vistorias',
      summary: `${chosen.length} vistoria(s) de ${account.name} (${chosenCities}) passam a pertencer a ${organization.name}. A conta NÃO vira membro dela e a autoria não muda.`,
      confirmLabel: 'Atribuir vistorias',
      run: async (reason) => {
        await accountLinkRpc('internal_assign_inspections', {
          p_user_id: account.user_id,
          p_organization_id: organization.id,
          p_inspection_ids: chosen.map((row) => row.id),
          p_reason: reason,
          p_operation_id: crypto.randomUUID(),
        });
      },
    });
  }

  return (
    <Frame
      title="Atribuir vistorias sem vincular a conta"
      description={`${account.name} continua fora da organização; só as vistorias escolhidas passam a ser dela.`}
      onClose={onClose}
    >
      <OrganizationSelect id="assign-organization" organizations={organizations} value={organizationId} onChange={setOrganizationId} />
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
      <Failure error={list.error} />
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox checked={allSelected} onCheckedChange={(checked) => toggle(visible.map((row) => row.id), checked === true)} />
        Selecionar as {visible.length} filtradas
      </label>
      <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
        {visible.map((row) => (
          <li key={row.id}>
            <label className="flex items-center gap-2 rounded-md px-1 py-1 text-sm">
              <Checkbox checked={selected.has(row.id)} onCheckedChange={(checked) => toggle([row.id], checked === true)} />
              <span>{day(row.inspected_at)} · {row.city} · {row.address ?? row.protocol ?? 'sem endereço'}</span>
            </label>
          </li>
        ))}
      </ul>
      <Button type="button" className="w-full" disabled={!organization || selected.size === 0} onClick={review}>
        Revisar {selected.size} vistoria(s)
      </Button>
    </Frame>
  );
}

export function AccessDialog({ account, canGrantPlan, canCreateKey, onClose, onReview, onKey }: {
  account: LinkAccount;
  canGrantPlan: boolean;
  canCreateKey: boolean;
  onClose: () => void;
  onReview: (action: PendingAction) => void;
  onKey: (token: string) => void;
}) {
  const [mode, setMode] = useState<'plan' | 'key'>(canGrantPlan ? 'plan' : 'key');
  const [planId, setPlanId] = useState('');
  const [days, setDays] = useState('30');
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
  const accessDays = Number(days);
  const validDays = Number.isInteger(accessDays) && accessDays >= 1 && accessDays <= 365;
  const plan = plans.data?.find((item) => item.id === planId);
  const ready = validDays && (mode === 'plan' ? Boolean(plan) : municipality.trim().length >= 2 && /^[A-Z]{2}$/.test(uf));

  function review() {
    if (mode === 'plan') {
      if (!plan) return;
      onReview({
        title: 'Confirmar acesso individual',
        summary: `${account.name} recebe o plano ${plan.name} por ${accessDays} dia(s), sem cobrança.`,
        confirmLabel: 'Conceder acesso',
        run: async (reason) => {
          const now = new Date();
          const end = new Date(now.getTime() + accessDays * 86_400_000);
          await accountLinkRpc('mutate_internal_subscription', {
            p_customer_id: `user:${account.user_id}`,
            p_subscription_id: account.subscription_id ?? '',
            p_action: account.subscription_id ? 'update' : 'create',
            p_payload: {
              plan_id: plan.id,
              status: 'active',
              current_period_start: now.toISOString(),
              current_period_end: end.toISOString(),
              trial_ends_at: '',
              grace_ends_at: '',
            },
            p_reason: reason,
            p_operation_id: crypto.randomUUID(),
          });
        },
      });
      return;
    }
    onReview({
      title: 'Confirmar chave de acesso',
      summary: `Nova chave individual de ${accessDays} dia(s) para ${municipality.trim()}/${uf}, válida para resgate por 7 dias. Entregue a ${account.name}.`,
      confirmLabel: 'Gerar chave',
      run: async (reason) => {
        const result = await accountLinkRpc<{ token?: string }>('create_individual_access_key', {
          p_municipio: municipality.trim(),
          p_uf: uf,
          p_access_days: accessDays,
          p_expires_in_minutes: 10_080,
          p_reason: reason,
          p_operation_id: crypto.randomUUID(),
        });
        if (result.token) onKey(result.token);
      },
    });
  }

  return (
    <Frame title="Conceder acesso individual" description={`${account.name} · ${account.email ?? 'sem e-mail'}`} onClose={onClose}>
      {canGrantPlan && canCreateKey && (
        <Field id="access-mode" label="Forma">
          <NativeSelect id="access-mode" value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
            <option value="plan">Plano direto na conta</option>
            <option value="key">Chave para a pessoa resgatar</option>
          </NativeSelect>
        </Field>
      )}
      {mode === 'plan' ? (
        <Field id="access-plan" label="Plano individual">
          <NativeSelect id="access-plan" value={planId} onChange={(event) => setPlanId(event.target.value)}>
            <option value="">Selecione</option>
            {(plans.data ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </NativeSelect>
        </Field>
      ) : (
        <div className="grid grid-cols-[1fr_5rem] gap-3">
          <Field id="access-municipality" label="Município">
            <Input id="access-municipality" value={municipality} onChange={(event) => setMunicipality(event.target.value)} />
          </Field>
          <Field id="access-uf" label="UF">
            <Input id="access-uf" maxLength={2} value={uf} onChange={(event) => setUf(event.target.value.toUpperCase())} />
          </Field>
        </div>
      )}
      <Field id="access-days" label="Dias de acesso (1 a 365)">
        <Input id="access-days" type="number" min={1} max={365} value={days} onChange={(event) => setDays(event.target.value)} />
      </Field>
      {account.situation === 'unapproved' && (
        <p className="text-sm text-muted-foreground">A conta não está aprovada: depois de conceder, use “Liberar” para ela entrar.</p>
      )}
      <Failure error={plans.error} />
      <Button type="button" className="w-full" disabled={!ready} onClick={review}>Revisar acesso</Button>
    </Frame>
  );
}

export function KeyDialog({ token, onClose }: { token: string; onClose: () => void }) {
  return (
    <Frame title="Chave gerada" description="Ela aparece só agora. Copie e entregue à pessoa." onClose={onClose}>
      <p className="break-all rounded-lg border bg-muted/40 p-3 font-mono text-sm">{token}</p>
      <Button type="button" className="w-full" onClick={onClose}>Já copiei</Button>
    </Frame>
  );
}
