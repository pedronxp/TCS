import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Signature } from 'lucide-react';
import { Sym } from '@/components/icons/TcsSymbols';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { PageHeader } from '@/components/domain/PageHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import { Segmented } from '@/components/ui/Segmented';
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

type Settings = Record<string, boolean | string>;
type TermState = { enabled: boolean; require_cpf: boolean; title: string; settings: Settings };
export interface TermSetting extends TermState {
  term_key: string;
  updated_at: string;
  version: number;
  updated_by_name: string | null;
}
type Version = { version: number; previous: TermState; current: TermState; reason: string; changed_at: string; changed_by_name: string | null };
type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
type Toggle = { key: string; label: string; help: string; fallback: boolean; effect: (on: boolean) => string };
type TextField = { key: string; label: string };
type Model = { name: string; when: string; action: string; warning?: string; tile?: string; toggles: Toggle[]; texts: TextField[] };

const QUERY_KEY = ['document-term-settings'];
const rpc = () => supabase.rpc.bind(supabase) as unknown as Rpc;
const PENDING_NOTE = 'Guardado. Passa a valer quando o app aplicar textos personalizados.';

const agentSignature = (fallback: boolean): Toggle => ({
  key: 'require_agent_signature', label: 'Exigir assinatura do agente', help: 'O agente assina antes de emitir o documento.', fallback,
  effect: (on) => on ? 'O agente passa a assinar antes de emitir.' : 'O documento pode ser emitido sem a assinatura do agente.',
});
const LEGAL: TextField = { key: 'legal_text', label: 'Base legal' };

/** Mesmas chaves que o servidor aceita por modelo (20261213130000). */
const MODELS: Record<string, Model> = {
  interdiction_term: {
    name: 'Termo de interdição', action: 'Gerar termo de interdição', tile: 'bg-tile-red',
    when: 'Aparece em vistorias de risco alto e muito alto (R3 e R4), seguido da ciência do morador.',
    toggles: [agentSignature(true)], texts: [{ key: 'reason_text', label: 'Texto do motivo' }, LEGAL],
  },
  inspection_report: {
    name: 'Relatório de vistoria', action: 'Gerar relatório', tile: 'bg-tile-blue',
    when: 'Aparece ao concluir qualquer vistoria.',
    warning: 'É o documento principal da vistoria. Desligar não é recomendado.',
    toggles: [agentSignature(false)], texts: [LEGAL],
  },
  technical_report: {
    name: 'Laudo técnico', action: 'Abrir laudo', tile: 'bg-tile-indigo',
    when: 'Aparece no detalhe da vistoria e nos relatórios do administrador.',
    toggles: [], texts: [LEGAL],
  },
  acknowledgement_receipt: {
    name: 'Ciência do morador', action: 'Registrar ciência', tile: 'bg-tile-teal',
    when: 'Aparece depois de gerar um dos documentos acima.',
    toggles: [
      {
        key: 'require_signature', label: 'Exigir assinatura do morador', help: 'O morador assina na tela.', fallback: true,
        effect: (on) => on ? 'O morador passa a assinar para registrar a ciência.' : 'Basta registrar ciente, recusa ou ausência, sem assinatura.',
      },
      {
        key: 'require_witness', label: 'Exigir testemunha', help: 'Nome e assinatura de uma testemunha.', fallback: false,
        effect: (on) => on ? 'Toda ciência passa a exigir uma testemunha.' : 'A testemunha deixa de ser obrigatória.',
      },
    ],
    texts: [{ key: 'declaration_text', label: 'Texto da declaração' }],
  },
};

