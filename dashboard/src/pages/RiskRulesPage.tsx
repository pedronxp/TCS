import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Braces,
  FlaskConical,
  Minus,
  Plus,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { RiskBadge, StatusBadge } from '@/components/domain/Badges';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { Card } from '@/components/ui/Card';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { jsonArray, jsonNumber, jsonObject, jsonString } from '@/lib/json';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/domain/PageHeader';
import { Segmented } from '@/components/ui/Segmented';
import { ToolbarActions, useHideGlobalSearch } from '@/components/layout/Toolbar';
import { RISK_NAME } from '@/lib/riskLevels';
import type { Json } from '@/types/supabase';

const defaultConfig: Json = [
  { nivel: 'r1', label: 'Risco baixo', descricao: 'Monitoramento preventivo', minPontos: 0, maxPontos: 24 },
  { nivel: 'r2', label: 'Risco médio', descricao: 'Vistoria técnica necessária', minPontos: 25, maxPontos: 49 },
  { nivel: 'r3', label: 'Risco alto', descricao: 'Laudo técnico obrigatório', minPontos: 50, maxPontos: 74 },
  { nivel: 'r4', label: 'Risco muito alto', descricao: 'Avaliar interdição imediata', minPontos: 75, maxPontos: 9999 },
];

interface RiskVersion {
  version: number;
  status: string;
  configuration: Json;
  reason: string;
  createdAt: string;
}

interface RiskConfig {
  municipality: string;
  published: Json;
  updatedAt: string | null;
  versions: RiskVersion[];
}

interface RiskTier {
  level: 'R1' | 'R2' | 'R3' | 'R4';
  label: string;
  description: string;
  min: number;
  max: number;
}

function parse(value: Json | null): RiskConfig[] {
  return jsonArray(value).map(jsonObject).filter(Boolean).map((row) => ({
    municipality: jsonString(row?.municipality) || '',
    published: row?.published ?? [],
    updatedAt: jsonString(row?.updated_at),
    versions: jsonArray(row?.versions).map(jsonObject).filter(Boolean).map((version) => ({
      version: jsonNumber(version?.version) || 0,
      status: jsonString(version?.status) || 'draft',
      configuration: version?.configuration ?? [],
      reason: jsonString(version?.reason) || '',
      createdAt: jsonString(version?.created_at) || new Date(0).toISOString(),
    })),
  }));
}

