import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, FileText, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Sym } from '@/components/icons/TcsSymbols';
import { ToolbarActions, useHideGlobalSearch } from '@/components/layout/Toolbar';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { Segmented } from '@/components/ui/Segmented';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { PageHeader } from '@/components/domain/PageHeader';
import { TrashInspectionButton } from '@/components/inspectionTrash/TrashInspectionButton';
import { TrashPanel } from '@/components/inspectionTrash/TrashPanel';
import { RiskBadge, StatusBadge } from '@/components/domain/Badges';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { BrazilMunicipalityPicker, BrazilStateSelect } from '@/components/BrazilMunicipalityPicker';
import { useAuth } from '@/contexts/AuthContext';
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { PROTOCOL_CODE_PATTERN, protocolCodeError, sanitizeProtocolCode } from '@/lib/protocolCode';
import { supabase } from '@/lib/supabase';
import { jsonArray, jsonObject, jsonString, jsonNumber } from '@/lib/json';
import type { Json } from '@/types/supabase';

type ProtocolRecord = {
  id: string;
  protocol: string;
  series: string;
  year: number | null;
  sequence: number | null;
  organizationId: string | null;
  agentUserId: string | null;
  city: string;
  agentName: string | null;
  inspectedAt: string | null;
  status: string | null;
  riskLevel: string | null;
  hasLaudo: boolean;
  hasReport: boolean;
  subjectKind: 'individual' | 'municipal';
};

type SeriesRecord = {
  id: string;
  organizationId: string;
  organization: string;
  municipality: string | null;
  code: string;
  active: boolean;
  currentSequence: number;
};

type ProtocolAgent = { userId: string; name: string; inspectionCount: number };
const PAGE_SIZE = 25;

function parseRegistry(data: Json | null): { items: ProtocolRecord[]; total: number } {
  const root = jsonObject(data) || {};
  return {
    total: jsonNumber(root.total) || 0,
    items: jsonArray(root.items).map(jsonObject).filter(Boolean).map((row): ProtocolRecord => ({
      id: jsonString(row?.id) || '', protocol: jsonString(row?.protocol) || '—', series: jsonString(row?.series) || '—',
      year: jsonNumber(row?.year), sequence: jsonNumber(row?.sequence), organizationId: jsonString(row?.organization_id),
      agentUserId: jsonString(row?.agent_user_id),
      city: jsonString(row?.city) || 'Agente individual', agentName: jsonString(row?.agent_name),
      inspectedAt: jsonString(row?.inspected_at), status: jsonString(row?.status), riskLevel: jsonString(row?.risk_level),
      hasLaudo: row?.has_laudo === true, hasReport: row?.has_report === true,
      subjectKind: jsonString(row?.subject_kind) === 'municipal' ? 'municipal' : 'individual',
    })),
  };
}

function parseAgents(data: Json | null): ProtocolAgent[] {
  return jsonArray(data).map(jsonObject).filter(Boolean).map((row) => ({
    userId: jsonString(row?.user_id) || '',
    name: jsonString(row?.name) || 'Usuário sem nome',
    inspectionCount: jsonNumber(row?.inspection_count) || 0,
  })).filter((agent) => Boolean(agent.userId));
}

function parseSeries(data: Json | null): SeriesRecord[] {
  return jsonArray(data).map(jsonObject).filter(Boolean).map((row): SeriesRecord => ({
    id: jsonString(row?.id) || '', organizationId: jsonString(row?.organization_id) || '',
    organization: jsonString(row?.organization) || 'Organização', municipality: jsonString(row?.municipality),
    code: jsonString(row?.code) || '—', active: row?.active === true, currentSequence: jsonNumber(row?.current_sequence) || 0,
  }));
}

function asRisk(value: string | null): 'R1' | 'R2' | 'R3' | 'R4' | null {
  const upper = value?.toUpperCase();
  return upper === 'R1' || upper === 'R2' || upper === 'R3' || upper === 'R4' ? upper : null;
}

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function shortDate(value: string) {
  const date = new Date(value);
  return date.getFullYear() === new Date().getFullYear()
    ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date)
    : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(date);
}

