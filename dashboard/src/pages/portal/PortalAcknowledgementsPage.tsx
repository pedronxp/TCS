import { SignedFileLink } from '@/components/domain/SignedFileLink';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileCheck2,
  Link2,
  LoaderCircle,
  MonitorUp,
  Send,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Inspector, InspectorField, InspectorSection } from '@/components/ui/Inspector';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/AlertDialog';
import { PageHeader } from '@/components/domain/PageHeader';
import { PersonAvatar } from '@/components/ui/PersonAvatar';
import { ToolbarActions } from '@/components/layout/Toolbar';
import { KpiCard, KpiGrid } from '@/components/ui/KpiCard';
import { csvCell } from '@/lib/csv';
import { cn } from '@/lib/utils';
import { PortalState, RetryButton, Segmented } from '@/pages/portal/PortalParts';
import { downloadCsv, longDateTime, officialProtocol } from '@/pages/portal/portalPresentation';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace, portalRestrictionMessage } from '@/lib/portal';
import { buildAcknowledgementUrl, parseAcknowledgementLinkResult } from '@/lib/documentAcknowledgementLinks';
import { supabase } from '@/lib/supabase';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';
import { signaturePath } from '../../../../utils/signatureCurve';

type AcknowledgementStatus = 'pending' | 'link_sent' | 'acknowledged' | 'refused' | 'unable_to_sign';

type AcknowledgementItem = {
  id: string;
  title: string;
  subtitle: string;
  status: string;
  statusLabel?: string;
  link_url?: string;
  inspection_protocol?: string;
  recipient_name?: string;
  recipient_relationship?: string;
  created_at?: string;
  expires_at?: string;
  outcome?: string;
  reason?: string;
  can_resume?: boolean;
  can_generate?: boolean;
  can_revoke?: boolean;
  can_copy?: boolean;
  acknowledgement_id?: string;
  document_available?: boolean;
  signature_available?: boolean;
  acknowledged_at?: string;
};

type EvidenceAsset = 'document' | 'signature';
type AuthorizedEvidence = { eventId: string; asset: EvidenceAsset; mode: 'view' | 'download'; url: string };

const statusMeta: Record<AcknowledgementStatus, { label: string; tone: 'warning' | 'success' | 'destructive' | 'outline' | 'info'; icon: typeof Clock }> = {
  pending: { label: 'Pendente', tone: 'warning', icon: Clock },
  link_sent: { label: 'Link enviado', tone: 'info', icon: Send },
  acknowledged: { label: 'Concluída', tone: 'success', icon: CheckCircle2 },
  refused: { label: 'Recusada', tone: 'destructive', icon: XCircle },
  unable_to_sign: { label: 'Impossível assinar', tone: 'destructive', icon: AlertCircle },
};

function resolveStatus(raw: string): AcknowledgementStatus {
  const normalized = raw.toLocaleLowerCase('pt-BR').replace(/-/g, '_');
  if (normalized in statusMeta) return normalized as AcknowledgementStatus;
  if (normalized.includes('pend') || normalized.includes('aguard')) return 'pending';
  if (normalized.includes('envi') || normalized.includes('sent')) return 'link_sent';
  if (normalized.includes('ack') || normalized.includes('concl') || normalized.includes('assin') && !normalized.includes('imposs')) return 'acknowledged';
  if (normalized.includes('recus') || normalized.includes('refus')) return 'refused';
  if (normalized.includes('imposs') || normalized.includes('unable')) return 'unable_to_sign';
  return 'pending';
}