export function RiskRulesPage() {
  const { can, user, profile } = useAuth();
  const [municipality, setMunicipality] = useState('');
  const [config, setConfig] = useState(JSON.stringify(defaultConfig, null, 2));
  const [action, setAction] = useState<'save_draft' | 'publish' | 'rollback'>('save_draft');
  const [targetVersion, setTargetVersion] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [score, setScore] = useState('35');
  const [simulation, setSimulation] = useState<Json | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [draftReason, setDraftReason] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);

  const query = useQuery({
    queryKey: ['risk-configs', user?.id, profile?.role],
    queryFn: async () => {
      const { data, error: queryError } = await supabase.rpc('list_internal_risk_configs');
      if (queryError) throw queryError;
      return parse(data);
    },
  });

  useEffect(() => {
    if (initialized || !query.data?.length) return;
    const first = query.data[0];
    setMunicipality(first.municipality);
    setConfig(JSON.stringify(currentConfiguration(first), null, 2));
    setInitialized(true);
  }, [initialized, query.data]);

  const selected = useMemo(
    () => query.data?.find((item) => item.municipality === municipality) || null,
    [municipality, query.data],
  );
  const tiers = useMemo(() => {
    try {
      return parseTiers(JSON.parse(config) as Json);
    } catch {
      return [];
    }
  }, [config]);
  const simulationRow = jsonObject(simulation);
  const simulatedLevel = normalizeLevel(jsonString(simulationRow?.nivel));
  const simulationReady = Boolean(simulation && simulatedLevel);

  const mutation = useAdministrativeMutation<{
    municipality: string;
    action: string;
    configuration: Json;
    targetVersion: number | null;
    reason: string;
  }, unknown>({
    mutationFn: async (input, operationId) => {
      const { data, error: mutationError } = await supabase.rpc('mutate_internal_risk_config', {
        p_municipality: input.municipality,
        p_action: input.action,
        p_configuration: input.configuration,
        p_target_version: input.targetVersion ?? 0,
        p_reason: input.reason,
        p_operation_id: operationId,
      });
      if (mutationError) throw mutationError;
      return data;
    },
    invalidate: [['risk-configs'], ['audit-timeline']],
  });

  function readConfig() {
    const parsed = JSON.parse(config) as Json;
    if (!Array.isArray(parsed) || parsed.length < 2) {
      throw new Error('A configuração deve ser um array com pelo menos dois níveis.');
    }
    if (parseTiers(parsed).length !== parsed.length) {
      throw new Error('Todos os níveis precisam informar faixa, rótulo e identificador R1–R4.');
    }
    return parsed;
  }

  async function simulate() {
    setError(null);
    try {
      const numericScore = Number(score);
      if (!Number.isFinite(numericScore)) throw new Error('Informe uma pontuação válida.');
      const { data, error: rpcError } = await supabase.rpc('simulate_internal_risk_config', {
        p_configuration: readConfig(),
        p_score: numericScore,
      });
      if (rpcError) throw rpcError;
      setSimulation(data);
    } catch (cause) {
      setSimulation(null);
      setError(cause instanceof Error ? cause.message : 'A simulação falhou.');
    }
  }

  function selectMunicipality(item: RiskConfig) {
    setMunicipality(item.municipality);
    setConfig(JSON.stringify(currentConfiguration(item), null, 2));
    setSimulation(null);
    setTargetVersion(null);
    setError(null);
    setDraftReason('');
  }

  function createConfiguration() {
    setMunicipality('');
    setConfig(JSON.stringify(defaultConfig, null, 2));
    setSimulation(null);
    setTargetVersion(null);
    setError(null);
    setDraftReason('');
  }

  async function saveDraft() {
    try {
      if (!simulationReady) throw new Error('Execute uma simulação válida antes de salvar.');
      if (municipality.trim().length < 2) throw new Error('Informe o município desta configuração.');
      if (draftReason.trim().length < 8) throw new Error('Informe uma justificativa com pelo menos 8 caracteres.');
      setError(null);
      setSavingDraft(true);
      const result = await mutation.mutateAsync({
        municipality: municipality.trim(),
        action: 'save_draft',
        configuration: readConfig(),
        targetVersion: null,
        reason: draftReason.trim(),
      });
      if (!result.ok) throw new Error(result.error);
      setDraftReason('');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o rascunho.');
      return false;
    } finally {
      setSavingDraft(false);
    }
  }

  function moveStart(index: number, delta: number) {
    if (index <= 0 || index >= tiers.length) return;
    const next = tiers[index].min + delta;
    if (next < tiers[index - 1].min + 1 || next > tiers[index].max) return;
    try {
      const raw = JSON.parse(config) as Json;
      if (!Array.isArray(raw)) return;
      const updated = raw.map((item) => {
        const row = jsonObject(item);
        if (!row) return item;
        const level = normalizeLevel(jsonString(row.nivel));
        if (level === tiers[index].level) return { ...row, minPontos: next };
        if (level === tiers[index - 1].level) return { ...row, maxPontos: next - 1 };
        return item;
      });
      setConfig(JSON.stringify(updated, null, 2));
      setSimulation(null);
      setTargetVersion(null);
    } catch {
      setError('Corrija o JSON avançado antes de ajustar as faixas.');
    }
  }

  const canPrepare = can('configuration.prepare');
  const canPublish = can('configuration.publish');
  const canAct = simulationReady && municipality.trim().length > 0;
  // Prancha: a barra só leva as ações de publicação.
  useHideGlobalSearch(canPrepare || canPublish);
  const publishedVersion = selected?.versions.find((version) => version.status === 'published');

  return (
    <section className="page-stack">
      {(canPrepare || canPublish) && (
        <ToolbarActions>
          {canPrepare && (
            <Button variant="secondary" disabled={!canAct || savingDraft} onClick={() => setDraftOpen(true)}>
              {savingDraft ? 'Salvando…' : 'Salvar rascunho'}
            </Button>
          )}
          {canPublish && (
            <Button
              disabled={!canAct}
              onClick={() => {
                setAction('publish');
                setTargetVersion(null);
                setConfirming(true);
              }}
            >
              Publicar regras
            </Button>
          )}
        </ToolbarActions>
      )}
      <PageHeader
        title="Regras de risco"
        description={publishedVersion
          ? `Versão ${publishedVersion.version} · publicada em ${new Date(publishedVersion.createdAt).toLocaleDateString('pt-BR')}`
          : 'Configure faixas por município, simule o resultado e publique com segurança.'}
        segments={query.data && query.data.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Escopo municipal"
              value={selected ? municipality : ''}
              onChange={(value) => { const item = query.data?.find((row) => row.municipality === value); if (item) selectMunicipality(item); }}
              options={query.data.map((item) => ({ value: item.municipality, label: item.municipality }))}
            />
            {(canPrepare || canPublish) && (
              <Button variant="secondary" size="icon" onClick={createConfiguration} aria-label="Adicionar município" title="Adicionar município">
                <Plus aria-hidden="true" />
              </Button>
            )}
          </div>
        ) : undefined}
      />

      <AsyncBoundary
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={false}
      >
        {query.data && (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-5">
              {(!selected || !query.data.length) && <MunicipalityPanel
                items={query.data}
                selected={municipality}
                canCreate={canPrepare || canPublish}
                onSelect={selectMunicipality}
                onCreate={createConfiguration}
                onNameChange={(value) => {
                  setMunicipality(value);
                  setSimulation(null);
                }}
              />}
              <TierPanel
                municipality={municipality}
                selected={selected}
                tiers={tiers}
                config={config}
                advancedOpen={advancedOpen}
                onAdvancedOpenChange={setAdvancedOpen}
                onMove={moveStart}
                onConfigChange={(value) => {
                  setConfig(value);
                  setSimulation(null);
                  setTargetVersion(null);
                }}
              />
            </div>
            <div className="min-w-0 space-y-5">
              <TestPanel
                score={score}
                onScoreChange={(value) => {
                  setScore(value);
                  setSimulation(null);
                }}
                onSimulate={() => void simulate()}
                onClear={() => {
                  setScore('');
                  setSimulation(null);
                }}
                simulation={simulation}
                level={simulatedLevel}
                tiers={tiers}
              />
              <HistoryPanel
                selected={selected}
                targetVersion={targetVersion}
                canPublish={canPublish}
                simulationReady={simulationReady}
                onSelectVersion={(version) => {
                  setConfig(JSON.stringify(version.configuration, null, 2));
                  setAction('rollback');
                  setTargetVersion(version.version);
                  setSimulation(null);
                  setError(null);
                }}
                onRollback={() => {
                  setAction('rollback');
                  setConfirming(true);
                }}
              />
            </div>
          </div>
        )}
      </AsyncBoundary>

      {error && <p className="rounded-lg bg-destructive-soft p-4 text-sm text-foreground" role="alert">{error}</p>}

      <Dialog open={draftOpen} onOpenChange={setDraftOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Salvar rascunho</DialogTitle>
            <DialogDescription>
              Escopo: {municipality || 'novo município'}. O rascunho não altera as vistorias; ele só entra em vigor ao publicar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="risk-draft-reason">Justificativa do rascunho</Label>
            <Textarea
              id="risk-draft-reason"
              value={draftReason}
              onChange={(event) => setDraftReason(event.target.value)}
              rows={3}
              placeholder="Explique a alteração destas faixas"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraftOpen(false)}>Cancelar</Button>
            <Button
              disabled={savingDraft || draftReason.trim().length < 8}
              onClick={() => void saveDraft().then((saved) => { if (saved) setDraftOpen(false); })}
            >
              {savingDraft ? 'Salvando…' : 'Salvar rascunho'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <HighRiskDialog
        open={confirming}
        title={action === 'publish' ? 'Publicar regras de risco' : 'Restaurar regras de risco'}
        description="A configuração simulada será versionada e registrada na auditoria. Vistorias já enviadas mantêm a classificação original."
        confirmLabel={action === 'rollback' ? `Restaurar v${targetVersion}` : 'Publicar configuração'}
        onClose={() => setConfirming(false)}
        onConfirm={async (reason) => {
          const result = await mutation.mutateAsync({
            municipality: municipality.trim(),
            action,
            configuration: readConfig(),
            targetVersion,
            reason,
          });
          if (!result.ok) throw new Error(result.error);
          setConfirming(false);
          setTargetVersion(null);
        }}
      />
    </section>
  );
}

