import { useDeferredValue, useMemo, useState } from 'react';
import { Ban, CheckCircle2, Clock, Copy, KeyRound, Plus, RefreshCw, Search, UserCheck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useNavigate } from 'react-router-dom';
import { ConsoleKpi, ConsoleKpiGrid, ConsoleSectionHeader, ConsoleStatus } from '@/components/console/ConsoleKpi';
import { PageHeader } from '@/components/domain/PageHeader';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { BrazilMunicipalityPicker, BrazilStateSelect } from '@/components/BrazilMunicipalityPicker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Skeleton } from '@/components/ui/Skeleton';
import { Segmented } from '@/components/ui/Segmented';
import { ToolbarActions, useHideGlobalSearch } from '@/components/layout/Toolbar';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { useAdministrativeMutation } from '@/hooks/useAdministrativeMutation';
import { useTokenAnalytics, type TokenAnalytics, type TokenStatus } from '@/hooks/useTokenAnalytics';
import { supabase } from '@/lib/supabase';

type TokenRow = {
  management_id: string;
  role: string;
  municipio: string;
  created_at: string;
  expires_at: string;
  used: boolean;
  revoked_at: string | null;
  status: TokenStatus;
  created_by_name: string;
};
type TokenDraft = { role: 'agent' | 'supervisor' | 'admin'; municipio: string; uf: string; expiresInMinutes: string };
type CreatedToken = { token: string; managementId: string; expiresAt: string };
type CreateTokenResult = { token?: string; management_id?: string; expires_at?: string };
type RevealTokenResult = { token?: string; management_id?: string; expires_at?: string };
type TokensView = 'list' | 'analysis';
type StatusFilter = 'all' | TokenStatus;

const roleLabels: Record<TokenDraft['role'], string> = {
  agent: 'Agente', supervisor: 'Supervisor', admin: 'Administrador',
};
const roleDescriptions: Record<TokenDraft['role'], string> = {
  agent: 'Executa vistorias e atividades operacionais no município selecionado, sem gerir usuários ou configurações.',
  supervisor: 'Acompanha a operação e a equipe do município, com acesso ampliado para supervisão.',
  admin: 'Administra usuários, convites e configurações operacionais do município selecionado.',
};
const statusLabels: Record<TokenStatus, string> = {
  active: 'Ativo', used: 'Utilizado', expired: 'Expirado', revoked: 'Revogado',
};
const statusTones: Record<TokenStatus, 'green' | 'blue' | 'gray' | 'red'> = {
  active: 'green', used: 'blue', expired: 'gray', revoked: 'red',
};
const statusFilters: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Ativos' },
  { value: 'used', label: 'Utilizados' },
  { value: 'expired', label: 'Expirados' },
  { value: 'revoked', label: 'Revogados' },
];
const validityOptions = [
  { value: '60', label: '1 h' },
  { value: '1440', label: '24 h' },
  { value: '4320', label: '3 dias' },
  { value: '10080', label: '7 dias' },
] as const;
const roleOptions = (Object.keys(roleLabels) as Array<TokenDraft['role']>).map((value) => ({ value, label: roleLabels[value] }));
const tokenSessionStorageKey = 'tcs.console.last-active-invite-token';