export function ProtocolsPage() {
  useHideGlobalSearch();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('busca') ?? '');
  const status = searchParams.get('status') ?? 'all';
  const uf = searchParams.get('uf') ?? '';
  const municipality = searchParams.get('municipio') ?? '';
  const agent = searchParams.get('usuario') ?? 'all';
  const order = searchParams.get('ordem') ?? 'recent';
  const page = Math.max(1, Number(searchParams.get('pagina') ?? '1') || 1);
  const deferredSearch = useDeferredValue(search);
  const [selectedSeries, setSelectedSeries] = useState<SeriesRecord | null>(null);
  const [nextCode, setNextCode] = useState('');
  const [confirmingRotation, setConfirmingRotation] = useState(false);
  const canRotate = profile?.role === 'owner';
  const showTrash = canRotate && searchParams.get('lixeira') === '1';
  useEffect(() => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (deferredSearch.trim()) next.set('busca', deferredSearch.trim()); else next.delete('busca');
      if (deferredSearch.trim() !== (current.get('busca') ?? '')) next.delete('pagina');
      return next;
    }, { replace: true });
  }, [deferredSearch, setSearchParams]);

  function updateFilter(key: string, value: string, emptyValue = 'all', resetPage = true) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (!value || value === emptyValue) next.delete(key); else next.set(key, value);
      if (resetPage) next.delete('pagina');
      return next;
    }, { replace: true });
  }

  const registry = useQuery({
    queryKey: ['protocol-registry', deferredSearch, status, uf, municipality, agent, order, page],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: Json | null; error: Error | null }>)('search_internal_protocol_registry', {
        p_search: deferredSearch.trim() || null, p_status: status === 'all' ? null : status,
        p_uf: uf || null, p_municipio: municipality || null,
        p_agent_user_id: agent === 'all' ? null : agent, p_order: order,
        p_limit: PAGE_SIZE, p_offset: (page - 1) * PAGE_SIZE, p_organization_id: null,
      });
      if (error) throw error;
      return parseRegistry(data);
    },
  });
  const agents = useQuery({
    queryKey: ['protocol-agents'],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (name: string) => PromiseLike<{ data: Json | null; error: Error | null }>)('list_internal_protocol_agents');
      if (error) throw error;
      return parseAgents(data);
    },
  });
  const series = useQuery({
    queryKey: ['protocol-series'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_internal_protocol_series');
      if (error) throw error;
      return parseSeries(data);
    },
  });
  const rotation = useAdministrativeMutation<{ series: SeriesRecord; code: string; reason: string }, unknown>({
    mutationFn: async (input, operationId) => {
      const { data, error } = await supabase.rpc('rotate_internal_protocol_series', {
        p_organization_id: input.series.organizationId, p_code: input.code, p_reason: input.reason, p_operation_id: operationId,
      });
      if (error) throw error;
      return data;
    },
    invalidate: [['protocol-registry'], ['protocol-series'], ['audit-timeline']],
  });

  const records = registry.data?.items || [];
  const rows = series.data || [];
  const totalPages = Math.max(1, Math.ceil((registry.data?.total ?? 0) / PAGE_SIZE));
  const territoryCount = Number(Boolean(uf)) + Number(Boolean(municipality));
  const activeFilterCount = useMemo(() => [status !== 'all', Boolean(uf), Boolean(municipality), agent !== 'all', order !== 'recent'].filter(Boolean).length, [agent, municipality, order, status, uf]);
  return (
    <section className="page-stack mx-auto w-full max-w-[1160px]">
      <ToolbarActions>
        <Button variant="secondary" size="icon" aria-label="Atualizar" onClick={() => { void registry.refetch(); void series.refetch(); }}><RefreshCw className={registry.isFetching ? 'animate-spin' : undefined} /></Button>
        {canRotate && <Button variant="secondary" aria-pressed={showTrash} onClick={() => updateFilter('lixeira', showTrash ? '' : '1', '', false)}>{showTrash ? 'Voltar aos protocolos' : 'Lixeira'}</Button>}
        {canRotate && !showTrash && rows.some((item) => item.active) && (
          <Button onClick={() => { setSelectedSeries(rows.find((item) => item.active) ?? null); setNextCode(''); }}><Plus aria-hidden="true" />Nova série</Button>
        )}
      </ToolbarActions>

      <PageHeader
        title="Protocolos"
        description="Encontre uma vistoria e abra seu histórico, resultados, documentos e eventos de emissão."
        actions={(
          <div className="relative">
            <Sym.search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} className="w-[300px] border-0 bg-fill/[0.12] pl-8" placeholder="Protocolo, cidade, agente ou risco" aria-label="Pesquisar protocolos" />
          </div>
        )}
      />

      {showTrash ? <TrashPanel /> : (<>
      <section aria-labelledby="series-title" className="space-y-3">
        <h2 id="series-title" className="text-[17px] font-semibold">Séries municipais</h2>
        <AsyncBoundary loading={series.isLoading} error={series.error} onRetry={() => void series.refetch()}>
          {rows.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma série municipal cadastrada ainda.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {rows.map((item) => (
                <article key={item.id} title={`${item.organization}${item.municipality ? ` · ${item.municipality}` : ''}`} className="flex items-center gap-3 rounded-lg bg-card p-3 shadow-card">
                  <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground" aria-hidden="true"><Sym.doc className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-xs font-semibold">TCS-{item.code}</p>
                    <p className="truncate text-xs text-muted-foreground">{item.active ? 'Série ativa' : 'Série histórica'}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[20px] font-bold leading-6 tabular-nums">{item.currentSequence}</p>
                    <p className="text-xs leading-4 text-muted-foreground">{item.currentSequence === 1 ? 'emitido' : 'emitidos'}</p>
                  </div>
                  {canRotate && item.active && (
                    <ActionMenu label={`Ações da série ${item.code} · ${item.organization}`} items={[{ label: `Trocar código · ${item.organization}`, icon: ShieldCheck, onSelect: () => { setSelectedSeries(item); setNextCode(''); } }]} />
                  )}
                </article>
              ))}
            </div>
          )}
        </AsyncBoundary>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Estado da vistoria"
          value={status}
          onChange={(value) => updateFilter('status', value)}
          options={[{ value: 'all', label: 'Todos' }, { value: 'concluida', label: 'Concluída' }, { value: 'pendente', label: 'Pendente' }, { value: 'rascunho', label: 'Rascunho' }]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Select value={agent} onValueChange={(value) => updateFilter('usuario', value)}>
            <SelectTrigger aria-label="Filtrar por usuário" className="h-7 w-auto min-w-[150px] text-sm"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Todos os usuários</SelectItem>{(agents.data ?? []).map((item) => <SelectItem key={item.userId} value={item.userId}>{item.name} ({item.inspectionCount})</SelectItem>)}</SelectContent>
          </Select>
          <Select value={order} onValueChange={(value) => updateFilter('ordem', value, 'recent')}>
            <SelectTrigger aria-label="Ordenar protocolos" className="h-7 w-auto min-w-[140px] text-sm"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="recent">Últimos criados</SelectItem><SelectItem value="oldest">Mais antigos</SelectItem></SelectContent>
          </Select>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="secondary" size="icon" aria-label={territoryCount > 0 ? `Território (${territoryCount} ativos)` : 'Território'}><Sym.filter /></Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(320px,calc(100vw-2rem))] space-y-3">
              <p className="font-semibold">Território</p>
              <BrazilStateSelect value={uf} onValueChange={(nextUf) => { updateFilter('uf', nextUf, ''); updateFilter('municipio', '', ''); }} includeAll />
              <BrazilMunicipalityPicker uf={uf} value={municipality} onValueChange={(value) => updateFilter('municipio', value, '')} placeholder="Selecionar município" />
            </PopoverContent>
          </Popover>
          {(activeFilterCount > 0 || search) && <Button size="sm" variant="ghost" onClick={() => { setSearch(''); setSearchParams({}, { replace: true }); }}>Limpar filtros</Button>}
        </div>
      </div>

      <AsyncBoundary loading={registry.isLoading} error={registry.error} onRetry={() => void registry.refetch()}>
        {records.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center"><p className="text-sm font-semibold">Nenhuma vistoria corresponde aos filtros</p><p className="mt-1 text-sm text-muted-foreground">Busque pelo protocolo, cidade, prefeitura ou agente, ou limpe os filtros.</p></div>
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-lg bg-card shadow-card md:block">
              <Table style={{ minWidth: 760 }}>
                <TableHeader>
                  <TableRow>{['Protocolo', 'Município', 'Responsável', 'Risco', 'Estado', 'Data'].map((header) => <TableHead key={header} scope="col">{header}</TableHead>)}{canRotate && <TableHead scope="col"><span className="sr-only">Ações</span></TableHead>}</TableRow>
                </TableHeader>
                <TableBody>
                  {records.map((record) => (
                    <TableRow key={record.id} className="h-[51px] cursor-pointer" onClick={() => navigate(`/app/protocolos/${record.id}`)}>
                      <TableCell className="font-mono text-[13px] font-semibold whitespace-nowrap">
                        <Link to={`/app/protocolos/${record.id}`} onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1.5 hover:text-primary">
                          {record.protocol}
                          {record.hasLaudo && <FileText className="h-3.5 w-3.5 text-primary" aria-label="Laudo gerado" />}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <p>{record.city}</p>
                        <p className="text-xs leading-4 text-muted-foreground">{record.subjectKind === 'municipal' ? 'Municipal' : 'Agente individual'} · série {record.series}</p>
                      </TableCell>
                      <TableCell>{record.agentName || '—'}</TableCell>
                      <TableCell><RiskBadge risk={asRisk(record.riskLevel)} /></TableCell>
                      <TableCell><StatusBadge value={record.status} /></TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{record.inspectedAt ? shortDate(record.inspectedAt) : 'Sem data'}</TableCell>
                      {canRotate && <TableCell className="w-10 text-right" onClick={(event) => event.stopPropagation()}><TrashInspectionButton compact inspectionId={record.id} protocol={record.protocol} /></TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="divide-y rounded-lg bg-card shadow-card md:hidden">{records.map((record) => <li key={record.id} className="space-y-3 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-mono text-xs font-semibold">{record.protocol}</p><p className="mt-1 text-sm font-medium">{record.city}</p></div><StatusBadge value={record.status} /></div><dl className="grid grid-cols-2 gap-2 text-xs"><div><dt className="text-muted-foreground">Responsável</dt><dd className="mt-1 font-medium">{record.agentName || '—'}</dd></div><div><dt className="text-muted-foreground">Vistoria</dt><dd className="mt-1">{record.inspectedAt ? dateFormat.format(new Date(record.inspectedAt)) : 'Sem data'}</dd></div></dl><div className="flex items-center gap-2"><Button asChild size="sm" variant="secondary" className="flex-1"><Link to={`/app/protocolos/${record.id}`}>Ver vistoria<ArrowRight /></Link></Button><TrashInspectionButton compact inspectionId={record.id} protocol={record.protocol} /></div></li>)}</ul>
          </>
        )}
      </AsyncBoundary>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">{registry.data ? `${registry.data.total} ${registry.data.total === 1 ? 'vistoria' : 'vistorias'} · página ${page} de ${totalPages}` : 'Carregando registros...'}</p>
        {totalPages > 1 && (
          <nav className="flex items-center gap-2" aria-label="Paginação de protocolos">
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => updateFilter('pagina', String(page - 1), '', false)}><ArrowLeft />Anterior</Button>
            <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => updateFilter('pagina', String(page + 1), '', false)}>Próxima<ArrowRight /></Button>
          </nav>
        )}
      </div>
      </>)}

      <HighRiskDialog open={confirmingRotation} title="Trocar código do protocolo" description={`A série atual de ${selectedSeries?.organization || 'esta prefeitura'} será preservada como histórica. Nenhum protocolo emitido será alterado.`} confirmLabel="Trocar código" onClose={() => setConfirmingRotation(false)} onConfirm={async (reason) => {
        if (!selectedSeries || !PROTOCOL_CODE_PATTERN.test(nextCode)) throw new Error(protocolCodeError('invalid_protocol_series_code'));
        const result = await rotation.mutateAsync({ series: selectedSeries, code: nextCode, reason });
        if (!result.ok) throw new Error(protocolCodeError(result.error));
        setConfirmingRotation(false);
        setSelectedSeries(null);
      }} />
      <Dialog open={Boolean(selectedSeries) && !confirmingRotation} onOpenChange={(open) => { if (!open) setSelectedSeries(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Criar nova série de protocolo</DialogTitle>
            <DialogDescription>A série atual continua válida para vistorias já iniciadas e nenhum protocolo emitido é alterado.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="serie-municipio" className="text-sm font-medium">Município</label>
              <Select value={selectedSeries?.id ?? ''} onValueChange={(value) => setSelectedSeries(rows.find((item) => item.id === value) ?? null)}>
                <SelectTrigger id="serie-municipio"><SelectValue placeholder="Selecionar município" /></SelectTrigger>
                <SelectContent>{rows.filter((item) => item.active).map((item) => <SelectItem key={item.id} value={item.id}>{item.municipality || item.organization} · {item.code}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="serie-codigo" className="text-sm font-medium">Código da nova série</label>
              <Input id="serie-codigo" value={nextCode} onChange={(event) => setNextCode(sanitizeProtocolCode(event.target.value))} placeholder="Ex.: CAT" maxLength={5} aria-label="Novo código do protocolo" />
              <p className="text-xs text-muted-foreground">De 3 a 5 letras. Depois de informar o código, confirme a operação com a sua senha e uma justificativa.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSelectedSeries(null)}>Cancelar</Button>
            <Button disabled={!selectedSeries || !PROTOCOL_CODE_PATTERN.test(nextCode)} onClick={() => setConfirmingRotation(true)}>Continuar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