function TestPanel({
  score,
  onScoreChange,
  onSimulate,
  onClear,
  simulation,
  level,
  tiers,
}: {
  score: string;
  onScoreChange: (value: string) => void;
  onSimulate: () => void;
  onClear: () => void;
  simulation: Json | null;
  level: RiskTier['level'] | null;
  tiers: RiskTier[];
}) {
  const row = jsonObject(simulation);
  return (
    <Card className="p-5" aria-labelledby="simulation-title">
      <h2 id="simulation-title" className="text-[17px] font-semibold leading-[22px]">Testar com respostas</h2>
      <p className="mt-0.5 text-[13px] text-muted-foreground">Simule antes de publicar. Usa as faixas deste rascunho.</p>
      <div className="mt-4 flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Label htmlFor="risk-score" className="text-xs font-semibold text-muted-foreground">Pontuação</Label>
          <Input id="risk-score" type="number" value={score} onChange={(event) => onScoreChange(event.target.value)} className="mt-1" />
        </div>
        <Button variant="secondary" onClick={onSimulate}><FlaskConical />Simular</Button>
        <Button variant="ghost" onClick={onClear}>Limpar</Button>
      </div>
      <div className="mt-4 rounded-[12px] bg-fill/[0.08] p-4" aria-live="polite">
        <p className="text-xs font-semibold text-muted-foreground">Resultado simulado</p>
        {simulation && level ? (
          <div className="mt-1.5 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-baseline gap-1.5"><span className="font-rounded text-[34px] font-bold leading-10 tabular-nums">{score}</span><span className="text-[15px] text-muted-foreground">pontos</span></p>
              <RiskBadge risk={level} />
            </div>
            <BandBar tiers={tiers} marker={Number(score)} compact />
            <p className="text-sm font-semibold">{jsonString(row?.descricao) || 'Intervalo validado com sucesso.'}</p>
          </div>
        ) : simulation ? (
          <div className="mt-2 flex items-start gap-2 text-xs text-foreground">
            <ShieldAlert className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <p className="font-semibold">{jsonString(row?.label) || 'Fora dos intervalos'}</p>
              <p className="mt-1 text-muted-foreground">Este resultado não libera salvar nem publicar.</p>
            </div>
          </div>
        ) : (
          <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldAlert className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            Aguardando uma simulação válida. Salvar e publicar só são liberados depois dela.
          </p>
        )}
      </div>
    </Card>
  );
}

