import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Braces,
  Camera,
  ChevronDown,
  Code2,
  ImageIcon,
  ImagePlus,
  Layers3,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { ToolbarActions, useHideGlobalSearch, useToolbarCrumb } from '@/components/layout/Toolbar';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ActionMenu } from '@/components/ui/ActionMenu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/Sheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { jsonArray, jsonBoolean, jsonNumber, jsonObject, jsonString, type JsonObject } from '@/lib/json';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import type { Json } from '@/types/supabase';
import { desenhoDaOpcao } from '../../../utils/desenhoDaOpcao';

interface FormVersion {
  version: number;
  status: string;
  reason: string;
  createdAt: string;
}

interface FormRow {
  id: string;
  systemCode: string | null;
  title: string;
  description: string | null;
  status: string;
  active: boolean;
  municipality: string | null;
  version: number;
  questions: Json;
  classification: Json;
  phases: Json;
  calculationType: string;
  updatedAt: string;
  versions: FormVersion[];
}

type PendingAction = {
  form: FormRow;
  action: 'publish' | 'rollback' | 'deactivate' | 'set_status';
  version?: number;
  operationalStatus?: FormOperationalStatus;
};

type FormOperationalStatus = 'active' | 'maintenance' | 'inactive';

function parseForms(value: Json | null): FormRow[] {
  return jsonArray(value).map(jsonObject).filter(Boolean).map((row) => ({
    id: jsonString(row?.id) || '',
    systemCode: jsonString(row?.system_code),
    title: jsonString(row?.title) || 'Formulário',
    description: jsonString(row?.description),
    status: jsonString(row?.status) || 'rascunho',
    active: jsonBoolean(row?.active) || false,
    municipality: jsonString(row?.municipality),
    version: jsonNumber(row?.version) || 1,
    questions: row?.questions ?? [],
    classification: row?.classification ?? {},
    phases: row?.phases ?? [],
    calculationType: jsonString(row?.calculation_type) || 'soma_total',
    updatedAt: jsonString(row?.updated_at) || new Date(0).toISOString(),
    versions: jsonArray(row?.versions).map(jsonObject).filter(Boolean).map((version) => ({
      version: jsonNumber(version?.version) || 0,
      status: jsonString(version?.status) || 'rascunho',
      reason: jsonString(version?.reason) || '',
      createdAt: jsonString(version?.created_at) || new Date(0).toISOString(),
    })),
  }));
}