export function TokensConsolePage({ view = 'list' }: { view?: TokensView }) {
  const navigate = useNavigate();
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('all');
  const [filterSearch, setFilterSearch] = useState('');
  const deferredSearch = useDeferredValue(filterSearch);
  const [draft, setDraft] = useState<TokenDraft | null>(null);
  const [confirmingCreate, setConfirmingCreate] = useState(false);
  const [tokenToRevoke, setTokenToRevoke] = useState<TokenRow | null>(null);
  const [tokenToReveal, setTokenToReveal] = useState<TokenRow | null>(null);
  const [revealedToken, setRevealedToken] = useState<CreatedToken | null>(() => readRecoverableToken());
  const [revealError, setRevealError] = useState<string | null>(null);
  const tokens = useTokenAnalytics('', '');
  const create = useAdministrativeMutation<{ draft: TokenDraft; reason: string }, CreateTokenResult>({
    mutationFn: async ({ draft: nextDraft, reason }, operationId) => {
      const { data, error } = await (supabase.rpc as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: CreateTokenResult | null; error: { message: string } | null }>)('web_create_console_invite_token', {
        p_role: nextDraft.role,
        p_municipio: nextDraft.municipio.trim(),
        p_uf: nextDraft.uf.trim(),
        p_expires_in_minutes: Number(nextDraft.expiresInMinutes),
        p_reason: reason,
        p_operation_id: operationId,
      });
      if (error) throw error;
      return data ?? {};
    },
    invalidate: [['console-invite-tokens'], ['console-token-analytics'], ['audit-timeline']],
  });
  const revoke = useAdministrativeMutation<{ token: TokenRow; reason: string }, unknown>({
    mutationFn: async ({ token, reason }, operationId) => {
      const { data, error } = await (supabase.rpc as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>)('web_revoke_console_invite_token', {
        p_management_id: token.management_id,
        p_reason: reason,
        p_operation_id: operationId,
      });
      if (error) throw error;
      return data;
    },
    invalidate: [['console-invite-tokens'], ['console-token-analytics'], ['audit-timeline']],
  });
  const reveal = useAdministrativeMutation<{ token: TokenRow }, RevealTokenResult>({
    mutationFn: async ({ token }, operationId) => {
      const { data, error } = await (supabase.rpc as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: RevealTokenResult | null; error: { message: string } | null }>)('reveal_console_invite_token', {
        p_management_id: token.management_id,
        p_operation_id: operationId,
      });
      if (error) throw error;
      return data ?? {};
    },
    invalidate: [['audit-timeline']],
  });
  const allRows = useMemo(
    () => (tokens.data?.items ?? []).map((token): TokenRow => ({
      management_id: token.managementId, role: token.role, municipio: token.municipio, created_at: token.createdAt,
      expires_at: token.expiresAt ?? '', used: token.used, revoked_at: token.revokedAt, status: token.status, created_by_name: token.createdByName,
    })),
    [tokens.data],
  );
  const rows = useMemo(() => allRows.filter((token) => {
    if (filterStatus !== 'all' && token.status !== filterStatus) return false;
    const term = deferredSearch.trim().toLocaleLowerCase('pt-BR');
    return !term || [roleLabel(token.role), token.municipio, token.created_by_name]
      .some((value) => value.toLocaleLowerCase('pt-BR').includes(term));
  }), [allRows, deferredSearch, filterStatus]);
  const rememberedTokenRecord = tokens.data?.items.find((token) => token.managementId === revealedToken?.managementId);
  const rememberedTokenIsActive = Boolean(
    revealedToken
    && new Date(revealedToken.expiresAt).getTime() > Date.now()
    && (!rememberedTokenRecord || rememberedTokenRecord.status === 'active'),
  );
  const forgetRevealedToken = () => { setRevealedToken(null); clearRecoverableToken(); };
  const revealToken = async (token: TokenRow) => {
    setRevealError(null);
    const result = await reveal.mutateAsync({ token });
    if (!result.ok) { setRevealError(result.error || 'Não foi possível revelar este token agora.'); return; }
    const code = result.data?.token;
    const managementId = result.data?.management_id;
    const expiresAt = result.data?.expires_at;
    if (!code || !managementId || !expiresAt) { setRevealError('O servidor não retornou um código copiável.'); return; }
    const nextToken = { token: code, managementId, expiresAt };
    setRevealedToken(nextToken); saveRecoverableToken(nextToken);
  };
  const summary = tokens.data?.summary;
  // Prancha: a barra leva só "Gerar token"; a busca é a do Monitoramento.
  useHideGlobalSearch();

  return (
    <section className="page-stack">
      <ToolbarActions>
        <Button onClick={() => { setDraft({ role: 'agent', municipio: '', uf: '', expiresInMinutes: '1440' }); forgetRevealedToken(); }}><Plus />Gerar token</Button>
      </ToolbarActions>
      <PageHeader
        title="Tokens de convite"
        description="Convites de uso único para criar conta no app"
        segments={(
          <Segmented
            label="Seção"
            value={view}
            options={[{ value: 'list', label: 'Tokens' }, { value: 'analysis', label: 'Análise' }]}
            onChange={(next) => navigate(next === 'analysis' ? '/app/tokens/analise' : '/app/tokens')}
          />
        )}
      />

      {revealedToken && rememberedTokenIsActive && (
        <Alert>
          <KeyRound className="h-4 w-4" />
          <AlertTitle>Código do token ativo</AlertTitle>
          <AlertDescription className="mt-2 flex flex-wrap items-center gap-3">
            <code className="rounded-md bg-muted px-2 py-1 font-mono text-base font-semibold tracking-wider">{revealedToken.token}</code>
            <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(revealedToken.token).catch(() => setRevealError('Não foi possível copiar automaticamente. Selecione o código e copie manualmente.')); }}><Copy />Copiar</Button>
            <Button size="sm" variant="ghost" onClick={forgetRevealedToken}>Remover desta aba</Button>
            <span className="text-[13px] text-muted-foreground">Disponível só nesta aba até expirar ou ser revogado. Envie pelo WhatsApp ou e-mail da pessoa convidada.</span>
          </AlertDescription>
        </Alert>
      )}
      {revealedToken && !rememberedTokenIsActive && <Alert><KeyRound className="h-4 w-4" /><AlertTitle>Token não disponível para cópia</AlertTitle><AlertDescription>Ele expirou, foi usado, foi revogado ou não está mais disponível neste recorte.</AlertDescription></Alert>}
      {revealError && <Alert variant="destructive"><AlertTitle>Não foi possível revelar o token</AlertTitle><AlertDescription>{revealError}</AlertDescription></Alert>}

      {tokens.isLoading ? <TokensSkeleton /> : tokens.isError || !tokens.data || !summary ? (
        <div role="alert" className="rounded-lg border border-border bg-card p-6 text-sm">
          <p className="font-semibold">Não foi possível carregar os tokens.</p>
          <p className="mt-1 text-muted-foreground">{readError(tokens.error)}</p>
          <Button className="mt-3" size="sm" variant="outline" onClick={() => void tokens.refetch()}><RefreshCw />Tentar de novo</Button>
        </div>
      ) : view === 'analysis' ? <TokenAnalysis data={tokens.data} /> : (
        <>
          <ConsoleKpiGrid label="Resumo dos tokens">
            <ConsoleKpi label="Ativos" value={summary.active} hint="Podem ser usados agora" icon={CheckCircle2} tone="success" />
            <ConsoleKpi label="Utilizados" value={summary.used} hint="Contas criadas" icon={UserCheck} tone="info" />
            <ConsoleKpi label="Expirados" value={summary.expired} hint="Sem uso no prazo" icon={Clock} tone="neutral" />
            <ConsoleKpi label="Revogados" value={summary.revoked} hint="Cancelados pela equipe" icon={Ban} tone="danger" />
          </ConsoleKpiGrid>

          <div className="space-y-3">
            <ConsoleSectionHeader title="Monitoramento">
              <label className="relative sm:w-60">
                <span className="sr-only">Pesquisar tokens</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input type="search" value={filterSearch} onChange={(event) => setFilterSearch(event.target.value)} className="h-[30px] border-0 bg-fill/[0.12] pl-8" placeholder="Município, perfil ou emissor" />
              </label>
              <Segmented label="Filtrar por situação" value={filterStatus} options={statusFilters} onChange={setFilterStatus} />
            </ConsoleSectionHeader>

            <div className="overflow-hidden rounded-lg bg-card shadow-card">
              {rows.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <p className="font-semibold">Nenhum token neste filtro</p>
                  <p className="mt-1 text-sm text-muted-foreground">Ajuste a busca ou a situação.</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="h-[34px] pl-4">Município</TableHead>
                      <TableHead className="hidden h-[34px] sm:table-cell">Perfil</TableHead>
                      <TableHead className="hidden h-[34px] lg:table-cell">Emitido por</TableHead>
                      <TableHead className="hidden h-[34px] md:table-cell">Expira</TableHead>
                      <TableHead className="h-[34px]">Situação</TableHead>
                      <TableHead className="h-[34px] pr-4 text-right"><span className="sr-only">Ações</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((token) => (
                      <TableRow key={token.management_id}>
                        <TableCell className="w-full max-w-0 py-[7px] pl-4">
                          <p className="truncate font-medium">{token.municipio}</p>
                          <p className="truncate text-[13px] leading-[18px] text-muted-foreground">
                            <span className="sm:hidden">{roleLabel(token.role)} · </span>
                            Emitido em {formatDate(token.created_at)}
                          </p>
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap py-[7px] sm:table-cell">{roleLabel(token.role)}</TableCell>
                        <TableCell className="hidden whitespace-nowrap py-[7px] lg:table-cell">{token.created_by_name}</TableCell>
                        <TableCell className="hidden whitespace-nowrap py-[7px] tabular-nums md:table-cell">{token.status === 'active' ? formatDate(token.expires_at) : '—'}</TableCell>
                        <TableCell className="py-[7px]"><ConsoleStatus tone={statusTones[token.status]}>{statusLabels[token.status]}</ConsoleStatus></TableCell>
                        <TableCell className="whitespace-nowrap py-[7px] pr-4 text-right">
                          {token.status === 'active' && (
                            <>
                              <div className="hidden justify-end gap-1 sm:flex">
                                <Button size="sm" variant="ghost" className="h-8 px-2" disabled={reveal.isPending} onClick={() => setTokenToReveal(token)} aria-label={`Ver e copiar o token de ${token.municipio}`}>
                                  <Copy />
                                  {reveal.isPending ? 'Abrindo…' : 'Copiar'}
                                </Button>
                                <Button size="sm" variant="ghost" className="h-8 px-2 text-destructive-ink hover:text-destructive-ink" onClick={() => setTokenToRevoke(token)}>
                                  <Ban />
                                  Revogar
                                </Button>
                              </div>
                              <ActionMenu
                                className="sm:hidden"
                                label={`Ações do token de ${token.municipio}`}
                                items={[
                                  { label: 'Ver e copiar código', icon: Copy, disabled: reveal.isPending, onSelect: () => setTokenToReveal(token) },
                                  { type: 'separator' },
                                  { label: 'Revogar', icon: Ban, destructive: true, onSelect: () => setTokenToRevoke(token) },
                                ]}
                              />
                            </>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <p className="border-t border-hairline px-4 py-2.5 text-[13px] text-muted-foreground">
                {rows.length.toLocaleString('pt-BR')} de {allRows.length.toLocaleString('pt-BR')} tokens · acompanhe a situação sem listar o segredo do convite. O código de um token ativo só aparece com a sua senha.
              </p>
            </div>
          </div>
        </>
      )}

      <TokenDraftDialog draft={confirmingCreate ? null : draft} onChange={setDraft} onClose={() => setDraft(null)} onContinue={() => setConfirmingCreate(true)} />
      {draft && <HighRiskDialog open={confirmingCreate} title="Confirmar geração do token" description={`O convite será vinculado à organização municipal ativa de ${draft.municipio} · ${draft.uf}. O token ficará disponível para copiar nesta aba até expirar ou ser revogado, com registro de auditoria.`} confirmLabel="Gerar token" onClose={() => setConfirmingCreate(false)} onConfirm={async (reason) => { const result = await create.mutateAsync({ draft, reason }); if (!result.ok) throw new Error(describeTokenCreationError(result.error, draft)); const token = result.data?.token; const managementId = result.data?.management_id; const expiresAt = result.data?.expires_at; if (token && managementId && expiresAt) { const nextToken = { token, managementId, expiresAt }; setRevealedToken(nextToken); saveRecoverableToken(nextToken); } setConfirmingCreate(false); setDraft(null); }} />}
      {tokenToReveal && <HighRiskDialog open requireReason={false} title="Ver token de convite" description="Confirme sua senha para exibir e copiar o código. A consulta fica registrada na auditoria." confirmLabel="Exibir token" onClose={() => setTokenToReveal(null)} onConfirm={async () => { await revealToken(tokenToReveal); setTokenToReveal(null); }} />}
      {tokenToRevoke && <HighRiskDialog open title="Revogar token de convite?" description={`O convite de ${roleLabel(tokenToRevoke.role)} em ${tokenToRevoke.municipio} deixa de ser válido imediatamente. A revogação será auditada.`} confirmLabel="Revogar token" onClose={() => setTokenToRevoke(null)} onConfirm={async (reason) => { const result = await revoke.mutateAsync({ token: tokenToRevoke, reason }); if (!result.ok) throw new Error(result.error); if (revealedToken?.managementId === tokenToRevoke.management_id) forgetRevealedToken(); setTokenToRevoke(null); }} />}
    </section>
  );
}

function TokenAnalysis({ data }: { data: TokenAnalytics }) {
  const { summary } = data;
  const usageRate = summary.total ? Math.round((summary.used * 100) / summary.total) : 0;
  const maxRole = Math.max(...data.roles.map((role) => role.count), 1);
  return (
    <>
      <ConsoleKpiGrid label="Resumo da análise">
        <ConsoleKpi label="Total emitido" value={summary.total} hint="Todos os convites registrados" icon={KeyRound} tone="info" />
        <ConsoleKpi label="Taxa de uso" value={`${usageRate} %`} hint="Viraram conta" icon={UserCheck} tone="success" />
        <ConsoleKpi label="Ativos" value={summary.active} hint="Podem ser usados agora" icon={CheckCircle2} tone="success" />
        <ConsoleKpi label="Emissões em 7 dias" value={summary.createdLast7Days} hint="Últimos 7 dias" icon={Clock} tone="neutral" />
      </ConsoleKpiGrid>

      <section className="rounded-lg border border-border bg-card p-4 sm:p-5" aria-labelledby="tokens-emissoes">
        <h2 id="tokens-emissoes" className="text-[17px] font-semibold leading-[22px]">Emissões nos últimos 14 dias</h2>
        <p className="text-[13px] text-muted-foreground">Totais por dia, sem revelar códigos de convite.</p>
        <div className="mt-4 h-56" role="img" aria-label={`Gráfico de emissões de tokens nos últimos 14 dias: ${data.daily.reduce((total, day) => total + day.count, 0)} no período`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.daily} margin={{ top: 18, right: 4, left: -24, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
              <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} tickFormatter={(value) => new Date(`${value}T00:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'numeric' })} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
              <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, color: 'hsl(var(--foreground))' }} labelFormatter={(value) => new Date(`${String(value)}T00:00:00`).toLocaleDateString('pt-BR')} formatter={(value) => [value, 'Tokens']} />
              <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={28}>
                <LabelList dataKey="count" position="top" fill="hsl(var(--muted-foreground))" fontSize={12} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-card p-4 sm:p-5" aria-labelledby="tokens-perfis">
          <h2 id="tokens-perfis" className="text-[17px] font-semibold leading-[22px]">Perfis contemplados</h2>
          {data.roles.length ? (
            <ul className="mt-3 space-y-3">
              {data.roles.map((role) => (
                <li key={role.role}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span>{roleLabel(role.role)}</span>
                    <strong className="tabular-nums">{role.count.toLocaleString('pt-BR')}</strong>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((role.count * 100) / maxRole)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-muted-foreground">Ainda não há dados para exibir.</p>}
        </section>

        <section className="rounded-lg border border-border bg-card p-4 sm:p-5" aria-labelledby="tokens-emissores">
          <h2 id="tokens-emissores" className="text-[17px] font-semibold leading-[22px]">Quem mais emitiu</h2>
          {data.creators.length ? (
            <ul className="mt-2 divide-y divide-border">
              {data.creators.map((creator, index) => (
                <li key={`${creator.name}-${index}`} className="flex items-center gap-3 py-2.5">
                  <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-info-soft text-[13px] font-semibold text-info">{initials(creator.name)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{creator.name}</p>
                    <p className="text-[13px] text-muted-foreground">{creator.active} {creator.active === 1 ? 'ativo' : 'ativos'} · {creator.used} {creator.used === 1 ? 'usado' : 'usados'}</p>
                  </div>
                  <strong className="text-[17px] tabular-nums">{creator.total.toLocaleString('pt-BR')}</strong>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-muted-foreground">Ainda não há emissões.</p>}
        </section>
      </div>
    </>
  );
}

function TokensSkeleton() {
  return <div className="space-y-4" aria-label="Carregando tokens"><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-28" />)}</div><Skeleton className="h-72" /></div>;
}

function TokenDraftDialog({ draft, onChange, onClose, onContinue }: { draft: TokenDraft | null; onChange: (draft: TokenDraft) => void; onClose: () => void; onContinue: () => void }) {
  if (!draft) return null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Gerar token de convite</DialogTitle>
          <DialogDescription>O convite só pode ser emitido para uma organização municipal com assinatura ativa. Se a conta ainda for individual, crie a organização em Clientes e vincule a pessoa antes de continuar.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="token-uf">Estado</Label><BrazilStateSelect id="token-uf" value={draft.uf} onValueChange={(uf) => onChange({ ...draft, uf, municipio: '' })} /></div>
            <div className="space-y-2"><Label htmlFor="token-municipio">Município</Label><BrazilMunicipalityPicker id="token-municipio" uf={draft.uf} value={draft.municipio} onValueChange={(municipio) => onChange({ ...draft, municipio })} /></div>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Perfil</p>
            <Segmented label="Perfil" value={draft.role} options={roleOptions} onChange={(role) => onChange({ ...draft, role })} />
            <p className="text-[13px] leading-5 text-muted-foreground"><strong className="text-foreground">{roleLabels[draft.role]}:</strong> {roleDescriptions[draft.role]}</p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Validade</p>
            <Segmented label="Validade" value={draft.expiresInMinutes} options={validityOptions} onChange={(expiresInMinutes) => onChange({ ...draft, expiresInMinutes })} />
          </div>
          <p className="rounded-lg bg-muted px-3 py-2 text-[13px] leading-5 text-muted-foreground">O código aparece depois da geração e fica disponível só nesta aba. Envie pelo WhatsApp ou e-mail da pessoa convidada.</p>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={!draft.uf || draft.municipio.trim().length < 2} onClick={onContinue}>Revisar geração</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function describeTokenCreationError(error: string | undefined, draft: TokenDraft) {
  if (error?.includes('municipal_organization_not_found')) return `Não existe uma organização municipal ativa para ${draft.municipio} · ${draft.uf}. Cadastre/ative a organização em Clientes e vincule a conta antes de emitir o convite.`;
  if (error?.includes('municipal_subscription_inactive')) return `A organização de ${draft.municipio} · ${draft.uf} ainda não tem uma assinatura ativa. Ative o plano contratado antes de emitir o convite.`;
  return error || 'Não foi possível gerar o token de convite.';
}

function roleLabel(role: string) { return roleLabels[role as TokenDraft['role']] ?? role; }
function initials(value: string) { return value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '—'; }
function formatDate(value: string) { if (!value) return '—'; const date = new Date(value); return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
function readError(error: unknown) { return error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message : 'A consulta de monitoramento falhou. Tente novamente.'; }
function readRecoverableToken(): CreatedToken | null { try { const value = window.sessionStorage.getItem(tokenSessionStorageKey); if (!value) return null; const token = JSON.parse(value) as Partial<CreatedToken>; if (typeof token.token !== 'string' || typeof token.managementId !== 'string' || typeof token.expiresAt !== 'string' || new Date(token.expiresAt).getTime() <= Date.now()) { clearRecoverableToken(); return null; } return { token: token.token, managementId: token.managementId, expiresAt: token.expiresAt }; } catch { return null; } }
function saveRecoverableToken(token: CreatedToken) { try { window.sessionStorage.setItem(tokenSessionStorageKey, JSON.stringify(token)); } catch { /* Session storage may be disabled by the browser. */ } }
function clearRecoverableToken() { try { window.sessionStorage.removeItem(tokenSessionStorageKey); } catch { /* Nothing to clear. */ } }