function MunicipalityPanel({
  items,
  selected,
  canCreate,
  onSelect,
  onCreate,
  onNameChange,
}: {
  items: RiskConfig[];
  selected: string;
  canCreate: boolean;
  onSelect: (item: RiskConfig) => void;
  onCreate: () => void;
  onNameChange: (value: string) => void;
}) {
  const isNew = !items.some((item) => item.municipality === selected);
  return (
    <Card className="p-5">
      <h2 className="text-[17px] font-semibold leading-[22px]">Escopo municipal</h2>
      <p className="mt-1 text-xs text-muted-foreground">Selecione a configuração</p>
      {isNew && (
        <div className="mt-4">
          <Label htmlFor="risk-municipality">Novo município</Label>
          <Input
            id="risk-municipality"
            value={selected}
            onChange={(event) => onNameChange(event.target.value)}
            placeholder="Informe o município"
            className="mt-2"
            autoFocus
          />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {items.map((item) => {
          const published = item.versions.find((version) => version.status === 'published');
          const draft = item.versions.find((version) => version.status === 'draft');
          const active = selected === item.municipality;
          return (
            <Button
              key={item.municipality}
              type="button"
              variant={active ? 'default' : 'outline'}
              size="sm"
              aria-pressed={active}
              onClick={() => onSelect(item)}
            >
              {item.municipality}
              <span className={cn('ml-2 text-[11px] font-normal', active ? 'text-primary-foreground' : 'text-muted-foreground')}>
                {draft ? `rascunho v${draft.version}` : published ? `publicada v${published.version}` : `${item.versions.length} ${item.versions.length === 1 ? 'versão' : 'versões'}`}
              </span>
            </Button>
          );
        })}
        {canCreate && (
          <Button variant="ghost" size="sm" onClick={onCreate}>
            <Plus />
            Adicionar município
          </Button>
        )}
      </div>
      {!items.length && <p className="mt-3 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">Nenhuma regra cadastrada.</p>}
    </Card>
  );
}

function TierPanel({
  municipality,
  selected,
  tiers,
  config,
  advancedOpen,
  onAdvancedOpenChange,
  onMove,
  onConfigChange,
}: {
  municipality: string;
  selected: RiskConfig | null;
  tiers: RiskTier[];
  config: string;
  advancedOpen: boolean;
  onAdvancedOpenChange: (open: boolean) => void;
  onMove: (index: number, delta: number) => void;
  onConfigChange: (value: string) => void;
}) {
  const currentVersion = selected?.versions[0];
  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 p-5 pb-3">
        <div>
          <h2 className="text-[17px] font-semibold leading-[22px]">Faixas de classificação</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            A soma ponderada das respostas define a faixa. Ajuste onde cada faixa começa.
          </p>
        </div>
        <StatusBadge value={currentVersion?.status ?? 'draft'} />
      </div>
      <p className="px-5 pb-3 text-xs text-muted-foreground">
        {municipality || 'Novo município'}{currentVersion ? ` · v${currentVersion.version}` : ''}
      </p>
      {tiers.length > 0 && <div className="px-5 pb-4"><BandBar tiers={tiers} /></div>}

      {tiers.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Faixa</TableHead>
              <TableHead>Intervalo</TableHead>
              <TableHead className="hidden md:table-cell">Conduta</TableHead>
              <TableHead className="text-right">Começa em</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tiers.map((tier, index) => {
              const lower = index > 0 ? tiers[index - 1].min + 1 : tier.min;
              return (
                <TableRow key={tier.level}>
                  <TableCell><RiskBadge risk={tier.level} /></TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">{formatRange(tier.min, tier.max)}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{tier.description || '—'}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      {index === 0 ? (
                        <span className="px-3 tabular-nums text-muted-foreground">{tier.min}</span>
                      ) : (
                        <>
                          <Button type="button" variant="outline" size="icon" className="h-8 w-8 min-h-0 max-lg:h-9 max-lg:w-9" aria-label={`Diminuir início de ${RISK_NAME[tier.level]}`} disabled={tier.min <= lower} onClick={() => onMove(index, -1)}><Minus className="h-4 w-4" /></Button>
                          <span className="min-w-10 text-center font-semibold tabular-nums">{tier.min}</span>
                          <Button type="button" variant="outline" size="icon" className="h-8 w-8 min-h-0 max-lg:h-9 max-lg:w-9" aria-label={`Aumentar início de ${RISK_NAME[tier.level]}`} disabled={tier.min >= tier.max} onClick={() => onMove(index, 1)}><Plus className="h-4 w-4" /></Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <p className="mx-5 mb-5 rounded-lg border border-destructive/25 bg-destructive-soft p-3 text-xs text-foreground">
          O JSON atual ainda não forma faixas R1–R4 válidas.
        </p>
      )}

      <details
        open={advancedOpen}
        onToggle={(event) => onAdvancedOpenChange(event.currentTarget.open)}
        className="border-t border-hairline"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-xs font-semibold">
          <span className="inline-flex items-center gap-2"><Braces className="h-4 w-4" />Configuração avançada (JSON)</span>
          <span aria-hidden="true">›</span>
        </summary>
        <div className="border-t border-border p-3">
          <Label htmlFor="risk-config" className="sr-only">Configuração dos intervalos em JSON</Label>
          <Textarea
            id="risk-config"
            value={config}
            onChange={(event) => onConfigChange(event.target.value)}
            rows={14}
            spellCheck={false}
            className="border-border bg-card font-mono text-[11px] text-foreground"
          />
        </div>
      </details>
    </Card>
  );
}

function HistoryPanel({
  selected,
  targetVersion,
  canPublish,
  simulationReady,
  onSelectVersion,
  onRollback,
}: {
  selected: RiskConfig | null;
  targetVersion: number | null;
  canPublish: boolean;
  simulationReady: boolean;
  onSelectVersion: (version: RiskVersion) => void;
  onRollback: () => void;
}) {
  return (
    <Card className="p-5">
      <h2 className="text-[17px] font-semibold leading-[22px]">Histórico de versões</h2>
      <p className="mt-0.5 text-[13px] text-muted-foreground">Cada publicação fica na auditoria.</p>
      <ul className="mt-3 divide-y divide-hairline border-t border-hairline">
        {selected?.versions.slice(0, 5).map((version) => (
          <li key={version.version}>
            <Button
              type="button"
              variant="ghost"
              aria-pressed={targetVersion === version.version}
              className={cn('h-auto min-h-11 w-full justify-start gap-3 rounded-none px-1 py-2 text-sm font-normal', targetVersion === version.version && 'bg-fill/[0.12]')}
              onClick={() => onSelectVersion(version)}
            >
              <span className="w-8 shrink-0 text-left font-mono text-xs text-muted-foreground">v{version.version}</span>
              <span className="min-w-0 flex-1 text-left text-[13px] text-muted-foreground">{formatDate(version.createdAt)}</span>
              <span className={cn('shrink-0 rounded-[6px] px-2 py-0.5 text-xs font-semibold', version.status === 'published' ? 'bg-success-soft text-success-foreground' : 'bg-fill/[0.12] text-muted-foreground')}>{version.status === 'published' ? 'Publicada' : version.status === 'retired' ? 'Substituída' : 'Rascunho'}</span>
            </Button>
          </li>
        ))}
      </ul>
      {!selected?.versions.length && <p className="py-4 text-xs text-muted-foreground">Nenhuma versão registrada.</p>}
      {canPublish && targetVersion && (
        <Button variant="outline" className="mt-3 w-full" disabled={!simulationReady} onClick={onRollback}>
          <RotateCcw />
          Restaurar v{targetVersion}
        </Button>
      )}
    </Card>
  );
}

function currentConfiguration(item: RiskConfig): Json {
  const draft = item.versions.find((version) => version.status === 'draft');
  if (draft) return draft.configuration;
  if (Array.isArray(item.published) && item.published.length) return item.published;
  return item.versions[0]?.configuration || defaultConfig;
}

function parseTiers(value: Json): RiskTier[] {
  const tiers = jsonArray(value).map((item) => {
    const row = jsonObject(item);
    const level = normalizeLevel(jsonString(row?.nivel));
    const min = jsonNumber(row?.minPontos);
    const max = jsonNumber(row?.maxPontos);
    if (!level || min === null || max === null) return null;
    return {
      level,
      label: RISK_NAME[level] ?? (jsonString(row?.label) || level),
      description: jsonString(row?.descricao) || '',
      min,
      max,
    };
  }).filter((tier): tier is RiskTier => Boolean(tier));
  return tiers.every((tier, index) => tier.min <= tier.max && (index === 0 || tier.min > tiers[index - 1].max))
    ? tiers
    : [];
}

function normalizeLevel(value: string | null): RiskTier['level'] | null {
  const normalized = value?.toUpperCase();
  return normalized === 'R1' || normalized === 'R2' || normalized === 'R3' || normalized === 'R4'
    ? normalized
    : null;
}

const BAND_BG: Record<RiskTier['level'], string> = { R1: 'bg-risk-r1', R2: 'bg-risk-r2', R3: 'bg-risk-r3', R4: 'bg-risk-r4' };

/** Faixas coloridas numa régua de 0 a 100, com marcador opcional (pontuação simulada). */
function BandBar({ tiers, marker, compact = false }: { tiers: RiskTier[]; marker?: number; compact?: boolean }) {
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  const showMarker = marker !== undefined && Number.isFinite(marker);
  return (
    <div aria-hidden="true">
      <div className="relative flex h-3 gap-[2px]">
        {tiers.map((tier) => {
          const start = clamp(tier.min);
          const end = clamp(tier.max >= 9999 ? 100 : tier.max + 1);
          return end > start ? <span key={tier.level} className={cn('h-full rounded-[3px]', BAND_BG[tier.level])} style={{ width: `${end - start}%` }} /> : null;
        })}
        {showMarker && <span className="absolute -top-1 h-5 w-[3px] -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card" style={{ left: `${clamp(marker as number)}%` }} />}
      </div>
      {!compact && (
        <div className="mt-1.5 flex justify-between font-mono text-[11px] text-muted-foreground">
          {[0, 25, 50, 75, 100].map((tick) => <span key={tick}>{tick}</span>)}
        </div>
      )}
    </div>
  );
}

function formatRange(min: number, max: number) {
  return max >= 9999 ? `${min}+` : `${min} – ${max}`;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Data indisponível';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(date);
}