export function FormsPage() {
  const { can, user, profile } = useAuth();
  const { formId: previewId } = useParams<{ formId?: string }>();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [switchTo, setSwitchTo] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'all' | 'global' | 'municipal'>('all');
  // Em tela estreita só cabe um painel: abrir pela lista mostra o catálogo inteiro em vez de um formulário só.
  const [panel, setPanel] = useState<'list' | 'main' | 'phone'>(() => (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 1279px)').matches ? 'list' : 'main'));
  const [live, setLive] = useState<PhoneState | null>(null);
  const canPrepare = can('configuration.prepare') || can('configuration.publish');
  const canPublish = can('configuration.publish');

  const query = useQuery({
    queryKey: ['internal-forms', user?.id, profile?.role],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_internal_forms');
      if (error) throw error;
      return parseForms(data);
    },
  });

  const mutation = useAdministrativeMutation<{
    formId: string | null;
    action: string;
    payload: Json;
    reason: string;
  }, unknown>({
    mutationFn: async (input, operationId) => {
      const { data, error } = await supabase.rpc('mutate_internal_form', {
        p_form_id: input.formId || '',
        p_action: input.action,
        p_payload: input.payload,
        p_reason: input.reason,
        p_operation_id: operationId,
      });
      if (error) throw error;
      return data;
    },
    invalidate: [['internal-forms'], ['audit-timeline']],
  });

  const forms = useMemo(() => query.data ?? [], [query.data]);
  const filteredForms = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase('pt-BR');
    return forms.filter((form) => {
      const matchesSearch = !normalized
        || `${form.title} ${form.description || ''} ${form.systemCode || ''} ${form.municipality || 'global'} v${form.version}`
          .toLocaleLowerCase('pt-BR')
          .includes(normalized);
      const matchesScope = scope === 'all'
        || (scope === 'global' ? !form.municipality : Boolean(form.municipality));
      return matchesSearch && matchesScope;
    });
  }, [forms, scope, search]);
  // O construtor fica no formulário aberto mesmo quando o filtro da lista o esconde.
  const selected = forms.find((form) => form.id === selectedId) || forms[0] || null;
  const previewForm = forms.find((form) => form.id === previewId) || null;
  const showBuilder = creating || Boolean(selected);
  useToolbarCrumb(creating ? 'Novo formulário' : selected?.title);
  useHideGlobalSearch();

  async function mutate(formId: string | null, action: string, payload: Json, reason: string) {
    const result = await mutation.mutateAsync({ formId, action, payload, reason });
    if (!result.ok) throw new Error(result.error);
  }

  function open(target: string) {
    setDirty(false);
    setLive(null);
    setSwitchTo(null);
    if (target === 'new') setCreating(true);
    else { setCreating(false); setSelectedId(target); }
    setPanel('main');
  }

  function requestOpen(target: string) {
    if (dirty) setSwitchTo(target);
    else open(target);
  }

  function discardEditor() {
    setDirty(false);
    setLive(null);
    if (creating) setCreating(false);
    else setResetKey((current) => current + 1);
  }

  async function saveEditor(payload: Json, reason: string) {
    await mutate(creating ? null : selected?.id || null, creating ? 'create' : 'save_draft', payload, reason);
    setDirty(false);
    setLive(null);
    if (creating) setCreating(false);
  }

  return (
    <section className="min-w-0">
      <form
        id="forms-create-form"
        className="hidden"
        onSubmit={(event) => {
          event.preventDefault();
          if (canPrepare) requestOpen('new');
        }}
      />
      {!showBuilder && <h1 className="sr-only">Formulários</h1>}
      {/* Em telas estreitas, na aba Lista, o construtor (e o título dele) fica oculto: a página ainda precisa de um h1. */}
      {showBuilder && panel === 'list' && <h1 className="sr-only xl:hidden">Formulários</h1>}

      {canPrepare && query.data && !forms.length && !creating && (
        <ToolbarActions>
          <Button onClick={() => requestOpen('new')}><Plus />Novo formulário</Button>
        </ToolbarActions>
      )}

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={Boolean(query.data && !forms.length && !creating)}
        emptyTitle="Sem formulários"
        emptyDescription="Crie o primeiro formulário como rascunho."
      >
        {query.data && (forms.length > 0 || creating) && (
          <div className="flex min-h-[560px] flex-col xl:h-[calc(100dvh-52px)] xl:min-h-0 xl:flex-row">
            <Segmented
              className="m-3 xl:hidden"
              label="Painel do formulário"
              value={panel}
              onChange={setPanel}
              options={[
                { value: 'list', label: 'Lista' },
                { value: 'main', label: 'Construtor' },
                { value: 'phone', label: 'Prévia' },
              ]}
            />

            <aside
              aria-label="Catálogo de formulários"
              className={cn('flex min-h-0 w-full shrink-0 flex-col border-hairline bg-card xl:w-72 xl:border-r', panel !== 'list' && 'max-xl:hidden')}
            >
              <div className="space-y-3 px-3 pb-3 pt-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[17px] font-semibold leading-6">Formulários</h2>
                  {canPrepare && (
                    <Button type="button" size="icon" variant="secondary" aria-label="Novo formulário" onClick={() => requestOpen('new')}>
                      <Plus />
                    </Button>
                  )}
                </div>
                <p className="text-[13px] text-muted-foreground" aria-live="polite">
                  {filteredForms.length === forms.length
                    ? `${forms.length} ${forms.length === 1 ? 'formulário' : 'formulários'}`
                    : `${filteredForms.length} de ${forms.length} formulários`}
                </p>
                <Label className="sr-only" htmlFor="forms-search">Buscar formulários</Label>
                <Input
                  id="forms-search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por título, município ou versão…"
                />
                <Segmented
                  className="[&>button]:px-1"
                  label="Escopo do formulário"
                  value={scope}
                  onChange={setScope}
                  options={[
                    { value: 'all', label: 'Todos' },
                    { value: 'global', label: 'Global' },
                    { value: 'municipal', label: 'Municipal' },
                  ]}
                />
              </div>
              <ul className="relative min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-4">
                {filteredForms.map((form) => {
                  const questionCount = previewQuestions(form.phases, form.questions).length;
                  const current = !creating && selected?.id === form.id;
                  return (
                    <li key={form.id}>
                      <button
                        type="button"
                        aria-current={current ? 'true' : undefined}
                        className={cn('block w-full rounded-xl px-3 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring', current ? 'bg-accent' : 'hover:bg-secondary/60')}
                        onClick={() => requestOpen(form.id)}
                      >
                        <span className="block truncate text-[15px] font-semibold">{form.title}</span>
                        <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">
                          {form.municipality || 'Global'} · v{form.version} · {questionCount} {questionCount === 1 ? 'pergunta' : 'perguntas'}
                        </span>
                        <span className="mt-2 block"><OperationalStatusBadge form={form} /></span>
                      </button>
                    </li>
                  );
                })}
                {!filteredForms.length && (
                  <li className="px-4 py-10 text-center text-sm text-muted-foreground">Nenhum formulário corresponde aos filtros.</li>
                )}
              </ul>
            </aside>

            <div className={cn('relative min-h-0 min-w-0 flex-1 overflow-y-auto', panel !== 'main' && 'max-xl:hidden')}>
              {showBuilder && (
                <FormEditor
                  form={creating ? undefined : selected || undefined}
                  resetKey={resetKey}
                  canPrepare={canPrepare}
                  canPublish={canPublish}
                  onPreview={setLive}
                  onDirtyChange={setDirty}
                  onClose={discardEditor}
                  onSave={saveEditor}
                  onStatusChange={(operationalStatus) => { if (selected) setPending({ form: selected, action: 'set_status', operationalStatus }); }}
                  onRollback={(version) => { if (selected) setPending({ form: selected, action: 'rollback', version }); }}
                />
              )}
            </div>

            <div className={cn('relative min-h-0 w-full shrink-0 overflow-y-auto border-hairline px-5 pb-8 pt-5 xl:w-[320px] xl:border-l', panel !== 'phone' && 'max-xl:hidden')}>
              <PhonePreview
                phases={live?.phases ?? (selected && !creating ? phonePhasesFor(selected) : [])}
                activeIndex={live?.activeIndex ?? 0}
              />
            </div>
          </div>
        )}
      </AsyncBoundary>

      <FormDetailsDialog
        form={previewForm}
        canPrepare={canPrepare}
        canPublish={canPublish}
        onClose={() => navigate('/app/desenvolvimento/formularios')}
        onEdit={() => { if (previewForm) { open(previewForm.id); navigate('/app/desenvolvimento/formularios'); } }}
        onStatusChange={(operationalStatus) => { if (previewForm) setPending({ form: previewForm, action: 'set_status', operationalStatus }); }}
      />

      <Dialog open={switchTo !== null} onOpenChange={(next) => { if (!next) setSwitchTo(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>Trocar de formulário?</DialogTitle>
            <DialogDescription>Você editou este formulário e ainda não salvou o rascunho. Trocar agora descarta essas alterações.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSwitchTo(null)}>Continuar editando</Button>
            <Button variant="destructive" onClick={() => { if (switchTo) open(switchTo); }}>Descartar e trocar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {pending && (
        <HighRiskDialog
          open
          title={pendingTitle(pending)}
          description={pendingDescription(pending)}
          confirmLabel={pendingConfirmLabel(pending)}
          onClose={() => setPending(null)}
          onConfirm={async (reason) => {
            await mutate(
              pending.form.id,
              pending.action,
              pending.action === 'rollback' ? { version: pending.version ?? 1 } : pending.action === 'set_status' ? { status: pending.operationalStatus ?? 'inactive' } : {},
              reason,
            );
            setPending(null);
          }}
        />
      )}
    </section>
  );
}

interface PhoneQuestion {
  text: string;
  type: string;
  options: string[];
}

interface PhonePhase {
  title: string;
  questions: PhoneQuestion[];
}

interface PhoneState {
  phases: PhonePhase[];
  activeIndex: number;
}

function phoneQuestion(value: Json): PhoneQuestion {
  const item = jsonObject(value);
  return {
    text: jsonString(item?.texto) || jsonString(item?.pergunta) || jsonString(item?.label) || 'Pergunta sem título',
    type: jsonString(item?.tipo) || 'cards',
    options: jsonArray(item?.opcoes).map(jsonObject).filter(Boolean).map((option) => jsonString(option?.texto) || jsonString(option?.label) || 'Resposta'),
  };
}

function phonePhasesFor(form: FormRow): PhonePhase[] {
  const nested = jsonArray(form.phases).map((phase, index) => {
    const row = jsonObject(phase);
    return {
      title: (typeof phase === 'string' ? phase : jsonString(row?.titulo) || jsonString(row?.nome) || jsonString(row?.label)) || `Etapa ${index + 1}`,
      questions: jsonArray(row?.perguntas).map(phoneQuestion),
    };
  }).filter((phase) => phase.questions.length || phase.title);
  if (nested.some((phase) => phase.questions.length)) return nested;
  const flat = previewQuestionRows(form.phases, form.questions).map(phoneQuestion);
  return flat.length ? [{ title: 'Perguntas', questions: flat }] : nested;
}

/** Moldura de iPhone com a etapa selecionada: toque nas respostas e "Continuar" funcionam só aqui, sem gravar nada. */
function PhonePreview({ phases, activeIndex }: { phases: PhonePhase[]; activeIndex: number }) {
  const phase = phases[Math.min(activeIndex, phases.length - 1)];
  return (
    <aside className="min-w-0" aria-label="Prévia no celular">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[15px] font-semibold text-muted-foreground">Prévia no app</p>
        <p className="text-xs text-muted-foreground">iPhone · 390 pt</p>
      </div>
      <div className="mx-auto mt-3 w-full max-w-[300px] rounded-[44px] bg-black p-2.5 shadow-card">
        <div className="relative flex min-h-[500px] flex-col overflow-hidden rounded-[34px] bg-card px-4 pb-5 pt-3">
          <div className="mx-auto h-[22px] w-[84px] rounded-full bg-black" aria-hidden="true" />
          {phase ? <PhoneScreen key={`${activeIndex}-${phase.title}`} phase={phase} /> : (
            <p className="m-auto px-4 text-center text-xs text-muted-foreground">Adicione uma etapa e perguntas para ver a prévia.</p>
          )}
        </div>
      </div>
      <p className="mx-auto mt-4 max-w-[260px] text-center text-[13px] leading-[18px] text-muted-foreground">
        Toque nas respostas para testar. Pontos não aparecem para o agente.
      </p>
    </aside>
  );
}

function PhoneScreen({ phase }: { phase: PhonePhase }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const total = phase.questions.length;
  const question = phase.questions[Math.min(index, total - 1)];
  return (
    <div className="mt-3 flex flex-1 flex-col">
      <div className="flex items-center gap-3">
        <X className="h-4 w-4 text-primary" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-center text-xs font-semibold">{phase.title}</p>
        <span className="w-4" aria-hidden="true" />
      </div>
      <div className="mt-2 h-[3px] rounded-full bg-muted" aria-hidden="true">
        <div className="h-full rounded-full bg-primary" style={{ width: `${total ? ((index + 1) / total) * 100 : 0}%` }} />
      </div>
      {question ? (
        <>
          <p className="mt-4 text-[11px] text-muted-foreground">Pergunta {index + 1} de {total}</p>
          <p className="mt-1 text-lg font-bold leading-6">{question.text}</p>
          <div className="mt-3 space-y-2">
            {question.type === 'texto' ? (
              <div className="rounded-lg bg-muted px-3 py-2.5 text-xs text-muted-foreground">Digite a resposta</div>
            ) : question.type === 'foto' ? (
              <div className="grid place-items-center rounded-lg border border-dashed border-border py-8 text-xs text-muted-foreground">Toque para fotografar</div>
            ) : question.options.map((option, optionIndex) => {
              const active = picked[index] === optionIndex;
              return (
                <button
                  key={`${option}-${optionIndex}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPicked((current) => ({ ...current, [index]: optionIndex }))}
                  className={cn('block w-full rounded-lg px-3 py-2.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', active ? 'bg-accent font-semibold text-accent-foreground' : 'bg-muted/70')}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <p className="mt-6 text-center text-xs text-muted-foreground">Esta etapa ainda não tem perguntas.</p>
      )}
      <div className="mt-auto pt-4">
        <Button type="button" className="w-full" disabled={!total} onClick={() => setIndex((current) => (current + 1 < total ? current + 1 : 0))}>
          Continuar
        </Button>
      </div>
    </div>
  );
}

type EditorProps = {
  form?: FormRow;
  resetKey: number;
  canPrepare: boolean;
  canPublish: boolean;
  onClose: () => void;
  onSave: (payload: Json, reason: string) => Promise<void>;
  onPreview?: (state: PhoneState) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onStatusChange: (status: FormOperationalStatus) => void;
  onRollback: (version: number) => void;
};

function FormEditor(props: EditorProps) {
  const { form, resetKey } = props;
  // Cada formulário (e cada versão salva) abre um construtor novo, com o estado inicial limpo.
  return <FormEditorContent key={`${form?.id || 'new'}-${form?.version ?? 0}-${form?.updatedAt ?? ''}-${resetKey}`} {...props} />;
}

function FormEditorContent({
  form,
  canPrepare,
  canPublish,
  onClose,
  onSave,
  onPreview,
  onDirtyChange,
  onStatusChange,
  onRollback,
}: EditorProps) {
  const [title, setTitle] = useState(form?.title || '');
  const [description, setDescription] = useState(form?.description || '');
  const [municipality, setMunicipality] = useState(form?.municipality || '');
  const [calculation, setCalculation] = useState(form?.calculationType || 'soma_total');
  const [phases, setPhases] = useState<EditablePhase[]>(() => editablePhases(form?.phases, form?.questions));
  const [activePhaseId, setActivePhaseId] = useState(() => phases[0]?.id || '');
  const [openQuestions, setOpenQuestions] = useState<Set<string>>(() => new Set(phases.flatMap((phase) => phase.perguntas.slice(0, 1).map((question) => question.id))));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const activePhase = phases.find((phase) => phase.id === activePhaseId) || phases[0];
  const activePhaseIndex = Math.max(0, phases.findIndex((phase) => phase.id === activePhase?.id));
  const editorSnapshot = useMemo(() => JSON.stringify({ title, description, municipality, calculation, phases, reason }), [title, description, municipality, calculation, phases, reason]);
  // O retrato inicial é capturado uma única vez, na montagem do editor — que
  // acontece a cada abertura (o pai monta com `key`). Guardar esse valor em
  // estado, e não em uma ref escrita durante o render, evita o antipadrão de
  // "component did not update as expected".
  const [initialSnapshot] = useState(() => editorSnapshot);
  const hasUnsavedChanges = initialSnapshot !== editorSnapshot;
  const rollbackVersions = form ? form.versions.filter((version) => version.version !== form.version) : [];

  useEffect(() => {
    onPreview?.({
      phases: phases.map((phase) => ({
        title: phase.titulo || 'Etapa sem nome',
        questions: phase.perguntas.map((question) => ({
          text: question.texto || 'Pergunta sem título',
          type: question.tipo === 'texto' || question.tipo === 'foto' ? question.tipo : 'cards',
          options: question.opcoes.map((option) => option.texto || 'Resposta'),
        })),
      })),
      activeIndex: Math.max(0, phases.findIndex((phase) => phase.id === activePhaseId)),
    });
  }, [phases, activePhaseId, onPreview]);

  useEffect(() => { onDirtyChange?.(hasUnsavedChanges); }, [hasUnsavedChanges, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', preventUnload);
    return () => window.removeEventListener('beforeunload', preventUnload);
  }, [hasUnsavedChanges]);

  function requestClose() {
    if (saving) return;
    if (hasUnsavedChanges) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }

  function replacePhase(phaseIndex: number, next: EditablePhase) {
    setPhases((current) => current.map((phase, index) => index === phaseIndex ? next : phase));
  }

  function replaceQuestion(phaseIndex: number, questionIndex: number, next: EditableQuestion) {
    const phase = phases[phaseIndex];
    replacePhase(phaseIndex, { ...phase, perguntas: phase.perguntas.map((question, index) => index === questionIndex ? next : question) });
  }

  function toggleQuestion(id: string) {
    setOpenQuestions((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function addPhase() {
    const phase = newPhase();
    setPhases((current) => [...current, phase]);
    setActivePhaseId(phase.id);
    setOpenQuestions((current) => new Set([...current, ...phase.perguntas.map((question) => question.id)]));
  }

  function removePhase(phaseIndex: number) {
    const remaining = phases.filter((_, index) => index !== phaseIndex);
    setPhases(remaining);
    if (phases[phaseIndex]?.id === activePhase?.id) setActivePhaseId((remaining[Math.max(0, phaseIndex - 1)] || remaining[0])?.id || '');
  }

  function addQuestion(phaseIndex: number) {
    const question = newQuestion();
    const phase = phases[phaseIndex];
    replacePhase(phaseIndex, { ...phase, perguntas: [...phase.perguntas, question] });
    setOpenQuestions((current) => new Set([...current, question.id]));
  }

  function setAllJustificationRules(value: boolean | undefined) {
    setPhases((current) => current.map((phase) => ({
      ...phase,
      perguntas: phase.perguntas.map((question) => ({
        ...question,
        opcoes: question.opcoes.map((option) => withJustificationOverride(option, value)),
      })),
    })));
  }

  async function uploadImage(file: File, target: string, onUploaded: (url: string) => void) {
    if (!file.type.startsWith('image/') || file.size > 4 * 1024 * 1024) {
      setError('Envie uma imagem de até 4 MB (PNG, JPG ou WebP).');
      return;
    }
    setError(null);
    setUploading(target);
    try {
      const extension = file.name.split('.').pop()?.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
      const path = `forms/${crypto.randomUUID()}.${extension}`;
      const { data, error: uploadError } = await supabase.storage.from('form-media').upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError || !data) throw uploadError || new Error('image_upload_failed');
      const { data: publicUrl } = supabase.storage.from('form-media').getPublicUrl(data.path);
      if (!publicUrl.publicUrl) throw new Error('image_url_unavailable');
      onUploaded(publicUrl.publicUrl);
    } catch {
      setError('Não foi possível enviar a imagem. Verifique sua permissão e tente novamente.');
    } finally {
      setUploading(null);
    }
  }

  function payload(): Json {
    if (title.trim().length < 3) throw new Error('Informe um título com pelo menos 3 caracteres.');
    const normalizedPhases = phases
      .map((phase) => ({ ...phase, titulo: phase.titulo.trim(), perguntas: phase.perguntas.filter((question) => question.texto.trim()) }))
      .filter((phase) => phase.titulo || phase.perguntas.length);
    if (!normalizedPhases.length) throw new Error('Adicione ao menos uma fase e uma pergunta antes de salvar.');
    const questionWithoutActiveAnswer = normalizedPhases
      .flatMap((phase) => phase.perguntas)
      .find((question) =>
        ['cards', 'multipla_escolha'].includes(question.tipo) &&
        !question.opcoes.some((option) => option.ativo !== false && option.texto.trim()),
      );
    if (questionWithoutActiveAnswer) {
      throw new Error(`A pergunta “${questionWithoutActiveAnswer.texto}” é obrigatória. Ative ao menos uma resposta com texto.`);
    }
    const serializedPhases = normalizedPhases.map(serializePhase);
    return {
      title: title.trim(),
      description: description.trim(),
      municipality: municipality.trim(),
      calculation_type: calculation,
      questions: serializedPhases.flatMap((phase) => phase.perguntas),
      classification: form?.classification ?? {},
      phases: serializedPhases,
    };
  }

  async function saveDraft() {
    try {
      const nextPayload = payload();
      if (reason.trim().length < 8) throw new Error('Informe uma justificativa com pelo menos 8 caracteres.');
      setError(null);
      setSaving(true);
      await onSave(nextPayload, reason.trim());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o rascunho.');
    } finally {
      setSaving(false);
    }
  }

  const subline = [
    form ? `v${form.version}` : null,
    municipality.trim() || 'Global',
    calculationLabel(calculation),
    form?.systemCode ? 'Formulário do sistema' : null,
  ].filter(Boolean).join(' · ');

  return (
    <>
      <ToolbarActions>
        {canPrepare && (
          <Button variant={hasUnsavedChanges ? 'default' : 'secondary'} disabled={saving || !hasUnsavedChanges} onClick={() => void saveDraft()}>
            {saving ? 'Salvando…' : 'Salvar rascunho'}
          </Button>
        )}
        <ActionMenu
          label="Mais ações do formulário"
          items={[
            { label: 'Configurações do formulário', icon: Settings2, onSelect: () => setSettingsOpen(true) },
            ...(canPrepare ? [{ label: 'Descartar alterações', icon: Undo2, onSelect: requestClose, disabled: saving || !hasUnsavedChanges }] : []),
          ]}
        />
      </ToolbarActions>

      <div className="min-w-0 px-4 pb-10 pt-6 sm:px-6" aria-labelledby="form-editor-title">
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 id="form-editor-title" className="truncate text-[28px] font-bold leading-[34px] tracking-[0.36px]">{form ? form.title : title.trim() || 'Novo formulário'}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{subline}</p>
          </div>
          {form && <OperationalStatusBadge form={form} />}
        </header>

        <fieldset disabled={!canPrepare} className="mt-4 min-w-0 space-y-4 border-0 p-0">
          <section className="space-y-3" aria-labelledby="form-builder-title">
            <h2 id="form-builder-title" className="sr-only">Etapas e perguntas</h2>
            <div className="rounded-xl border border-info/20 bg-info-soft p-3 sm:flex sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold">Justificativa quando a resposta indicar risco</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">As perguntas de avaliação continuam obrigatórias. A justificativa pode seguir a pontuação ou ser ajustada em cada pergunta e resposta.</p>
              </div>
              <div className="mt-3 flex shrink-0 flex-wrap gap-2 sm:mt-0">
                <Button type="button" variant="outline" size="sm" onClick={() => setAllJustificationRules(false)}>Não pedir em nenhuma</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setAllJustificationRules(undefined)}>Restaurar por pontuação</Button>
              </div>
            </div>
            {phases.length > 0 && activePhase ? (
              <div>
                <div className="flex items-center gap-2">
                  <Segmented
                    className="min-w-0"
                    label="Etapas do formulário"
                    value={activePhase.id}
                    onChange={setActivePhaseId}
                    options={phases.map((phase, index) => ({ value: phase.id, label: `${index + 1} · ${phase.titulo || 'Sem nome'}` }))}
                  />
                  {canPrepare && (
                    <ActionMenu
                      label={`Menu da etapa ${activePhaseIndex + 1}`}
                      items={[
                        { label: 'Renomear etapa', icon: Pencil, onSelect: () => setRenamingId(activePhase.id) },
                        { type: 'separator' },
                        { label: 'Excluir etapa', icon: Trash2, destructive: true, onSelect: () => removePhase(activePhaseIndex) },
                      ]}
                    />
                  )}
                  <Button type="button" variant="ghost" size="sm" className="ml-auto shrink-0 text-accent-foreground" onClick={addPhase}><Plus />Adicionar etapa</Button>
                </div>
                {phases.map((phase, phaseIndex) => phase.id !== activePhase.id ? null : (
                  <div key={phase.id} className="mt-3 space-y-3">
                    {renamingId === phase.id && (
                      <div className="flex items-end gap-2 rounded-xl bg-card p-3 shadow-card">
                        <div className="min-w-0 flex-1">
                          <Label htmlFor={`phase-${phase.id}`}>Nome da etapa</Label>
                          <Input id={`phase-${phase.id}`} className="mt-2" autoFocus value={phase.titulo} onChange={(event) => replacePhase(phaseIndex, { ...phase, titulo: event.target.value })} placeholder="Ex.: Identificação do imóvel" />
                        </div>
                        <Button type="button" variant="secondary" onClick={() => setRenamingId(null)}>Concluir</Button>
                      </div>
                    )}
                    {phase.perguntas.map((question, questionIndex) => (
                      <QuestionEditor
                        key={question.id}
                        question={question}
                        formCode={form?.systemCode || undefined}
                        position={questionIndex + 1}
                        open={openQuestions.has(question.id)}
                        uploading={uploading}
                        onToggle={() => toggleQuestion(question.id)}
                        onChange={(next) => replaceQuestion(phaseIndex, questionIndex, next)}
                        onRemove={() => replacePhase(phaseIndex, { ...phase, perguntas: phase.perguntas.filter((_, index) => index !== questionIndex) })}
                        onUpload={(file, target, onUploaded) => void uploadImage(file, target, onUploaded)}
                      />
                    ))}
                    <Button type="button" variant="secondary" size="sm" onClick={() => addQuestion(phaseIndex)}><Plus />Adicionar pergunta</Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                Adicione uma etapa para começar a montar o formulário.
                <Button type="button" variant="outline" size="sm" onClick={addPhase}><Plus />Adicionar etapa</Button>
              </div>
            )}
            <p className="text-xs text-muted-foreground">O que for salvo aqui aparece no app após a ativação e a sincronização.</p>
          </section>

          <div className="rounded-xl border border-info/20 bg-info-soft p-4">
            <p className="text-sm font-semibold">Classificação de risco automática</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">Defina a pontuação diretamente nas respostas. O sistema preserva as regras existentes e calcula o resultado sem exigir edição em JSON.</p>
          </div>
          <div className="rounded-xl bg-card p-4 shadow-card">
            <Label htmlFor="form-reason">Justificativa auditada</Label>
            <Textarea
              id="form-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              className="mt-2"
              placeholder="Explique a criação ou alteração deste rascunho"
            />
          </div>
        </fieldset>

        {error && <p className="mt-4 rounded-lg bg-destructive-soft p-3 text-sm text-foreground" role="alert">{error}</p>}
      </div>

      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[440px]">
          <SheetHeader>
            <SheetTitle>Configurações do formulário</SheetTitle>
            <SheetDescription>Título, escopo, cálculo, situação no aplicativo e histórico de versões.</SheetDescription>
          </SheetHeader>
          <fieldset disabled={!canPrepare} className="mt-4 space-y-4 border-0 p-0">
            <EditorField id="form-title" label="Título" value={title} onChange={setTitle} />
            <EditorField
              id="form-municipality"
              label="Município (vazio = global)"
              value={municipality}
              onChange={setMunicipality}
              disabled={Boolean(form)}
            />
            <div>
              <Label>Tipo de cálculo</Label>
              <Select value={calculation} onValueChange={setCalculation}>
                <SelectTrigger aria-label="Tipo de cálculo" className="mt-2 h-11 rounded-xl bg-card"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="soma_total">Soma total</SelectItem><SelectItem value="ponderada_max_elemento">Ponderada por fase</SelectItem></SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="form-description">Descrição</Label>
              <Textarea id="form-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="mt-2" />
            </div>
            {form && <p className="text-xs text-muted-foreground">O escopo municipal é imutável depois da criação. Para outro escopo, crie um novo formulário.</p>}
          </fieldset>
          {form && canPublish && (
            <div className="mt-4">
              <Label>Situação no aplicativo</Label>
              <div className="mt-2"><FormOperationalStatusSelect form={form} disabled={hasUnsavedChanges} onChange={onStatusChange} /></div>
              {hasUnsavedChanges && <p className="mt-2 text-xs text-muted-foreground">Salve ou descarte as alterações antes de mudar a situação no aplicativo.</p>}
            </div>
          )}
          {canPublish && rollbackVersions.length > 0 && (
            <details className="mt-4 rounded-xl border border-border/85 bg-muted/65 px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold">Histórico da versão</summary>
              <div className="mt-2 space-y-1">
                {rollbackVersions.slice(0, 5).map((version) => (
                  <button
                    key={version.version}
                    type="button"
                    className="flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-xs hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => { setSettingsOpen(false); onRollback(version.version); }}
                  >
                    <span className="inline-flex items-center gap-2"><RotateCcw className="h-3.5 w-3.5" />Restaurar v{version.version}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-primary" />
                  </button>
                ))}
              </div>
            </details>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <DialogContent className="max-w-md">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>Descartar alterações não salvas?</DialogTitle>
            <DialogDescription>Você editou este formulário, mas ainda não salvou o rascunho. Atualizar, fechar ou trocar de rota agora perderá essas alterações.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDiscard(false)}>Continuar editando</Button>
            <Button variant="destructive" onClick={() => { setConfirmDiscard(false); onClose(); }}>Descartar alterações</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EditorField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="mt-2" />
    </div>
  );
}

type EditableOption = {
  id: string;
  texto: string;
  descricao?: string;
  imagemLocal?: string | null;
  pesoRisco: number;
  ativo?: boolean;
  extra?: JsonObject;
};

type EditableQuestion = {
  id: string;
  texto: string;
  descricao?: string;
  tipo: 'cards' | 'multipla_escolha' | 'texto' | 'foto';
  imagemLocal?: string | null;
  obrigatoria: boolean;
  layout?: string;
  opcoes: EditableOption[];
  extra?: JsonObject;
};

type EditablePhase = { id: string; titulo: string; perguntas: EditableQuestion[]; extra?: JsonObject };

function editorId(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function newOption(): EditableOption {
  return { id: editorId('opcao'), texto: '', pesoRisco: 0, imagemLocal: null };
}

function newQuestion(): EditableQuestion {
  return { id: editorId('pergunta'), texto: '', tipo: 'cards', obrigatoria: true, opcoes: [newOption(), newOption()] };
}

function newPhase(): EditablePhase {
  return { id: editorId('fase'), titulo: '', perguntas: [newQuestion()] };
}

function withJustificationOverride(option: EditableOption, value: boolean | undefined): EditableOption {
  const extra = preservedFields(option.extra, ['requerJustificativaTecnica']);
  return {
    ...option,
    extra: value === undefined
      ? extra
      : { ...extra, requerJustificativaTecnica: value },
  };
}

function questionJustificationMode(options: EditableOption[]): 'automatic' | 'disabled' | 'per_option' {
  if (!options.length || options.every((option) => option.extra?.requerJustificativaTecnica === undefined)) return 'automatic';
  if (options.every((option) => option.extra?.requerJustificativaTecnica === false)) return 'disabled';
  return 'per_option';
}

function editablePhases(rawPhases: Json | undefined, rawQuestions: Json | undefined): EditablePhase[] {
  const phases = jsonArray(rawPhases).map(jsonObject).filter(Boolean).map((phase, index) => ({
    id: jsonString(phase?.id) || editorId(`fase-${index + 1}`),
    titulo: jsonString(phase?.titulo) || jsonString(phase?.nome) || `Etapa ${index + 1}`,
    perguntas: editableQuestions(phase?.perguntas),
    extra: preservedFields(phase, ['id', 'titulo', 'nome', 'perguntas']),
  }));
  if (phases.length) return phases;
  const questions = editableQuestions(rawQuestions);
  return questions.length ? [{ id: editorId('fase'), titulo: 'Etapa principal', perguntas: questions }] : [newPhase()];
}

function editableQuestions(raw: Json | undefined): EditableQuestion[] {
  return jsonArray(raw).map(jsonObject).filter(Boolean).map((question) => ({
    id: jsonString(question?.id) || editorId('pergunta'),
    texto: jsonString(question?.texto) || jsonString(question?.pergunta) || jsonString(question?.label) || '',
    descricao: jsonString(question?.descricao) || undefined,
    tipo: question?.tipo === 'texto' || question?.tipo === 'foto' || question?.tipo === 'multipla_escolha' ? question.tipo : 'cards',
    imagemLocal: jsonString(question?.imagemLocal) || jsonString(question?.imagemExemplo) || null,
    obrigatoria: question?.obrigatoria !== false,
    layout: jsonString(question?.layout) || undefined,
    opcoes: jsonArray(question?.opcoes).map(jsonObject).filter(Boolean).map((option) => ({
      id: jsonString(option?.id) || editorId('opcao'),
      texto: jsonString(option?.texto) || jsonString(option?.label) || '',
      descricao: jsonString(option?.descricao) || undefined,
      imagemLocal: jsonString(option?.imagemLocal) || jsonString(option?.imagemKey) || null,
      pesoRisco: jsonNumber(option?.pesoRisco) || 0,
      ativo: jsonBoolean(option?.ativo) !== false,
      extra: preservedFields(option, ['id', 'texto', 'label', 'descricao', 'imagemLocal', 'imagemKey', 'pesoRisco', 'ativo']),
    })),
    extra: preservedFields(question, ['id', 'texto', 'pergunta', 'label', 'descricao', 'tipo', 'imagemLocal', 'imagemExemplo', 'obrigatoria', 'layout', 'opcoes']),
  }));
}

function preservedFields(source: JsonObject | null | undefined, known: string[]): JsonObject | undefined {
  if (!source) return undefined;
  const result = Object.fromEntries(Object.entries(source).filter(([key]) => !known.includes(key))) as JsonObject;
  return Object.keys(result).length ? result : undefined;
}

function serializePhase(phase: EditablePhase): { id: string; titulo: string; perguntas: Array<JsonObject>; [key: string]: Json | undefined } {
  return { ...phase.extra, id: phase.id, titulo: phase.titulo, perguntas: phase.perguntas.map(serializeQuestion) };
}

function serializeQuestion(question: EditableQuestion): JsonObject {
  return {
    ...question.extra,
    id: question.id,
    texto: question.texto,
    descricao: question.descricao,
    tipo: question.tipo,
    imagemLocal: question.imagemLocal,
    obrigatoria: question.tipo === 'cards' || question.tipo === 'multipla_escolha' ? true : question.obrigatoria,
    layout: question.layout,
    opcoes: question.opcoes.map((option) => ({ ...option.extra, id: option.id, texto: option.texto, descricao: option.descricao, imagemLocal: option.imagemLocal, pesoRisco: option.pesoRisco, ...(option.ativo === false ? { ativo: false } : {}) })),
  };
}

const QUESTION_TYPE_LABELS: Record<EditableQuestion['tipo'], string> = {
  cards: 'Cards com imagem',
  multipla_escolha: 'Múltipla escolha',
  texto: 'Texto',
  foto: 'Foto de campo',
};

function PointsStepper({ id, value, onChange, className }: { id: string; value: number; onChange: (value: number) => void; className?: string }) {
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <Button type="button" variant="secondary" size="icon" className="h-8 w-8 rounded-full" aria-label="Diminuir pontos" onClick={() => onChange(value - 1)}><Minus /></Button>
      <Input id={id} type="number" className="h-8 w-14 px-1 text-center" value={String(value)} onChange={(event) => onChange(Number(event.target.value) || 0)} />
      <Button type="button" variant="secondary" size="icon" className="h-8 w-8 rounded-full" aria-label="Aumentar pontos" onClick={() => onChange(value + 1)}><Plus /></Button>
    </div>
  );
}

function QuestionEditor({
  question,
  formCode,
  position,
  open,
  uploading,
  onToggle,
  onChange,
  onRemove,
  onUpload,
}: {
  question: EditableQuestion;
  formCode?: string;
  position: number;
  open: boolean;
  uploading: string | null;
  onToggle: () => void;
  onChange: (next: EditableQuestion) => void;
  onRemove: () => void;
  onUpload: (file: File, target: string, onUploaded: (url: string) => void) => void;
}) {
  const supportsOptions = question.tipo === 'cards' || question.tipo === 'multipla_escolha';
  const svgCards = question.opcoes.filter((option) => Boolean(jsonString(option.extra?.svgKey))).length;
  const icons = question.opcoes.filter((option) => Boolean(jsonString(option.extra?.icon) || jsonString(option.extra?.icone))).length;
  const imageCount = Number(Boolean(question.imagemLocal)) + question.opcoes.filter((option) => Boolean(option.imagemLocal)).length;
  const maxPoints = supportsOptions ? Math.max(0, ...question.opcoes.map((option) => option.pesoRisco)) : 0;
  const summary = [
    QUESTION_TYPE_LABELS[question.tipo],
    supportsOptions ? `${question.opcoes.length} ${question.opcoes.length === 1 ? 'resposta' : 'respostas'}` : null,
    maxPoints > 0 ? `até ${maxPoints} pts` : null,
    supportsOptions || question.obrigatoria ? 'Obrigatória' : null,
    svgCards ? `${svgCards} SVG` : null,
    icons ? `${icons} ícone(s)` : null,
    imageCount ? `${imageCount} imagem(ns)` : null,
  ].filter(Boolean).join(' · ');
  const bodyId = `question-body-${question.id}`;
  return (
    <article className={cn('rounded-xl bg-card shadow-card', open && 'ring-2 ring-primary')} aria-label={`Pergunta ${position}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
        className="flex w-full items-center gap-3 rounded-xl p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-bold" aria-hidden="true">{position}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{question.texto || 'Pergunta sem título'}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{summary}</span>
        </span>
        <span className="hidden shrink-0 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground sm:inline">{maxPoints > 0 ? `até ${maxPoints} pts` : 'Não pontua'}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <div id={bodyId} className="space-y-4 px-4 pb-4">
          <div>
            <Label htmlFor={`question-${question.id}`}>Pergunta</Label>
            <Input id={`question-${question.id}`} className="mt-2" value={question.texto} onChange={(event) => onChange({ ...question, texto: event.target.value })} placeholder="Ex.: Qual condição foi identificada?" />
          </div>
          <div>
            <Label>Formato da pergunta</Label>
            <Segmented
              className="mt-2 [&>button]:px-1 [&>button]:text-[12px]"
              label="Formato da pergunta"
              value={question.tipo}
              onChange={(value) => onChange({ ...question, tipo: value, obrigatoria: ['cards', 'multipla_escolha'].includes(value) || question.obrigatoria, opcoes: ['cards', 'multipla_escolha'].includes(value) ? question.opcoes.length ? question.opcoes : [newOption(), newOption()] : [] })}
              options={[
                { value: 'cards', label: 'Cards com imagem' },
                { value: 'multipla_escolha', label: 'Múltipla escolha' },
                { value: 'texto', label: 'Texto' },
                { value: 'foto', label: 'Foto de campo' },
              ]}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div>
              <Label htmlFor={`question-description-${question.id}`}>Orientação para o agente</Label>
              <Input id={`question-description-${question.id}`} className="mt-2" value={question.descricao || ''} onChange={(event) => onChange({ ...question, descricao: event.target.value || undefined })} placeholder="Texto de apoio opcional" />
            </div>
            <div className="flex h-11 items-center justify-between gap-3 rounded-xl bg-muted px-4 sm:min-w-[200px]">
              <Label htmlFor={`question-required-${question.id}`}>Obrigatória</Label>
              <Switch id={`question-required-${question.id}`} checked={supportsOptions || question.obrigatoria} disabled={supportsOptions} onCheckedChange={(checked) => onChange({ ...question, obrigatoria: checked })} />
            </div>
          </div>
          {supportsOptions && (
            <div>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-[13px] font-semibold text-muted-foreground">Respostas e pontuação</p>
                  <Label htmlFor={`question-justification-${question.id}`} className="mt-2 block text-xs">Regra de justificativa nesta pergunta</Label>
                  <Select
                    value={questionJustificationMode(question.opcoes)}
                    onValueChange={(value) => {
                      if (value === 'automatic') onChange({ ...question, opcoes: question.opcoes.map((option) => withJustificationOverride(option, undefined)) });
                      if (value === 'disabled') onChange({ ...question, opcoes: question.opcoes.map((option) => withJustificationOverride(option, false)) });
                    }}
                  >
                    <SelectTrigger id={`question-justification-${question.id}`} aria-label={`Regra de justificativa em ${question.texto || `pergunta ${position}`}`} className="mt-1 h-9 w-64 bg-card text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="automatic">Automática por pontuação</SelectItem>
                      <SelectItem value="disabled">Não pedir nesta pergunta</SelectItem>
                      <SelectItem value="per_option" disabled>Configurada por resposta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="mt-2 space-y-2">
                {question.opcoes.map((option, optionIndex) => (
                  <div key={option.id} className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-4 shrink-0 text-right text-xs text-muted-foreground" aria-hidden="true">{optionIndex + 1}</span>
                      <Label className="sr-only" htmlFor={`option-${option.id}`}>Card {optionIndex + 1}</Label>
                      <Input id={`option-${option.id}`} className="min-w-0 flex-1" value={option.texto} onChange={(event) => onChange({ ...question, opcoes: question.opcoes.map((current, index) => index === optionIndex ? { ...current, texto: event.target.value } : current) })} placeholder="Texto da opção" />
                      <Label htmlFor={`option-active-${option.id}`} className="sr-only">Card ativo</Label>
                      <Switch id={`option-active-${option.id}`} checked={option.ativo !== false} onCheckedChange={(checked) => onChange({ ...question, opcoes: question.opcoes.map((current, index) => index === optionIndex ? { ...current, ativo: checked } : current) })} />
                      <Label className="sr-only" htmlFor={`option-score-${option.id}`}>Pontos</Label>
                      <PointsStepper id={`option-score-${option.id}`} value={option.pesoRisco} onChange={(value) => onChange({ ...question, opcoes: question.opcoes.map((current, index) => index === optionIndex ? { ...current, pesoRisco: value } : current) })} />
                      <span className="hidden text-xs text-muted-foreground sm:inline">pts</span>
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remover card ${optionIndex + 1}`} onClick={() => onChange({ ...question, opcoes: question.opcoes.filter((_, index) => index !== optionIndex) })}><Trash2 /></Button>
                    </div>
                    <div className="ml-6 mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                      <div>
                        <Label htmlFor={`option-description-${question.id}-${option.id}`} className="text-xs">Descrição da resposta</Label>
                        <Input id={`option-description-${question.id}-${option.id}`} className="mt-1 h-9" value={option.descricao || ''} onChange={(event) => onChange({ ...question, opcoes: question.opcoes.map((current, index) => index === optionIndex ? { ...current, descricao: event.target.value || undefined } : current) })} placeholder="Orientação mostrada no aplicativo" />
                      </div>
                      <div className="min-w-52">
                        <Label htmlFor={`option-justification-${question.id}-${option.id}`} className="text-xs">Justificativa para “{option.texto || `resposta ${optionIndex + 1}`}”</Label>
                        <Select
                          value={option.extra?.requerJustificativaTecnica === true ? 'required' : option.extra?.requerJustificativaTecnica === false ? 'disabled' : 'automatic'}
                          onValueChange={(value) => {
                            const override = value === 'required' ? true : value === 'disabled' ? false : undefined;
                            onChange({ ...question, opcoes: question.opcoes.map((current, index) => index === optionIndex ? withJustificationOverride(current, override) : current) });
                          }}
                        >
                          <SelectTrigger id={`option-justification-${question.id}-${option.id}`} aria-label={`Justificativa para ${option.texto || `resposta ${optionIndex + 1}`}`} className="mt-1 h-9 bg-card text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="automatic">Automática por pontuação</SelectItem>
                            <SelectItem value="required">Pedir justificativa</SelectItem>
                            <SelectItem value="disabled">Não pedir</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="ml-6 flex items-center gap-2">
                      <span className="text-xs text-muted-foreground" aria-hidden="true">Nível mínimo com esta resposta</span>
                      <Select
                        value={jsonString(option.extra?.nivelMinimo) || 'nenhum'}
                        onValueChange={(value) => {
                          const extra = preservedFields(option.extra, ['nivelMinimo']) ?? {};
                          const next = value === 'nenhum' ? extra : { ...extra, nivelMinimo: value };
                          onChange({ ...question, opcoes: question.opcoes.map((current, index) => index === optionIndex ? { ...current, extra: next } : current) });
                        }}
                      >
                        <SelectTrigger aria-label={`Nível mínimo do card ${optionIndex + 1}`} className="h-9 w-40 bg-card text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="nenhum">Nenhum</SelectItem>
                          <SelectItem value="r2">R2 Risco médio</SelectItem>
                          <SelectItem value="r3">R3 Risco alto</SelectItem>
                          <SelectItem value="r4">R4 Risco muito alto</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <OptionVisualPreview formCode={formCode} question={question} option={option} />
                    {jsonString(option.extra?.icon) || jsonString(option.extra?.icone) ? <p className="ml-6 flex items-center gap-1 text-[10px] font-semibold text-info-foreground"><Layers3 className="h-3 w-3" />Ícone: {jsonString(option.extra?.icon) || jsonString(option.extra?.icone)}</p> : null}
                    <div className="ml-6"><ImageControl id={`option-image-${option.id}`} label={`Imagem do card ${optionIndex + 1}`} value={option.imagemLocal || ''} uploading={uploading === `option-${option.id}`} onChange={(url) => onChange({ ...question, opcoes: question.opcoes.map((current, index) => index === optionIndex ? { ...current, imagemLocal: url || null } : current) })} onUpload={(file) => onUpload(file, `option-${option.id}`, (url) => onChange({ ...question, opcoes: question.opcoes.map((current, index) => index === optionIndex ? { ...current, imagemLocal: url } : current) }))} /></div>
                  </div>
                ))}
              </div>
              <Button type="button" variant="ghost" size="sm" className="mt-2 text-accent-foreground" onClick={() => onChange({ ...question, opcoes: [...question.opcoes, newOption()] })}><Plus />Adicionar opção</Button>
            </div>
          )}
          <ImageControl
            id={`question-image-${question.id}`}
            label="Imagem de referência"
            value={question.imagemLocal || ''}
            uploading={uploading === `question-${question.id}`}
            onChange={(url) => onChange({ ...question, imagemLocal: url || null })}
            onUpload={(file) => onUpload(file, `question-${question.id}`, (url) => onChange({ ...question, imagemLocal: url }))}
          />
          <div className="flex justify-end">
            <Button type="button" variant="ghost" size="sm" aria-label={`Remover pergunta ${position}`} onClick={onRemove}><Trash2 />Excluir pergunta</Button>
          </div>
        </div>
      )}
    </article>
  );
}

function OptionVisualPreview({ formCode, question, option }: { formCode?: string; question: EditableQuestion; option: EditableOption }) {
  const svgKey = jsonString(option.extra?.svgKey);
  const svg = desenhoDaOpcao(formCode || '', question.id, { id: option.id, svgKey }, 'miniatura');
  const imageSource = !svg && option.imagemLocal && /^(https?:|data:image\/)/i.test(option.imagemLocal)
    ? option.imagemLocal
    : '';
  if (!svg && !imageSource && !svgKey) return null;
  return (
    <figure className="ml-6 mt-2 flex w-fit max-w-full items-center gap-3 rounded-lg border border-border/80 bg-card p-2">
      {svg ? (
        <div role="img" aria-label={`Desenho de referência: ${option.texto || 'resposta sem nome'}`} className="grid h-24 w-32 shrink-0 place-items-center overflow-hidden rounded-md bg-white [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : imageSource ? (
        <img src={imageSource} alt={`Desenho de referência: ${option.texto || 'resposta sem nome'}`} className="h-24 w-32 shrink-0 rounded-md bg-white object-contain" />
      ) : (
        <div className="grid h-24 w-32 shrink-0 place-items-center rounded-md bg-muted px-2 text-center text-[11px] text-muted-foreground">Desenho não localizado no catálogo do aplicativo</div>
      )}
      <figcaption className="min-w-0">
        <span className="block text-xs font-semibold">{option.texto || 'Resposta sem nome'}</span>
        {option.descricao && <span className="mt-1 block max-w-64 text-[11px] leading-4 text-muted-foreground">{option.descricao}</span>}
        {svgKey && <span className="mt-1 block break-all text-[10px] text-muted-foreground">SVG: {svgKey}</span>}
      </figcaption>
    </figure>
  );
}

type VisualInventory = {
  svgCards: number;
  icons: number;
  questionImages: number;
  cardImages: number;
  photoCaptureQuestions: number;
  questionsWithVisuals: Array<{ text: string; svgCards: number; icons: number; images: number; capturesPhoto: boolean }>;
};

function visualInventory(form: FormRow): VisualInventory {
  const source = previewQuestionRows(form.phases, form.questions);
  const questionsWithVisuals: VisualInventory['questionsWithVisuals'] = [];
  let svgCards = 0;
  let icons = 0;
  let questionImages = 0;
  let cardImages = 0;
  let photoCaptureQuestions = 0;

  source.forEach((question, index) => {
    const options = jsonArray(question?.opcoes).map(jsonObject).filter(Boolean);
    const questionImage = hasImage(question);
    const capturesPhoto = jsonString(question?.tipo) === 'foto';
    const questionSvgCards = options.filter((option) => Boolean(jsonString(option?.svgKey))).length;
    const questionIcons = options.filter((option) => Boolean(jsonString(option?.icon) || jsonString(option?.icone))).length;
    const questionCardImages = options.filter(hasImage).length;
    svgCards += questionSvgCards;
    icons += questionIcons;
    questionImages += questionImage ? 1 : 0;
    cardImages += questionCardImages;
    photoCaptureQuestions += capturesPhoto ? 1 : 0;
    if (questionImage || capturesPhoto || questionSvgCards || questionIcons || questionCardImages) {
      questionsWithVisuals.push({
        text: jsonString(question?.texto) || jsonString(question?.pergunta) || jsonString(question?.label) || `Pergunta ${index + 1}`,
        svgCards: questionSvgCards,
        icons: questionIcons,
        images: (questionImage ? 1 : 0) + questionCardImages,
        capturesPhoto,
      });
    }
  });

  return { svgCards, icons, questionImages, cardImages, photoCaptureQuestions, questionsWithVisuals };
}

function previewQuestionRows(phases: Json, questions: Json): JsonObject[] {
  const nested = jsonArray(phases).flatMap((phase) => jsonArray(jsonObject(phase)?.perguntas));
  const source = nested.length ? nested : jsonArray(questions);
  return source.map(jsonObject).filter((row): row is JsonObject => Boolean(row));
}

function hasImage(value: JsonObject | null | undefined) {
  return Boolean(
    jsonString(value?.imagemLocal)
    || jsonString(value?.imagemExemplo)
    || jsonString(value?.imagemKey)
    || jsonString(value?.image)
    || jsonString(value?.imageUrl),
  );
}

function VisualResourceBadges({ inventory, compact = false }: { inventory: VisualInventory; compact?: boolean }) {
  const items = [
    inventory.svgCards ? { label: `${inventory.svgCards} SVG`, icon: Code2 } : null,
    inventory.icons ? { label: `${inventory.icons} ícone${inventory.icons === 1 ? '' : 's'}`, icon: Layers3 } : null,
    inventory.questionImages + inventory.cardImages ? { label: `${inventory.questionImages + inventory.cardImages} imagem${inventory.questionImages + inventory.cardImages === 1 ? '' : 'ns'}`, icon: ImageIcon } : null,
    inventory.photoCaptureQuestions ? { label: `${inventory.photoCaptureQuestions} foto${inventory.photoCaptureQuestions === 1 ? '' : 's'}`, icon: Camera } : null,
  ].filter(Boolean) as Array<{ label: string; icon: typeof Code2 }>;

  if (!items.length) return <span className="text-xs text-muted-foreground">Sem mídia</span>;
  return <div className={cn('flex flex-wrap gap-1.5', compact && 'max-w-44')}>{items.map(({ label, icon: Icon }) => <span key={label} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-1 text-[10px] font-semibold text-muted-foreground"><Icon className="h-3 w-3" aria-hidden="true" />{label}</span>)}</div>;
}

function VisualResourceSummary({ inventory }: { inventory: VisualInventory }) {
  return <div className="mt-6 rounded-xl border border-border/85 bg-muted/45 p-3">
    <p className="text-xs font-semibold text-muted-foreground">Recursos visuais no aplicativo</p>
    <div className="mt-3"><VisualResourceBadges inventory={inventory} /></div>
    {inventory.questionsWithVisuals.length ? <p className="mt-3 text-xs leading-5 text-muted-foreground">{inventory.questionsWithVisuals.length} pergunta(s) usam ícone, SVG, imagem de referência, imagem de card ou captura de foto.</p> : <p className="mt-3 text-xs leading-5 text-muted-foreground">Nenhuma imagem, ícone ou SVG configurado neste formulário.</p>}
  </div>;
}

function operationalStatus(form: FormRow): FormOperationalStatus {
  if (form.active || form.status === 'publicado') return 'active';
  if (form.status === 'manutencao') return 'maintenance';
  return 'inactive';
}

/** Rascunho ainda não foi publicado: não é o mesmo que um formulário desativado. */
function isDraftOnly(form: FormRow) {
  return !form.active && form.status === 'rascunho';
}

function OperationalStatusBadge({ form }: { form: FormRow }) {
  const status = operationalStatus(form);
  if (isDraftOnly(form)) return <Badge variant="warning">Rascunho</Badge>;
  const variants = { active: 'success', maintenance: 'warning', inactive: 'secondary' } as const;
  const labels: Record<FormOperationalStatus, string> = { active: 'Ativado', maintenance: 'Em manutenção', inactive: 'Desativado' };
  return <Badge variant={variants[status]}>{labels[status]}</Badge>;
}

function FormOperationalStatusSelect({ form, disabled, onChange }: { form: FormRow; disabled?: boolean; onChange: (status: FormOperationalStatus) => void }) {
  const current = operationalStatus(form);
  return <div className="min-w-44"><Label className="sr-only">Status operacional</Label><Select value={current} disabled={disabled} onValueChange={(value) => { const next = value as FormOperationalStatus; if (next !== current) onChange(next); }}><SelectTrigger aria-label="Status operacional" className="h-9 bg-card text-xs font-semibold"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Ativado no aplicativo</SelectItem><SelectItem value="maintenance">Em manutenção</SelectItem><SelectItem value="inactive">Desativado</SelectItem></SelectContent></Select></div>;
}

function FormDetailsDialog({
  form,
  canPrepare,
  canPublish,
  onClose,
  onEdit,
  onStatusChange,
}: {
  form: FormRow | null;
  canPrepare: boolean;
  canPublish: boolean;
  onClose: () => void;
  onEdit: () => void;
  onStatusChange: (status: FormOperationalStatus) => void;
}) {
  if (!form) return null;
  const inventory = visualInventory(form);
  const questions = previewQuestions(form.phases, form.questions);
  return <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
    <DialogContent className="max-w-4xl">
      <DialogHeader className="pr-8 text-left">
        <p className="text-xs font-semibold text-muted-foreground">Visualização do formulário</p>
        <DialogTitle>{form.title}</DialogTitle>
        <DialogDescription>Rota direta para conferência: os recursos abaixo serão exibidos no aplicativo conforme a versão sincronizada.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-2"><OperationalStatusBadge form={form} /><span className="text-xs font-semibold text-muted-foreground">v{form.version}</span>{form.systemCode && <span className="rounded bg-info-soft px-2 py-1 text-xs font-semibold text-info-foreground">Formulário do sistema</span>}</div>
      <VisualResourceSummary inventory={inventory} />
      <section aria-labelledby="visual-questions-title">
        <h3 id="visual-questions-title" className="text-sm font-bold">Perguntas com recursos visuais</h3>
        {inventory.questionsWithVisuals.length ? <ul className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">{inventory.questionsWithVisuals.map((question, index) => <li key={`${question.text}-${index}`} className="rounded-xl border border-border/85 bg-muted/35 p-3"><p className="text-sm font-semibold">{question.text}</p><div className="mt-2 flex flex-wrap gap-1.5">{question.svgCards ? <span className="rounded-full bg-card px-2 py-1 text-[10px] font-semibold">{question.svgCards} SVG em cards</span> : null}{question.icons ? <span className="rounded-full bg-card px-2 py-1 text-[10px] font-semibold">{question.icons} ícone(s)</span> : null}{question.images ? <span className="rounded-full bg-card px-2 py-1 text-[10px] font-semibold">{question.images} imagem(ns)</span> : null}{question.capturesPhoto ? <span className="rounded-full bg-card px-2 py-1 text-[10px] font-semibold">captura de foto</span> : null}</div></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Nenhuma pergunta possui mídia configurada.</p>}
      </section>
      <section className="rounded-xl border border-border/85 p-4" aria-labelledby="questions-title"><h3 id="questions-title" className="text-sm font-bold">Estrutura da vistoria</h3><ol className="mt-3 grid gap-2 sm:grid-cols-2">{questions.slice(0, 20).map((question, index) => <li key={`${question}-${index}`} className="flex gap-2 text-xs leading-5"><span className="font-bold text-primary">{String(index + 1).padStart(2, '0')}</span><span>{question}</span></li>)}</ol></section>
      <DialogFooter>{canPrepare && <Button variant="outline" onClick={onEdit}><Braces />Editar</Button>}{canPublish && <FormOperationalStatusSelect form={form} onChange={onStatusChange} />}<Button onClick={onClose}>Fechar</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function pendingTitle(pending: PendingAction) {
  if (pending.action === 'rollback') return 'Restaurar versão do formulário';
  if (pending.action === 'publish') return 'Publicar formulário';
  if (pending.action === 'deactivate' || pending.operationalStatus === 'inactive') return 'Desativar formulário';
  if (pending.operationalStatus === 'maintenance') return 'Colocar formulário em manutenção';
  return 'Ativar formulário no aplicativo';
}

function pendingDescription(pending: PendingAction) {
  if (pending.action === 'rollback') return 'A versão será preservada no histórico e a operação ficará registrada na auditoria.';
  if (pending.operationalStatus === 'active' || pending.action === 'publish') return 'O formulário ficará disponível no aplicativo após a próxima sincronização. A alteração será registrada na auditoria.';
  if (pending.operationalStatus === 'maintenance') return 'O formulário deixará de aparecer no aplicativo enquanto estiver em manutenção. Vistorias já realizadas e versões anteriores serão preservadas.';
  return 'O formulário deixará de aparecer no aplicativo após a próxima sincronização. O histórico das vistorias permanece preservado.';
}

function pendingConfirmLabel(pending: PendingAction) {
  if (pending.action === 'rollback') return 'Restaurar e publicar';
  if (pending.action === 'publish' || pending.operationalStatus === 'active') return 'Ativar no aplicativo';
  if (pending.operationalStatus === 'maintenance') return 'Iniciar manutenção';
  return 'Desativar no aplicativo';
}

function ImageControl({ id, label, value, uploading, onChange, onUpload }: { id: string; label: string; value: string; uploading: boolean; onChange: (value: string) => void; onUpload: (file: File) => void }) {
  const [manual, setManual] = useState(false);
  return (
    <div className="mt-3">
      <p className="text-[13px] font-semibold text-muted-foreground">{label}</p>
      <div className="mt-2 flex items-start gap-4">
        <div className="grid h-[86px] w-[152px] shrink-0 place-items-center overflow-hidden rounded-lg border border-dashed border-border bg-card text-xs text-muted-foreground">
          {value ? <img src={value} alt={`Prévia: ${label}`} className="h-full w-full object-cover" /> : 'Sem imagem'}
        </div>
        <div className="min-w-0 space-y-2">
          <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-foreground hover:bg-accent/80">
            <ImagePlus className="h-4 w-4" aria-hidden="true" />{uploading ? 'Enviando…' : value ? 'Trocar imagem' : 'Enviar imagem'}
            <input className="sr-only" type="file" aria-label={`Enviar arquivo: ${label}`} accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) onUpload(file); event.currentTarget.value = ''; }} />
          </label>
          <p className="text-xs text-muted-foreground">PNG, JPG ou WebP, até 4 MB. Aparece acima das respostas no app.</p>
          <Button type="button" variant="ghost" size="sm" className="h-auto px-0 py-0 text-accent-foreground" onClick={() => setManual((current) => !current)}>{manual ? 'Ocultar endereço' : 'Usar endereço'}</Button>
        </div>
      </div>
      {manual && (
        <div className="mt-2">
          <Label htmlFor={id}>{label} (endereço)</Label>
          <Input id={id} className="mt-2" value={value} onChange={(event) => onChange(event.target.value)} placeholder="URL da imagem" />
        </div>
      )}
    </div>
  );
}

function previewQuestions(phases: Json, questions: Json) {
  const nested = jsonArray(phases).flatMap((phase) => {
    const row = jsonObject(phase);
    return jsonArray(row?.perguntas);
  });
  const source = nested.length ? nested : jsonArray(questions);
  return source.map((question) => {
    const row = jsonObject(question);
    return jsonString(row?.texto) || jsonString(row?.pergunta) || jsonString(row?.label) || 'Pergunta sem título';
  });
}

function calculationLabel(value: string) {
  if (value === 'ponderada_max_elemento') return 'Pontuação ponderada por fase';
  if (value === 'soma_total') return 'Soma total';
  return value.replace(/_/g, ' ');
}