export function PortalAcknowledgementsPage() {
  const { access } = usePortalAuth();
  const query = useQuery({
    queryKey: ['portal', 'workspace', 'ciencias', access?.userId, access?.accountKind, access?.organizationId ?? null],
    queryFn: () => fetchPortalWorkspace('ciencias'),
    enabled: Boolean(access),
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [evidenceBusy, setEvidenceBusy] = useState<string | null>(null);
  const [authorizedEvidence, setAuthorizedEvidence] = useState<AuthorizedEvidence | null>(null);
  const [issuedLinks, setIssuedLinks] = useState<Record<string, { url: string; expiresAt: string }>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'todas' | 'abertas' | 'encerradas'>('todas');
  const [search, setSearch] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState<AcknowledgementItem | null>(null);
  const subscriptionBlocks = access ? !access.creationAllowed : false;
  const items = (query.data?.items ?? []) as AcknowledgementItem[];
  const timedOut = useAsyncTimeout(query.isLoading);
  function setActionError(message: string) {
    setError(message);
    setNotice(null);
  }

  async function runLinkAction(item: AcknowledgementItem, action: 'generate' | 'revoke' | 'collect') {
    const collectionWindow = action === 'collect' ? window.open('about:blank', '_blank') : null;
    if (collectionWindow) collectionWindow.opener = null;
    setError(null);
    setNotice(null);
    setBusy(`${action}-${String(item.id)}`);
    try {
      if (action === 'collect' && !collectionWindow) throw new Error('popup_blocked');
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        name: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { message?: string } | null }>;
      if (action === 'revoke') {
        const { data, error: rpcError } = await rpc('portal_revoke_document_acknowledgement_link', {
          p_document_id: item.id,
        });
        if (rpcError || !isSuccessfulRevocation(data)) throw new Error(rpcError?.message || 'revoke_failed');
        setIssuedLinks((current) => {
          const next = { ...current };
          delete next[item.id];
          return next;
        });
        setNotice('Link de ciência revogado. Ele não pode mais abrir o documento nem registrar resultado.');
        await query.refetch();
        return;
      }

      const { data, error: rpcError } = await rpc('portal_create_document_acknowledgement_link', {
        p_document_id: item.id,
        p_expires_in_hours: 72,
      });
      const result = parseAcknowledgementLinkResult(data);
      if (rpcError || !result) throw new Error(rpcError?.message || 'link_creation_failed');
      const url = buildAcknowledgementUrl(result.token, window.location.origin);
      setIssuedLinks((current) => ({ ...current, [item.id]: { url, expiresAt: result.expiresAt } }));

      if (action === 'collect') {
        collectionWindow!.location.href = url;
        setNotice('Coleta aberta em uma nova aba. O destinatário deve ler o documento e registrar o próprio resultado.');
      } else {
        try {
          await navigator.clipboard.writeText(url);
          setNotice(`Link remoto criado e copiado. Validade: ${formatExpiry(result.expiresAt)}.`);
        } catch {
          setNotice(`Link remoto criado. Copie-o na linha do documento. Validade: ${formatExpiry(result.expiresAt)}.`);
        }
      }
    } catch (actionError) {
      collectionWindow?.close();
      setActionError(linkActionErrorMessage(actionError));
    } finally {
      setBusy(null);
    }
  }

  async function copyLink(item: AcknowledgementItem) {
    if (!item.link_url) return;
    setBusy(`copy-${String(item.id)}`);
    try {
      await navigator.clipboard.writeText(item.link_url);
      setNotice(`Link de ciência copiado: ${item.link_url}`);
      setError(null);
    } catch {
      setActionError('Não foi possível copiar o link. Copie manualmente da lista.');
    } finally {
      setBusy(null);
    }
  }

  async function openEvidence(item: AcknowledgementItem, asset: EvidenceAsset, mode: 'view' | 'download') {
    const eventId = item.acknowledgement_id;
    if (!eventId || evidenceBusy) return;
    setError(null);
    setAuthorizedEvidence(null);
    const action = `${eventId}-${asset}-${mode}`;
    setEvidenceBusy(action);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('portal-acknowledgement-document', {
        body: { event_id: eventId, asset, mode },
      });
      const url = secureEvidenceUrl(data, asset, mode);
      if (invokeError || !url) throw new Error('evidence_not_authorized');
      setAuthorizedEvidence({ eventId, asset, mode, url });
    } catch {
      setError('Não foi possível autorizar esta evidência. Tente novamente.');
    } finally {
      setEvidenceBusy(null);
    }
  }

  const displayItems = items.map((item) => {
    const issued = issuedLinks[item.id];
    return issued ? { ...item, status: 'link_sent', link_url: issued.url, expires_at: issued.expiresAt, can_revoke: true } : item;
  });
  const counts = countByStatus(displayItems);
  const term = search.trim().toLocaleLowerCase('pt-BR');
  const visibleItems = displayItems.filter((item) => {
    const status = resolveStatus(String(item.status ?? 'pending'));
    const open = status === 'pending' || status === 'link_sent';
    const matchesFilter = filter === 'todas' || (filter === 'abertas' ? open : !open);
    const haystack = `${item.title ?? ''} ${item.subtitle ?? ''} ${item.recipient_name ?? ''} ${item.inspection_protocol ?? ''}`.toLocaleLowerCase('pt-BR');
    return matchesFilter && haystack.includes(term);
  });
  const selected = visibleItems.find((item) => item.id === selectedId) ?? null;

  function exportList() {
    downloadCsv(visibleItems.map((item) => ({
      destinatario: recipientName(item),
      documento: officialProtocol(item.inspection_protocol ?? item.title),
      situacao: item.statusLabel ?? statusMeta[resolveStatus(String(item.status ?? 'pending'))].label,
      ultimo_registro: longDateTime(item.created_at, ''),
    })), `tcs-ciencias-${new Date().toISOString().slice(0, 10)}.csv`, csvCell);
  }

  return (
    <div className="page-stack">
      <ToolbarActions>
        <Button variant="secondary" onClick={exportList} disabled={visibleItems.length === 0}><Download aria-hidden="true" />Exportar</Button>
      </ToolbarActions>
      <PageHeader
        title="Ciências"
        description={`Recebimento de laudos e termos pela população${access?.organizationName ? ` · ${access.organizationName}` : ''}`}
        segments={query.data && items.length > 0 ? (
          <Segmented
            label="Filtrar ciências"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'abertas', label: `Pendentes · ${counts.pending + counts.link_sent}` },
              { value: 'encerradas', label: `Encerradas · ${counts.acknowledged + counts.refused + counts.unable_to_sign}` },
              { value: 'todas', label: 'Todas' },
            ]}
          />
        ) : undefined}
      />
      {subscriptionBlocks && (
        <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-foreground" role="status">
          A gestão de ciências está em consulta: {portalRestrictionMessage(access?.restrictionCause ?? null)} Novas emissões de link voltam após a regularização da assinatura.
        </p>
      )}

      {notice && <p className="rounded-xl border border-success/30 bg-success-soft p-3 text-sm text-foreground" role="status">{notice}</p>}
      {error && <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-foreground" role="alert">{error}</p>}

      {query.data && items.length > 0 && (
        <KpiGrid label="Situação das ciências">
          <KpiCard label="Aguardando envio" icon={Clock} tone="orange" value={counts.pending} foot="sem link ativo" />
          <KpiCard label="Link enviado" icon={Send} tone="blue" value={counts.link_sent} foot="aguardando o destinatário" />
          <KpiCard label="Concluídas" icon={CheckCircle2} tone="green" value={counts.acknowledged} foot="assinadas pelo destinatário" />
          <KpiCard label="Recusadas" icon={XCircle} tone="red" value={counts.refused + counts.unable_to_sign} foot="ou impossível assinar" />
        </KpiGrid>
      )}

      <div className="flex flex-col items-start gap-4 xl:flex-row">
        <div className="w-full min-w-0 flex-1 space-y-3">
          <div className={cn('flex flex-col gap-2 sm:flex-row sm:items-center', query.data && items.length === 0 && 'hidden')}>
            <label className="relative min-w-0 sm:w-[300px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">Buscar ciências</span>
              <Input type="search" className="border-0 bg-fill/[0.12] pl-8" placeholder="Buscar pessoa ou protocolo" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            {query.isError && <RetryButton onRetry={() => void query.refetch()} />}
          </div>
        <section className="w-full min-w-0 overflow-hidden rounded-lg bg-card shadow-card" aria-busy={query.isLoading} aria-label="Ciências do escopo">
          {query.isLoading && !timedOut && (
            <div className="space-y-2 p-4" role="status" aria-label="Carregando ciências">
              <span className="sr-only">Carregando ciências…</span>
              <div className="h-12 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
              <div className="h-12 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
            </div>
          )}
          {(query.isError || (query.isLoading && timedOut)) && (
            <PortalState kind="error" title="Não foi possível carregar as ciências" description="Nenhum dado foi estimado ou substituído. Tente novamente." action={<RetryButton onRetry={() => void query.refetch()} />} />
          )}
          {query.data && items.length === 0 && (
            <PortalState icon={FileCheck2} title="Nenhuma ciência registrada" description="Quando houver documentos para recebimento pela população, eles aparecerão aqui." />
          )}
          {query.data && items.length > 0 && visibleItems.length === 0 && (
            <PortalState icon={Search} title="Nenhuma ciência encontrada" description="Ajuste a busca ou o filtro." action={<Button variant="outline" onClick={() => { setSearch(''); setFilter('todas'); }}>Limpar busca</Button>} />
          )}
          {visibleItems.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-sm">
                <thead className="border-b border-hairline text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="h-9 px-4 font-semibold">Destinatário</th>
                    <th scope="col" className="hidden h-9 w-[28%] px-3 font-semibold md:table-cell">Documento</th>
                    <th scope="col" className="h-9 w-[124px] px-3 font-semibold sm:w-[150px]">Situação</th>
                    <th scope="col" className="hidden h-9 w-[180px] px-3 font-semibold lg:table-cell">Último registro</th>
                    <th scope="col" className="h-9 w-[104px] px-4 sm:w-[120px]"><span className="sr-only">Ação</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {visibleItems.map((item, index) => {
                    const status = resolveStatus(String(item.status ?? 'pending'));
                    const meta = statusMeta[status];
                    const active = item.id === selected?.id;
                    const name = recipientName(item);
                    const sendable = (status === 'pending' || status === 'link_sent') && (item.can_generate ?? true);
                    return (
                      <tr key={String(item.id ?? index)} className={cn('h-[52px] cursor-pointer transition-colors hover:bg-fill/[0.07]', active && 'bg-fill/[0.12] hover:bg-fill/[0.12]')} onClick={() => setSelectedId(item.id)}>
                        <td className="max-w-0 px-4 py-[7px]">
                          <button
                            type="button"
                            aria-pressed={active}
                            onClick={(event) => { event.stopPropagation(); setSelectedId(item.id); }}
                            className="flex w-full min-w-0 items-center gap-3 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <PersonAvatar name={name} size={30} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium leading-[19px]">{name}</span>
                              <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">{[item.recipient_relationship, officialProtocol(item.inspection_protocol ?? item.title)].filter(Boolean).join(' · ')}</span>
                            </span>
                          </button>
                        </td>
                        <td className="hidden px-3 py-[7px] md:table-cell">
                          <span className="block whitespace-nowrap">Laudo técnico de vistoria</span>
                          <span className="block font-mono text-xs text-muted-foreground">{officialProtocol(item.inspection_protocol ?? item.title)}</span>
                        </td>
                        <td className="px-3 py-[7px]"><Badge variant={meta.tone} className="shrink-0 whitespace-nowrap">{item.statusLabel ?? meta.label}</Badge></td>
                        <td className="hidden whitespace-nowrap px-3 py-[7px] text-[13px] tabular-nums text-muted-foreground lg:table-cell">{longDateTime(item.created_at, '—')}</td>
                        <td className="px-4 py-[7px] text-right">
                          {sendable && (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="h-7 text-[13px] text-primary"
                              disabled={Boolean(busy) || subscriptionBlocks}
                              onClick={(event) => { event.stopPropagation(); void runLinkAction(item, 'generate'); }}
                            >
                              {status === 'link_sent' ? 'Reenviar' : 'Enviar link'}
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {visibleItems.length > 0 && (
            <p className="border-t border-hairline px-4 py-2.5 text-[13px] text-muted-foreground">{visibleItems.length} de {items.length} · links valem 72 horas</p>
          )}
        </section>
        </div>

        {selected && (
          <AcknowledgementInspector
            item={selected}
            busy={busy}
            creationDisabled={subscriptionBlocks}
            onClose={() => setSelectedId(null)}
            onGenerate={() => void runLinkAction(selected, 'generate')}
            onRevoke={() => setConfirmRevoke(selected)}
            onCollect={() => void runLinkAction(selected, 'collect')}
            onCopy={() => void copyLink(selected)}
            evidenceBusy={evidenceBusy}
            authorizedEvidence={authorizedEvidence}
            onEvidence={(asset, mode) => void openEvidence(selected, asset, mode)}
          />
        )}
      </div>

      <AlertDialog open={confirmRevoke !== null} onOpenChange={(open) => { if (!open) setConfirmRevoke(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar link de ciência?</AlertDialogTitle>
            <AlertDialogDescription>O link deixa de abrir o documento e não registra mais resultado. Você pode gerar outro link depois.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const target = confirmRevoke;
                setConfirmRevoke(null);
                if (target) void runLinkAction(target, 'revoke');
              }}
            >
              Revogar link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function recipientName(item: AcknowledgementItem) {
  return String(item.recipient_name ?? item.subtitle ?? 'Destinatário não informado');
}

function countByStatus(items: AcknowledgementItem[]) {
  const counts: Record<AcknowledgementStatus, number> = { pending: 0, link_sent: 0, acknowledged: 0, refused: 0, unable_to_sign: 0 };
  items.forEach((item) => { counts[resolveStatus(String(item.status ?? 'pending'))] += 1; });
  return counts;
}

function AcknowledgementInspector({
  item,
  busy,
  creationDisabled,
  onClose,
  onGenerate,
  onRevoke,
  onCollect,
  onCopy,
  evidenceBusy,
  authorizedEvidence,
  onEvidence,
}: {
  item: AcknowledgementItem;
  busy: string | null;
  creationDisabled: boolean;
  onClose: () => void;
  onGenerate: () => void;
  onRevoke: () => void;
  onCollect: () => void;
  onCopy: () => void;
  evidenceBusy: string | null;
  authorizedEvidence: AuthorizedEvidence | null;
  onEvidence: (asset: EvidenceAsset, mode: 'view' | 'download') => void;
}) {
  const status = resolveStatus(String(item.status ?? 'pending'));
  const meta = statusMeta[status];
  const Icon = meta.icon;
  const concluded = status === 'acknowledged';
  const finalOutcome = status === 'refused' || status === 'unable_to_sign';
  const id = String(item.id);
  const eventId = item.acknowledgement_id;
  const evidenceAction = (asset: EvidenceAsset, mode: 'view' | 'download') => `${eventId}-${asset}-${mode}`;
  const protocol = officialProtocol(item.inspection_protocol ?? item.title);
  const canAct = !concluded && !finalOutcome;

  return (
    <Inspector
      title={recipientName(item)}
      subtitle={[protocol, item.recipient_relationship].filter(Boolean).join(' · ')}
      onClose={onClose}
      className="xl:sticky xl:top-20"
      footer={canAct ? (
        <>
          {(item.can_generate ?? true) && (
            <Button size="sm" onClick={onGenerate} disabled={Boolean(busy) || creationDisabled} title={creationDisabled ? portalRestrictionCause(creationDisabled) : 'Gerar link externo de recebimento'}>
              {busy === `generate-${id}` ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Link2 aria-hidden="true" />}Gerar link externo
            </Button>
          )}
          {(item.can_resume ?? true) && (
            <Button variant="outline" size="sm" onClick={onCollect} disabled={Boolean(busy) || creationDisabled} title={creationDisabled ? portalRestrictionCause(creationDisabled) : 'Abrir coleta presencial em uma nova aba'}>
              {busy === `collect-${id}` ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <MonitorUp aria-hidden="true" />}Coletar pela web
            </Button>
          )}
          {item.can_revoke === true && (
            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={onRevoke} disabled={Boolean(busy)} title="Revogar link aberto">
              {busy === `revoke-${id}` ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <X aria-hidden="true" />}Revogar link
            </Button>
          )}
        </>
      ) : undefined}
    >
      <InspectorSection>
        <Badge variant={meta.tone} className="gap-1"><Icon className="h-3.5 w-3.5" aria-hidden="true" />{item.statusLabel ?? meta.label}</Badge>
        {item.reason && <p className="rounded-md border border-border bg-muted p-2 text-xs leading-5 text-muted-foreground">Motivo: {item.reason}</p>}
        {finalOutcome && <p className="text-xs leading-5 text-muted-foreground">Para outra apresentação, gere uma nova versão do documento.</p>}
      </InspectorSection>
      <InspectorSection title="Documento">
        <dl className="space-y-2">
          <InspectorField label="Vistoria">{protocol}</InspectorField>
          {item.created_at && <InspectorField label="Último registro">{longDateTime(item.created_at)}</InspectorField>}
          {item.acknowledged_at && <InspectorField label="Assinada em">{longDateTime(item.acknowledged_at)}</InspectorField>}
        </dl>
      </InspectorSection>
      {item.link_url && (
        <InspectorSection title="Link de recebimento">
          <p className="break-all rounded-md bg-muted p-2 font-mono text-xs">{item.link_url}</p>
          {item.expires_at && <p className="text-xs text-muted-foreground">Válido até {formatExpiry(item.expires_at)} · uso único</p>}
          {(item.can_copy ?? true) && (
            <Button variant="outline" size="sm" onClick={onCopy} disabled={Boolean(busy)}>
              {busy === `copy-${id}` ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Copy aria-hidden="true" />}Copiar link
            </Button>
          )}
        </InspectorSection>
      )}
      {eventId && item.document_available && (
        <InspectorSection title="Evidências da ciência">
          <p className="text-xs leading-5 text-muted-foreground">Os arquivos são liberados por link temporário, somente para usuários autorizados.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => onEvidence('document', 'view')} disabled={Boolean(evidenceBusy)}>{evidenceBusy === evidenceAction('document', 'view') ? 'Autorizando…' : <><Eye aria-hidden="true" />Visualizar documento</>}</Button>
            <Button variant="ghost" size="sm" onClick={() => onEvidence('document', 'download')} disabled={Boolean(evidenceBusy)}>{evidenceBusy === evidenceAction('document', 'download') ? 'Autorizando…' : <><Download aria-hidden="true" />Baixar documento</>}</Button>
            {item.signature_available && <Button variant="outline" size="sm" onClick={() => onEvidence('signature', 'view')} disabled={Boolean(evidenceBusy)}>{evidenceBusy === evidenceAction('signature', 'view') ? 'Autorizando…' : <><Eye aria-hidden="true" />Visualizar assinatura</>}</Button>}
            {item.signature_available && <Button variant="ghost" size="sm" onClick={() => onEvidence('signature', 'download')} disabled={Boolean(evidenceBusy)}>{evidenceBusy === evidenceAction('signature', 'download') ? 'Autorizando…' : <><Download aria-hidden="true" />Baixar assinatura</>}</Button>}
          </div>
          {authorizedEvidence?.eventId === eventId && authorizedEvidence.asset === 'signature' && authorizedEvidence.mode === 'view' && <SignaturePreview url={authorizedEvidence.url} />}
          {authorizedEvidence?.eventId === eventId && (
            <Button asChild size="sm">{authorizedEvidence.mode === 'download' ? <a href={authorizedEvidence.url} target="_blank" rel="noopener noreferrer">Baixar arquivo autorizado</a> : <SignedFileLink href={authorizedEvidence.url}>Abrir arquivo autorizado</SignedFileLink>}</Button>
          )}
        </InspectorSection>
      )}
    </Inspector>
  );
}

function isSuccessfulRevocation(value: unknown) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && (value as Record<string, unknown>).ok === true);
}

function formatExpiry(value: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

function linkActionErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/popup_blocked/i.test(message)) {
    return 'O navegador bloqueou a nova aba. Permita pop-ups para este portal e tente novamente.';
  }
  if (/creation_not_allowed|subscription|document_link_creation_not_allowed/i.test(message)) {
    return 'A assinatura ou sua permissão não permite emitir um novo link neste momento.';
  }
  if (/already_finalized|already_acknowledged/i.test(message)) {
    return 'Esta versão já possui um resultado final. Gere uma nova versão para realizar outra apresentação.';
  }
  if (/scope|permission|not_allowed|denied/i.test(message)) {
    return 'Sua sessão não possui permissão sobre este documento.';
  }
  return 'Não foi possível concluir a ação de ciência. Atualize a página e tente novamente.';
}

function secureEvidenceUrl(value: unknown, asset: EvidenceAsset, mode: 'view' | 'download') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const response = value as Record<string, unknown>;
  if (response.ok !== true || response.asset !== asset || response.disposition !== mode || typeof response.signed_url !== 'string') return null;
  try {
    const url = new URL(response.signed_url);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

type SignatureStroke = { points: Array<{ x: number; y: number }> };

function SignaturePreview({ url }: { url: string }) {
  const [strokes, setStrokes] = useState<SignatureStroke[] | null>(null);
  useEffect(() => {
    let active = true;
    setStrokes(null);
    void fetch(url)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('signature_unavailable')))
      .then((value: unknown) => {
        if (active) setStrokes(parseSignatureStrokes(value));
      })
      .catch(() => { if (active) setStrokes([]); });
    return () => { active = false; };
  }, [url]);
  if (strokes === null) return <p className="mt-3 text-xs text-muted-foreground">Carregando assinatura…</p>;
  if (!strokes.length) return <p className="mt-3 text-xs text-muted-foreground">Não foi possível renderizar a assinatura. Use o download para acessar a evidência original.</p>;
  return <div className="mt-3 overflow-hidden rounded-lg border bg-card p-2"><p className="mb-2 text-xs font-medium">Assinatura capturada</p><svg viewBox="0 0 600 200" className="h-32 w-full rounded bg-white" role="img" aria-label="Assinatura capturada"><title>Assinatura capturada</title>{strokes.map((stroke, index) => <path key={index} d={signaturePath(stroke.points, 600, 200)} fill="none" stroke="#172033" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />)}</svg></div>;
}

function parseSignatureStrokes(value: unknown): SignatureStroke[] {
  if (!Array.isArray(value)) return [];
  return value.map((stroke) => {
    if (!stroke || typeof stroke !== 'object' || Array.isArray(stroke)) return null;
    const points = (stroke as { points?: unknown }).points;
    if (!Array.isArray(points)) return null;
    const valid = points.filter((point): point is { x: number; y: number } => Boolean(point) && typeof point === 'object' && !Array.isArray(point) && Number.isFinite((point as { x?: unknown }).x) && Number.isFinite((point as { y?: unknown }).y) && (point as { x: number }).x >= 0 && (point as { x: number }).x <= 1 && (point as { y: number }).y >= 0 && (point as { y: number }).y <= 1);
    return valid.length ? { points: valid } : null;
  }).filter((stroke): stroke is SignatureStroke => stroke !== null);
}

function portalRestrictionCause(blocked: boolean) {
  return blocked ? 'A assinatura não permite novas operações no momento.' : undefined;
}

export { statusMeta, resolveStatus };