const modelOf = (term: TermSetting): Model => MODELS[term.term_key] ?? { name: term.title, when: '', action: term.title, toggles: [], texts: [] };
const stateOf = (term: TermSetting): TermState => ({ enabled: term.enabled, require_cpf: term.require_cpf, title: term.title, settings: term.settings ?? {} });
const toggleValue = (state: TermState, toggle: Toggle) => (state.settings[toggle.key] as boolean | undefined) ?? toggle.fallback;
const shortDate = (value: string) => new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Uma linha por item alterado, com a consequência para os agentes. */
function describeChanges(model: Model, before: TermState, after: TermState) {
  const changes: Array<{ key: string; label: string; effect: string }> = [];
  if (before.enabled !== after.enabled) {
    changes.push({
      key: 'enabled', label: `Modelo ${after.enabled ? 'ativado' : 'desativado'}`,
      effect: after.enabled ? `Agentes passam a ver "${model.action}" na próxima sincronização.`
        : `Agentes deixam de ver "${model.action}" na próxima sincronização. Documentos já gerados continuam válidos.`,
    });
  }
  if (before.require_cpf !== after.require_cpf) {
    changes.push({
      key: 'require_cpf', label: `Exigir CPF do notificado: ${after.require_cpf ? 'ligado' : 'desligado'}`,
      effect: after.require_cpf ? 'Agentes passam a ver o campo CPF, obrigatório e com conferência dos dígitos, na próxima sincronização. O CPF aparece no PDF.'
        : 'Agentes deixam de ver o campo CPF na próxima sincronização. Nada de CPF é gravado. Termos já gerados não mudam.',
    });
  }
  for (const toggle of model.toggles) {
    const on = toggleValue(after, toggle);
    if (toggleValue(before, toggle) !== on) changes.push({ key: toggle.key, label: `${toggle.label}: ${on ? 'ligado' : 'desligado'}`, effect: toggle.effect(on) });
  }
  for (const field of [{ key: 'title', label: 'Título' }, ...model.texts]) {
    const read = (state: TermState) => String((field.key === 'title' ? state.title : state.settings[field.key]) ?? '');
    if (read(before) !== read(after)) changes.push({ key: field.key, label: `${field.label}: alterado`, effect: 'Guardado para os próximos documentos. Os já gerados não mudam.' });
  }
  return changes;
}

export function ModelosTermosPage() {
  const { profile } = useAuth();
  const allowed = profile?.role === 'owner' || profile?.role === 'developer';
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const query = useQuery({
    queryKey: QUERY_KEY,
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await rpc()('get_document_term_settings');
      if (error) throw new Error(error.message);
      return (data ?? []) as TermSetting[];
    },
  });

  if (!allowed) {
    return <Alert variant="destructive"><AlertTitle>Acesso negado</AlertTitle><AlertDescription>Somente proprietário e desenvolvedor configuram os modelos.</AlertDescription></Alert>;
  }

  const terms = query.data ?? [];
  const current = terms.find((term) => term.term_key === selected) ?? terms[0];

  return (
    <section className="page-stack">
      <PageHeader title="Modelos de termos" description="Documentos que o app gera. Ative e configure. Toda alteração pede justificativa e a sua senha." />
      <p role="note" className="flex items-center gap-2.5 rounded-lg bg-card px-4 py-3 text-sm shadow-card"><Sym.info className="!size-4 shrink-0 text-accent-foreground" aria-hidden="true" />O site já segue o que está ligado, o CPF e a ciência do morador. "Exigir assinatura do agente" fica guardado, mas ainda não muda nada no app nem no site.</p>

      {query.isLoading && (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]" role="status" aria-label="Carregando modelos">
          <Skeleton className="h-64" /><Skeleton className="h-64" />
        </div>
      )}
      {query.isError && (
        <Alert variant="destructive">
          <AlertTitle>Não foi possível carregar os modelos</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>A consulta ao servidor falhou. Nada foi alterado. Confira a conexão e tente de novo.</p>
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Tentar de novo</Button>
          </AlertDescription>
        </Alert>
      )}
      {query.data && terms.length === 0 && (
        <Card><CardContent className="space-y-2 p-8 text-center">
          <Signature className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="font-semibold">Nenhum modelo de termo</p>
          <p className="text-sm text-muted-foreground">Os modelos aparecem aqui quando a equipe técnica publica o primeiro. Até lá, o app não oferece documentos para gerar.</p>
        </CardContent></Card>
      )}
      {current && (
        <div className="grid items-start gap-5 lg:grid-cols-[320px_1fr]">
          <div>
            <Card className="overflow-hidden">
              <p className="border-b border-hairline px-4 py-2.5 text-xs font-medium text-muted-foreground">{terms.length} modelos · {terms.filter((term) => term.enabled).length} ativos</p>
              <ul className="divide-y divide-hairline">
                {terms.map((term) => (
                  <li key={term.term_key}>
                    <button type="button" aria-current={term.term_key === current.term_key ? 'true' : undefined}
                      onClick={() => setSelected(term.term_key)}
                      className="flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left outline-none hover:bg-fill/[0.06] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-[current=true]:bg-fill/[0.12]">
                      <ModelTile model={modelOf(term)} enabled={term.enabled} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{modelOf(term).name}</span>
                        <span className="block text-xs text-muted-foreground">{term.enabled ? 'Ativo' : 'Desativado'} · versão {term.version} · {shortDate(term.updated_at)}</span>
                      </span>
                      <span className={`shrink-0 rounded-[6px] px-2 py-0.5 text-xs font-semibold ${term.enabled ? 'bg-success-soft text-success-foreground' : 'bg-fill/[0.12] text-muted-foreground'}`}>{term.enabled ? 'Ativo' : 'Desativado'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            <p className="px-1 pt-2.5 text-xs leading-4 text-muted-foreground">Desativar um modelo esconde o botão de gerar no app. Documentos já gerados continuam válidos.</p>
          </div>
          <TermDetail key={`${current.term_key}:${current.version}`} term={current}
            onSaved={() => queryClient.invalidateQueries({ queryKey: QUERY_KEY })} />
        </div>
      )}
    </section>
  );
}

function TermDetail({ term, onSaved }: { term: TermSetting; onSaved: () => Promise<unknown> }) {
  const model = modelOf(term);
  const saved = stateOf(term);
  const [draft, setDraft] = useState<TermState>(saved);
  const [confirming, setConfirming] = useState(false);
  const [tab, setTab] = useState<'config' | 'history'>('config');
  const changes = describeChanges(model, saved, draft);
  const changed = (key: string) => changes.some((change) => change.key === key)
    ? <span className="ml-1 text-xs font-semibold text-warning">· alterado</span> : null;
  const patch = (next: Partial<TermState>) => setDraft((current) => ({ ...current, ...next }));
  /** Vazio remove a chave: o app segue o comportamento padrão. */
  const setSetting = (key: string, value: boolean | string) => setDraft((current) => {
    const settings = { ...current.settings };
    if (value === '') delete settings[key]; else settings[key] = value;
    return { ...current, settings };
  });

  async function save(reason: string) {
    const { error } = await rpc()('update_document_term_setting', {
      p_term_key: term.term_key, p_enabled: draft.enabled, p_require_cpf: draft.require_cpf,
      p_settings: draft.title === saved.title ? draft.settings : { ...draft.settings, title: draft.title },
      p_reason: reason,
    });
    if (error) throw new Error(error.message);
    toast.success(`Salvo · ${model.name} versão ${term.version + 1}`, { description: 'Vale para os agentes na próxima sincronização.' });
    setConfirming(false);
    await onSaved();
  }

  const id = (suffix: string) => `${term.term_key}-${suffix}`;
  return (
    <Card role="region" aria-label={model.name}>
      <CardContent className="space-y-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <ModelTile model={model} enabled={draft.enabled} size="lg" />
            <div className="min-w-0">
              <h2 className="text-[22px] font-semibold leading-7">{model.name}</h2>
              <p className="mt-0.5 text-sm leading-5 text-muted-foreground">{model.when}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Última alteração: <strong className="font-semibold text-foreground">{term.updated_by_name ?? 'configuração inicial'}</strong> · {dateTime(term.updated_at)} · versão {term.version}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor={id('enabled')}>Ativo{changed('enabled')}</Label>
            <Switch id={id('enabled')} checked={draft.enabled} onCheckedChange={(enabled) => patch({ enabled })} />
          </div>
        </div>
        {!draft.enabled && <p className="text-sm text-muted-foreground">O app deixa de oferecer "{model.action}". Os documentos já emitidos continuam abrindo.</p>}
        {!draft.enabled && model.warning && <Alert variant="destructive"><AlertDescription>{model.warning}</AlertDescription></Alert>}

        <Segmented label="Seção do modelo" value={tab} onChange={setTab} className="w-fit max-w-full sm:flex"
          options={[{ value: 'config', label: 'Configuração' }, { value: 'history', label: 'Histórico' }]} />
        {tab === 'config' && (
          <div className="space-y-4">
            {(term.term_key === 'interdiction_term' || model.toggles.length > 0) && (
              <fieldset>
                <legend className="mb-2 text-[13px] font-semibold text-muted-foreground">Campos e regras</legend>
                <div className="divide-y divide-hairline rounded-[10px] border border-hairline">
                {term.term_key === 'interdiction_term' && (
                  <ToggleRow id={id('cpf')} label="Exigir CPF do notificado" mark={changed('require_cpf')}
                    help={draft.require_cpf ? 'CPF é dado pessoal sensível: ligue só com base legal definida.' : 'Sem campo de CPF no app, sem linha no PDF e nada gravado.'}
                    checked={draft.require_cpf} onChange={(require_cpf) => patch({ require_cpf })} />
                )}
                {model.toggles.map((toggle) => (
                  <ToggleRow key={toggle.key} id={id(toggle.key)} label={toggle.label} mark={changed(toggle.key)}
                    help={`${toggle.help} ${PENDING_NOTE}`} checked={toggleValue(draft, toggle)} onChange={(on) => setSetting(toggle.key, on)} />
                ))}
                </div>
              </fieldset>
            )}
            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold text-muted-foreground">Textos do documento</legend>
              <div className="divide-y divide-hairline rounded-[10px] border border-hairline">
              <div className="space-y-1.5 px-3.5 py-3">
                <Label htmlFor={id('title')}>Título{changed('title')}</Label>
                <Input id={id('title')} maxLength={120} value={draft.title} onChange={(event) => patch({ title: event.target.value })} />
                <p className="text-xs text-muted-foreground">{PENDING_NOTE}</p>
              </div>
              {model.texts.map((field) => (
                <div key={field.key} className="space-y-1.5 px-3.5 py-3">
                  <Label htmlFor={id(field.key)}>{field.label}{changed(field.key)}</Label>
                  <Textarea id={id(field.key)} rows={3} maxLength={4000} placeholder="Vazio: texto padrão do documento"
                    value={String(draft.settings[field.key] ?? '')} onChange={(event) => setSetting(field.key, event.target.value)} />
                  <p className="text-xs text-muted-foreground">{PENDING_NOTE}</p>
                </div>
              ))}
              </div>
            </fieldset>
          </div>
        )}
        {tab === 'history' && <History term={term} model={model} />}

        {changes.length > 0 && (
          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-warning-soft p-3">
            <p className="text-sm font-medium">{changes.length === 1 ? '1 alteração não salva' : `${changes.length} alterações não salvas`}</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDraft(saved)}>Descartar</Button>
              <Button disabled={draft.title.trim().length < 3} onClick={() => setConfirming(true)}>Revisar e salvar</Button>
            </div>
          </div>
        )}
      </CardContent>
      {confirming && (
        <HighRiskDialog open title={`Salvar alterações · ${model.name}`}
          description={`Versão atual ${term.version}. Salvar publica a versão ${term.version + 1} e registra a justificativa na auditoria.`}
          confirmLabel={`Salvar versão ${term.version + 1}`} onClose={() => setConfirming(false)} onConfirm={save}>
          <div className="space-y-2 rounded-lg bg-warning-soft p-3 text-sm" aria-live="polite">
            <ul className="space-y-1">
              {changes.map((change) => <li key={change.key}><strong>{change.label}.</strong> {change.effect}</li>)}
              <li>A versão {term.version} fica guardada.</li>
            </ul>
          </div>
        </HighRiskDialog>
      )}
    </Card>
  );
}

function ToggleRow({ id, label, mark, help, checked, onChange }: {
  id: string; label: string; mark: React.ReactNode; help: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-3.5 py-3">
      <div>
        <Label htmlFor={id} className="font-semibold">{label}</Label>{mark}
        <p id={`${id}-help`} className="text-xs text-muted-foreground">{help}</p>
      </div>
      <Switch id={id} aria-describedby={`${id}-help`} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function ModelTile({ model, enabled, size }: { model: Model; enabled: boolean; size: 'sm' | 'lg' }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center text-white dark:text-black ${enabled ? model.tile ?? 'bg-tile-gray' : 'bg-tile-gray'} ${size === 'lg' ? 'h-11 w-11 rounded-[10px]' : 'h-[30px] w-[30px] rounded-[7px]'}`}>
      <Sym.signature className={size === 'lg' ? '!size-6' : '!size-[17px]'} strokeWidth={2} />
    </span>
  );
}

function History({ term, model }: { term: TermSetting; model: Model }) {
  const query = useQuery({
    queryKey: [...QUERY_KEY, 'history', term.term_key, term.version],
    queryFn: async () => {
      const { data, error } = await rpc()('get_document_term_history', { p_term_key: term.term_key });
      if (error) throw new Error(error.message);
      return (data ?? []) as Version[];
    },
  });
  if (query.isLoading) return <Skeleton className="h-24" />;
  if (query.isError) return <p className="text-sm text-destructive">Não foi possível carregar o histórico.</p>;
  return (
    <div className="space-y-3">
      {query.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma alteração desde a configuração inicial.</p>}
      <ol className="space-y-3">
        {query.data?.map((item) => (
          <li key={item.version} className="rounded-lg border p-3 text-sm">
            <p className="font-medium">Versão {item.version} · {item.changed_by_name ?? 'Equipe TCS'} · {dateTime(item.changed_at)}</p>
            <p>{describeChanges(model, item.previous, item.current).map((change) => change.label).join(' · ') || 'Sem mudança nos campos'}</p>
            <p className="text-muted-foreground">“{item.reason}”</p>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">Cada versão fica guardada.</p>
    </div>
  );
}
