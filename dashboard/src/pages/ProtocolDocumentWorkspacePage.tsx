import { SignedFileLink } from '@/components/domain/SignedFileLink';
import { openFileTab, showSignedFile } from '@/lib/openSignedFile';
import { openPreservedPdf } from '@/lib/inspectionDocuments';
import { isOtherTechnician, parseInspectionTechnician, saveInspectionTechnician, type InspectionTechnician } from '@/lib/inspectionTechnician';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, ExternalLink, Eye, FileCheck2, Image, PenLine, Printer, ShieldAlert } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/Alert';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { BlockError } from '@/components/domain/QueryBlock';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Textarea } from '@/components/ui/Textarea';
import { supabase } from '@/lib/supabase';
import { ISSUANCE_COLUMNS, issuanceLabel, type IssuanceRow } from '@/lib/documentIssuance';
import { useAuth } from '@/contexts/AuthContext';
import { InspectionMediaPanel } from '@/components/InspectionMediaPanel';
import { inspectionMediaLabel, parseInspectionMediaStatus } from '@/lib/inspectionWorkflow';
import { buildAcknowledgementUrl } from '@/lib/documentAcknowledgementLinks';
import { MODELO_DESATIVADO, useDocumentTerms } from '@/hooks/useDocumentTerms';
import { cpfValido } from '../../../utils/cpf';
import { vistoriaClassificadaPeloVistoriador } from '../../../utils/formulariosAssets';
import { BASE_LEGAL_PADRAO, buildLaudoHtml, buildTermoInterdicaoHtml, type LaudoData } from '../../../utils/laudoPdfBuilder';
import type { SignatureStroke } from '../../../types/documentAcknowledgement';
import { useSignatureCanvas } from '@/hooks/useSignatureCanvas';

type WorkspaceKind = 'laudo' | 'relatorio' | 'termo' | 'fotos';
type Inspection = {
  id: string; protocol: string; risk: string | null; score: number | null; occurredAt: string | null;
  municipality: string | null; organization: string | null; technician: InspectionTechnician | null; address: string | null;
  canViewSensitive: boolean; documents: { laudo: boolean; report: boolean; term: boolean }; photoCount: number;
  formId: string | null; agentName: string | null; requesterName: string | null; answers: unknown; riskSnapshot: unknown; photoUrls: string[];
  agentUid: string | null; mediaStatus: unknown; photoPaths: string[];
};
type AuthorizedResource = { url: string; filename: string };

const titles: Record<WorkspaceKind, string> = { laudo: 'Laudo técnico', relatorio: 'Relatório de vistoria', termo: 'Termo de interdição', fotos: 'Fotos registradas' };

export function ProtocolDocumentWorkspacePage({ kind }: { kind: WorkspaceKind }) {
  const { inspectionId } = useParams();
  const query = useQuery({
    queryKey: ['protocol-document-workspace', inspectionId],
    enabled: Boolean(inspectionId),
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: Error | null }>)('get_internal_protocol_inspection', { p_inspection_id: inspectionId });
      const inspection = parseInspection(data);
      if (error || !inspection) throw new Error(error?.message ?? 'vistoria_indisponivel');
      return inspection;
    },
  });

  return <section className="page-stack mx-auto w-full min-w-0 max-w-[980px] break-words">
    <header>
      <Button asChild variant="ghost" className="-ml-3"><Link to={inspectionId ? `/app/protocolos/${inspectionId}` : '/app/protocolos'}><ArrowLeft />Voltar à vistoria</Link></Button>
      <h1 className="mt-1 text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{titles[kind]}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{query.data ? `${query.data.protocol} · ${query.data.organization ?? query.data.municipality ?? 'Origem não informada'}` : 'Carregando dados da vistoria…'}</p>
    </header>
    <AsyncBoundary loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} loadingLabel="Carregando documento…">
      {query.data && <DocumentWorkspace kind={kind} inspection={query.data} onUpdated={() => void query.refetch()} />}
    </AsyncBoundary>
  </section>;
}

function DocumentWorkspace({ kind, inspection, onUpdated }: { kind: WorkspaceKind; inspection: Inspection; onUpdated: () => void }) {
  const { user } = useAuth();
  const { rules, loading: loadingRules } = useDocumentTerms();
  // Sem acesso a dados sensíveis o resumo do risco não vem; sem ele não dá para reconhecer o modelo do servidor.
  const snapshotLookup = useQuery({
    queryKey: ['protocol-document-model', inspection.id],
    enabled: kind === 'relatorio' && !inspection.canViewSensitive,
    queryFn: async () => {
      const { data, error } = await supabase.from('vistorias').select('calculoRisco').eq('id', inspection.id).maybeSingle();
      if (error) throw error;
      return (data as { calculoRisco?: unknown } | null)?.calculoRisco ?? null;
    },
  });
  // A função do servidor ainda não sabe montar a Vistoria Geral: esse PDF sai pelo aplicativo.
  const reportFromAppOnly = vistoriaClassificadaPeloVistoriador(inspection.formId, inspection.riskSnapshot ?? snapshotLookup.data);
  const ownTechnicalInspection = Boolean(user?.id && user.id === inspection.agentUid);
  const savedTechnician = inspection.technician?.name ?? inspection.agentName ?? '';
  const savedRole = inspection.technician?.role ?? '';
  const media = parseInspectionMediaStatus(inspection.mediaStatus, inspection.photoCount);
  const mediaWaiverReason = inspection.mediaStatus && typeof inspection.mediaStatus === 'object' && typeof (inspection.mediaStatus as { waiver_reason?: unknown }).waiver_reason === 'string' ? (inspection.mediaStatus as { waiver_reason: string }).waiver_reason : null;
  const operationId = useRef<string | null>(null);
  const operationLock = useRef(false);
  const [issuance, setIssuance] = useState<'preliminary' | 'final'>('preliminary');
  const [latestDocument, setLatestDocument] = useState<{ id: string; version: number; url: string; issuance: string } | null>(null);
  const [scienceUrl, setScienceUrl] = useState<string | null>(null);
  const [resources, setResources] = useState<AuthorizedResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [reportNotes, setReportNotes] = useState('');
  // Campos editáveis da emissão atual (espelham a tela de relatório do app)
  const [requesterName, setRequesterName] = useState(
    inspection.requesterName
    ?? answerField(inspection.answers, ['Responsável', 'Nome do Responsável', 'Solicitante'])
    ?? '',
  );
  const [techName, setTechName] = useState(savedTechnician);
  const [techRole, setTechRole] = useState(savedRole);
  const technicianChanged = techName.trim() !== savedTechnician || techRole.trim() !== savedRole;
  // Com o nome de outro técnico, a linha sai em branco para ele assinar.
  const otherTechnician = isOtherTechnician(techName, inspection.agentName);
  const canIssueFinal = ownTechnicalInspection && !otherTechnician && (media.complete || Boolean(mediaWaiverReason));
  const [baseLegal, setBaseLegal] = useState(BASE_LEGAL_PADRAO);
  const [signature, setSignature] = useState<SignatureStroke[]>([]);
  const [signatureModal, setSignatureModal] = useState<'relatorio' | 'termo' | null>(null);
  const [term, setTerm] = useState({ name: '', cpf: '', street: '', number: '', complement: '', district: '', city: inspection.municipality ?? '', phone: '' });
  const available = kind === 'laudo' ? inspection.documents.laudo : kind === 'relatorio' ? Boolean(latestDocument) || inspection.documents.report || inspection.documents.laudo : kind === 'termo' ? inspection.documents.term : inspection.photoCount > 0;
  const saveTechnician = async () => {
    if (operationLock.current) return;
    operationLock.current = true; setLoading(true); setMessage(null);
    try {
      await saveInspectionTechnician(inspection.id, techName, techRole);
      if (!techName.trim()) setTechName(inspection.agentName ?? '');
      onUpdated();
      setMessage('Técnico salvo. O aplicativo e o site passam a usar este nome e cargo. Documentos já emitidos não mudam: gere uma nova versão.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Não foi possível salvar o técnico.'); }
    finally { operationLock.current = false; setLoading(false); }
  };
  const generatePreservedReport = async () => {
    if (operationLock.current || loadingRules) return;
    if (!rules.report) { setMessage(MODELO_DESATIVADO); return; }
    if (issuance === 'final' && !ownTechnicalInspection) { setMessage('A emissão final exige o responsável técnico autorizado. Você pode preparar uma versão preliminar.'); return; }
    if (issuance === 'final' && otherTechnician) { setMessage('O documento está em nome de outro técnico. Prepare a versão preliminar, com a linha em branco para ele assinar.'); return; }
    if (issuance === 'final' && !media.complete && !mediaWaiverReason) { setMessage('Complete as fotos antes da emissão final ou solicite uma dispensa justificada ao revisor.'); return; }
    operationLock.current = true; setLoading(true); setMessage(null); setScienceUrl(null);
    operationId.current ??= crypto.randomUUID();
    try {
      if (technicianChanged) await saveInspectionTechnician(inspection.id, techName, techRole);
      const { data, error } = await supabase.functions.invoke('generate-inspection-laudo', { body: {
        inspection_id: inspection.id, document_id: operationId.current, issuance_status: issuance,
        notes: reportNotes, requester_name: requesterName, technical_signature_strokes: issuance === 'final' ? signature : null,
        media_waiver_reason: mediaWaiverReason, base_legal: baseLegal, technical_role: techRole,
      } });
      if (error || data?.ok !== true || typeof data.signed_url !== 'string' || typeof data.document_id !== 'string') throw new Error('Não foi possível preservar a versão do documento. Confira a conexão, as evidências e a autorização técnica.');
      setLatestDocument({ id: data.document_id, version: data.document_version, url: data.signed_url, issuance: data.issuance_status });
      operationId.current = null; onUpdated();
      setMessage('Versão preservada. A ciência pode ser coletada por você, sem aguardar o autor da vistoria. Alterações futuras geram outra versão.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Não foi possível gerar o documento.'); }
    finally { operationLock.current = false; setLoading(false); }
  };
  const prepareScience = async () => {
    if (!latestDocument || operationLock.current) return;
    operationLock.current = true; setLoading(true);
    try {
      const { data, error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: Error | null }>)('create_document_acknowledgement_link', { p_document_id: latestDocument.id, p_expires_in_hours: 24 });
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row || typeof row.token !== 'string') throw new Error('Esta versão não está disponível para uma nova ciência. Atualize o estado da vistoria.');
      setScienceUrl(buildAcknowledgementUrl(row.token, window.location.origin));
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Não foi possível abrir a coleta.'); }
    finally { operationLock.current = false; setLoading(false); }
  };
  const viewResource = async (mode: 'view' | 'download' = 'view') => {
    const resourceKind = kind === 'fotos' ? 'photo' : 'laudo';
    // A aba abre no clique; depois do await o navegador a bloquearia. Baixar usa o link direto.
    const tab = kind === 'laudo' && mode === 'view' ? openFileTab() : null;
    setLoading(true); setMessage(null);
    try {
      const { data, error } = await supabase.functions.invoke('internal-protocol-resource', { body: { inspection_id: inspection.id, kind: resourceKind, mode } });
      const parsed = parseResources(data, resourceKind);
      if (error || !parsed.length) throw new Error('resource_not_authorized');
      setResources(parsed);
      if (tab) await showSignedFile(tab, parsed[0].url);
      else if (kind === 'laudo') window.open(parsed[0].url, '_blank', 'noopener,noreferrer');
    } catch { tab?.close(); setMessage('Não foi possível autorizar este arquivo. Verifique o acesso sensível e tente novamente.'); }
    finally { setLoading(false); }
  };
  const laudoData = (): LaudoData => ({
    id: inspection.id,
    protocolo: inspection.protocol,
    nivelRisco: inspection.risk ?? 'r1',
    pontuacaoTotal: inspection.score ?? 0,
    endereco: inspection.address ?? '',
    municipio: inspection.municipality ?? inspection.organization ?? '',
    dataVistoria: inspection.occurredAt,
    agenteNome: techName.trim() || inspection.agentName || '',
    cargo: techRole || undefined,
    responsavelNome: requesterName || undefined,
    formularioId: inspection.formId ?? undefined,
    respostasJson: typeof inspection.answers === 'string'
      ? inspection.answers
      : JSON.stringify(inspection.answers ?? {}),
    calculoRisco: (inspection.riskSnapshot ?? null) as LaudoData['calculoRisco'],
    observacoesTecnicas: reportNotes,
    baseLegal,
    agentSignatureStrokes: signature.length && !otherTechnician ? signature : null,
    fotosUrls: inspection.photoUrls,
    foto_url: inspection.photoUrls[0] ?? null,
  });

  // Sem assinatura, a geração é bloqueada: o documento precisa da assinatura do agente.
  const requestPrint = (type: 'relatorio' | 'termo') => {
    if (loadingRules) return;
    if (!(type === 'relatorio' ? rules.report : rules.term)) { setMessage(MODELO_DESATIVADO); return; }
    if (type === 'relatorio') {
      if (issuance === 'final' && signature.length === 0) { setSignatureModal(type); return; }
      void generatePreservedReport(); return;
    }
    if (!ownTechnicalInspection || !media.complete) { setMessage('A emissão do termo exige o responsável técnico da vistoria e evidências completas. Não assine em nome do autor original.'); return; }
    if (type === 'termo' && !inspection.canViewSensitive) { setMessage('O Termo exige acesso a dados sensíveis da vistoria.'); return; }
    if (type === 'termo' && !term.name.trim()) { setMessage('Informe o nome do notificado para gerar o Termo.'); return; }
    if (rules.requireCpf && !cpfValido(term.cpf)) { setMessage(term.cpf.trim() ? 'CPF inválido.' : 'Informe o CPF do notificado.'); return; }
    if (signature.length === 0 && !otherTechnician) { setSignatureModal(type); setMessage(null); return; }
    void print(type);
  };

  const print = async (type: 'relatorio' | 'termo') => {
    // Não usar 'noopener' aqui: ele faz window.open retornar null nos navegadores
    // modernos e impede o document.write, deixando a aba travada em about:blank.
    const popup = window.open('', '_blank');
    if (!popup) { setMessage('O navegador bloqueou a nova janela. Libere pop-ups para gerar o PDF.'); return; }
    popup.opener = null;
    popup.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Gerando documento…</title></head><body><p style="font-family:sans-serif;padding:32px">Gerando documento oficial da vistoria…</p></body></html>');
    popup.document.close();
    setLoading(true); setMessage(null);
    // Mesmo gerador oficial do app (utils/laudoPdfBuilder), para o documento ser idêntico.
    let html: string;
    try {
      html = type === 'relatorio'
        ? await buildLaudoHtml(laudoData())
        : buildTermoInterdicaoHtml(laudoData(), {
          nomeNotificado: term.name, cpfNotificado: rules.requireCpf ? term.cpf : '', enderecoRua: term.street,
          enderecoNumero: term.number, complemento: term.complement, bairro: term.district,
          cidade: term.city, telefone: term.phone,
        });
    } catch {
      popup.close(); setLoading(false);
      setMessage('Não foi possível montar o documento. Tente novamente.');
      return;
    }
    popup.document.open();
    popup.document.write(html); popup.document.close(); popup.focus();
    setTimeout(() => popup.print(), 500);
    setLoading(false);
    try {
      const { error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ error: Error | null }>)('mark_inspection_document_generated', { p_inspection_id: inspection.id, p_document_type: type });
      if (error) throw error;
      setMessage(`${titles[type]} aberto para impressão e emissão registrada.`); onUpdated();
    } catch { setMessage('O documento foi aberto para impressão, mas a emissão não pôde ser registrada nesta conta.'); }
  };

  const signatureGateModal = signatureModal && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[calc(100dvh-2rem)] w-full max-w-2xl overflow-y-auto rounded-lg border bg-background p-6 shadow-xl">
        <h2 className="text-lg font-bold">Assinatura obrigatória</h2>
        <p className="mt-1 text-sm text-muted-foreground">O {titles[signatureModal]} ainda não foi assinado. Escolha como deseja assinar antes da emissão.</p>
        <div className="mt-4">
          <Label>Assinar neste computador</Label>
          <SignaturePad strokes={signature} onChange={setSignature} />
        </div>
        <div className="mt-4 rounded-xl border bg-muted/30 p-4">
          <p className="text-sm font-semibold">Prefere assinar no aplicativo?</p>
          <p className="mt-1 text-sm text-muted-foreground">Abra o app TCS, abra a vistoria {inspection.protocol} e gere o documento lá — o app pede a assinatura do agente antes de emitir o PDF.</p>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={() => setSignatureModal(null)}>Cancelar</Button>
          <Button variant="outline" onClick={() => { setSignature([]); setSignatureModal(null); setMessage('Gere o documento no aplicativo TCS para coletar a assinatura do agente.'); }}>Gerar no app (com assinatura)</Button>
          <Button disabled={signature.length === 0} onClick={() => { const type = signatureModal; setSignatureModal(null); if (type === 'relatorio') void generatePreservedReport(); else void print(type); }}><PenLine />Assinar e gerar {titles[signatureModal].toLowerCase()}</Button>
        </div>
      </div>
    </div>
  );

  if (kind === 'laudo') return <DocumentCard title="Laudo técnico oficial" available={available} description="Documento oficial gerado pela vistoria. Os links são temporários e preservam o acesso sensível."><div className="flex flex-wrap gap-2"><Button disabled={!available || loading} onClick={() => void viewResource('view')}><Eye />{loading ? 'Autorizando…' : 'Ver laudo'}</Button><Button disabled={!available || loading} variant="outline" onClick={() => void viewResource('download')}><Download />Baixar PDF</Button></div>{resources[0] && <SignedFileLink className="mt-4 inline-flex text-sm font-medium text-primary underline" href={resources[0].url}><ExternalLink className="mr-1 h-4 w-4" />Abrir link autorizado</SignedFileLink>}{message && <Message text={message} />}</DocumentCard>;
  if (kind === 'fotos') return <DocumentCard title="Evidências fotográficas" available={available} description="Fotos acessadas por links temporários; elas não ficam públicas no Console."><InspectionMediaPanel inspectionId={inspection.id} mediaStatus={inspection.mediaStatus} photoPaths={inspection.photoPaths} onUpdated={onUpdated} /><Button className="mt-4" disabled={!available || loading} onClick={() => void viewResource()}><Image />{loading ? 'Abrindo…' : 'Visualizar fotos'}</Button>{resources.length > 0 && <div className="mt-5 grid gap-3 sm:grid-cols-2">{resources.map((item, index) => <SignedFileLink key={item.url} href={item.url} className="overflow-hidden rounded-xl border bg-muted"><img src={item.url} alt={`Foto registrada ${index + 1}`} className="h-60 w-full object-cover" /><span className="flex items-center gap-2 p-3 text-sm font-medium">Foto {index + 1}<ExternalLink className="h-4 w-4" /></span></SignedFileLink>)}</div>}{message && <Message text={message} />}</DocumentCard>;
  if (kind === 'relatorio' && snapshotLookup.isLoading) return <p className="text-sm text-muted-foreground" role="status">Carregando documento…</p>;
  if (kind === 'relatorio' && snapshotLookup.isError) return <BlockError message="Não foi possível identificar o modelo desta vistoria." onRetry={() => void snapshotLookup.refetch()} busy={snapshotLookup.isFetching} />;
  if (kind === 'relatorio' && reportFromAppOnly) return <AppIssuedReport inspection={inspection} />;
  if (kind === 'relatorio') return <><DocumentCard title="Gerar e editar relatório" available={available} description="Revise e edite os campos antes de imprimir ou salvar o relatório em PDF. O técnico fica salvo na vistoria; as observações e a base legal valem só para esta emissão."><div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,.9fr)]"><div className="space-y-2"><Label htmlFor="report-notes">Observações técnicas do vistoriador</Label><Textarea id="report-notes" rows={8} value={reportNotes} onChange={(event) => setReportNotes(event.target.value)} placeholder="Registre observações que devem constar nesta emissão…" /><p className="text-xs leading-5 text-muted-foreground">Os dados-base da vistoria permanecem imutáveis. Para alterar respostas da vistoria, utilize o fluxo operacional de correção.</p></div><DocumentFacts inspection={inspection} technician={techName.trim() || inspection.agentName} role={techRole.trim()} requester={requesterName.trim()} /></div><div className="mt-5 space-y-2"><Label htmlFor="base-legal">Base Legal</Label><Textarea id="base-legal" rows={4} value={baseLegal} onChange={(event) => setBaseLegal(event.target.value)} /><p className="text-xs leading-5 text-muted-foreground">Texto pré-preenchido com a base legal padrão do relatório. Edite apenas se houver norma específica para esta emissão.</p></div><div className="mt-5 grid gap-4 sm:grid-cols-2"><Field label="Técnico responsável" value={techName} onChange={setTechName} /><Field label="Cargo / função" value={techRole} onChange={setTechRole} /><Field label="Solicitante" value={requesterName} onChange={setRequesterName} /></div><div className="mt-3 flex flex-wrap items-center gap-3 text-xs leading-5 text-muted-foreground"><p className="min-w-0 flex-1">{otherTechnician ? `Registrada por ${inspection.agentName ?? 'outra conta'}. O documento sai com o nome de ${techName.trim()} e a linha de assinatura em branco.` : 'Troque o nome se outra pessoa fez a vistoria. Vale para o aplicativo e o site.'}</p>{technicianChanged && <Button size="sm" variant="secondary" disabled={loading} onClick={() => void saveTechnician()}>Salvar técnico</Button>}</div><div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 p-4"><PenLine className="h-4 w-4 text-primary" /><p className="flex-1 text-sm"><span className="font-semibold">{signature.length ? `Assinatura capturada (${signature.length} traço${signature.length > 1 ? 's' : ''})` : 'Documento sem assinatura'}</span><span className="text-muted-foreground"> — a versão final exige assinatura técnica; a preliminar pode ser preparada sem ela.</span></p>{signature.length > 0 && <Button variant="outline" onClick={() => setSignature([])}>Limpar assinatura</Button>}</div><div className="mt-5 rounded-xl border p-4 text-sm"><p>{inspectionMediaLabel(media)}</p><p className="mt-2 text-muted-foreground">A versão preliminar permite continuar o atendimento com pendências explícitas. O proprietário não assina como o autor técnico da vistoria.</p><label className="mt-3 block font-medium" htmlFor="issuance-status">Tipo de emissão</label><select id="issuance-status" className="mt-2 w-full min-w-0 max-w-full rounded-lg border bg-background p-2" value={issuance} onChange={e => setIssuance(e.target.value as 'preliminary' | 'final')}><option value="preliminary">Versão preliminar</option><option value="final" disabled={!canIssueFinal}>Final — responsável técnico e evidências completas</option></select></div>{rules.report ? <Button className="mt-5" disabled={loading || loadingRules} onClick={() => requestPrint('relatorio')}><Printer />Gerar e preservar versão PDF</Button> : <Message text={MODELO_DESATIVADO} />}{latestDocument && <div className="mt-4 space-y-3 rounded-xl border p-4 text-sm"><p>Versão {latestDocument.version} · {latestDocument.issuance === 'final' ? 'Final' : 'Preliminar'}</p><div className="flex flex-wrap gap-2"><Button asChild variant="outline"><SignedFileLink href={latestDocument.url}>Abrir PDF preservado</SignedFileLink></Button>{scienceUrl ? <Button asChild><a href={scienceUrl} target="_blank" rel="noopener noreferrer">Abrir coleta com morador</a></Button> : rules.receipt && <Button disabled={loading} onClick={() => void prepareScience()}>Coletar ciência desta versão</Button>}</div></div>}{message && <Message text={message} />}</DocumentCard>{signatureGateModal}</>;
  const mayGenerateTerm = ['r3', 'r4'].includes((inspection.risk ?? '').toLowerCase());
  return <><DocumentCard title="Gerar Termo de Interdição" available={available || mayGenerateTerm} description={!rules.term ? MODELO_DESATIVADO : mayGenerateTerm ? 'Preencha os dados do notificado e gere o termo no padrão operacional.' : 'O Termo de Interdição só pode ser emitido para vistorias classificadas como R3 ou R4.'}>{mayGenerateTerm && rules.term && <><div className="grid gap-4 sm:grid-cols-2"><Field label="Nome do notificado" value={term.name} onChange={(name) => setTerm({ ...term, name })} />{rules.requireCpf && <Field label="CPF" value={term.cpf} onChange={(cpf) => setTerm({ ...term, cpf })} />}<Field label="Rua" value={term.street} onChange={(street) => setTerm({ ...term, street })} /><Field label="Número" value={term.number} onChange={(number) => setTerm({ ...term, number })} /><Field label="Complemento" value={term.complement} onChange={(complement) => setTerm({ ...term, complement })} /><Field label="Bairro" value={term.district} onChange={(district) => setTerm({ ...term, district })} /><Field label="Cidade" value={term.city} onChange={(city) => setTerm({ ...term, city })} /><Field label="Telefone" value={term.phone} onChange={(phone) => setTerm({ ...term, phone })} /></div><div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 p-4"><PenLine className="h-4 w-4 text-primary" /><p className="flex-1 text-sm"><span className="font-semibold">{signature.length ? `Assinatura capturada (${signature.length} traço${signature.length > 1 ? 's' : ''})` : 'Documento sem assinatura'}</span><span className="text-muted-foreground"> — a assinatura do agente é solicitada antes da emissão.</span></p>{signature.length > 0 && <Button variant="outline" onClick={() => setSignature([])}>Limpar assinatura</Button>}</div><Button className="mt-5" disabled={!inspection.canViewSensitive || loadingRules} onClick={() => requestPrint('termo')}><Printer />Gerar Termo / salvar PDF</Button></>}{message && <Message text={message} />}</DocumentCard>{signatureGateModal}</>;
}

/** Só abre o que o aplicativo já emitiu; o Console não gera PDF para este modelo. */
function AppIssuedReport({ inspection }: { inspection: Inspection }) {
  const [message, setMessage] = useState<string | null>(null);
  const issued = useQuery({
    queryKey: ['protocol-document-issued', inspection.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('generated_documents')
        .select(`id, document_version, status, storage_path, ${ISSUANCE_COLUMNS}`)
        .eq('vistoria_id', inspection.id)
        .in('document_type', ['report', 'technical_report'])
        .eq('training_mode', false)
        .order('document_version', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as (IssuanceRow & { id: string; document_version: number; status: string; storage_path: string })[];
    },
  });
  const open = async (path: string) => {
    setMessage(null);
    setMessage(await openPreservedPdf(path));
  };
  const versions = issued.data ?? [];
  return <DocumentCard title="Relatório de vistoria" available={versions.length > 0 || inspection.documents.report || inspection.documents.laudo} description="Gere este documento pelo aplicativo.">
    {issued.isError && <BlockError message="Não foi possível carregar os documentos emitidos." onRetry={() => void issued.refetch()} busy={issued.isFetching} />}
    {issued.isSuccess && !versions.length && <p className="text-sm text-muted-foreground">O aplicativo ainda não enviou nenhuma versão deste relatório.</p>}
    <ul className="space-y-2">{versions.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>{[`Versão ${item.document_version}`, issuanceLabel(item), item.status === 'superseded' ? 'Substituída' : null].filter(Boolean).join(' · ')}</span>
      <Button variant="outline" onClick={() => void open(item.storage_path)}><ExternalLink />Abrir PDF</Button>
    </li>)}</ul>
    {inspection.documents.laudo && <Button asChild className="mt-4" variant="outline"><Link to={`/app/protocolos/${inspection.id}/laudo`}>Abrir o laudo emitido</Link></Button>}
    {message && <Message text={message} />}
  </DocumentCard>;
}

function DocumentCard({ title, available, description, children }: { title: string; available: boolean; description: string; children: ReactNode }) { return <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle className="flex items-center gap-2"><FileCheck2 className="h-5 w-5 text-primary" />{title}</CardTitle><Badge variant={available ? 'success' : 'secondary'}>{available ? 'Disponível' : 'Não gerado'}</Badge></div><p className="text-sm leading-6 text-muted-foreground">{description}</p></CardHeader><CardContent>{children}</CardContent></Card>; }
function DocumentFacts({ inspection, technician, role, requester }: { inspection: Inspection; technician: string | null; role: string; requester: string }) { return <div className="rounded-xl border bg-muted/30 p-4"><p className="text-sm font-semibold">Dados que constarão no documento</p><dl className="mt-4 space-y-3 text-sm"><Fact label="Protocolo" value={inspection.protocol} /><Fact label="Risco" value={inspection.risk?.toUpperCase() ?? 'Não informado'} /><Fact label="Técnico responsável" value={technician || 'Não informado'} />{role && <Fact label="Cargo / função" value={role} />}<Fact label="Solicitante" value={requester || 'Não informado'} /><Fact label="Data" value={formatDate(inspection.occurredAt)} /></dl></div>; }
function Fact({ label, value }: { label: string; value: string }) { return <div className="flex min-w-0 flex-wrap items-start justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-medium">{value}</dd></div>; }
function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { const id = useMemo(() => `term-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`, [label]); return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} value={value} onChange={(event) => onChange(event.target.value)} /></div>; }

/** Área de assinatura manuscrita; produz traços normalizados (0–1) iguais aos do app. */
function SignaturePad({ strokes, onChange }: { strokes: SignatureStroke[]; onChange: (strokes: SignatureStroke[]) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Só um toque não é assinatura; depois de um traço, o ponto é mantido.
  const signatureCanvas = useSignatureCanvas(canvasRef, strokes, (novos) => {
    const next = [...strokes, ...novos];
    if (next.some((stroke) => stroke.points.length > 1)) onChange(next);
  }, 2.4);
  const clear = () => { signatureCanvas.reset(); onChange([]); };
  return <div className="mt-2">
    <canvas ref={canvasRef} width={600} height={180} className="h-36 w-full touch-none rounded-xl border bg-white [touch-action:none]" {...signatureCanvas.handlers} aria-label="Área de assinatura do agente" />
    <div className="mt-2 flex items-center justify-between">
      <p className="text-xs text-muted-foreground">Assine com o mouse, caneta ou o dedo na área acima.</p>
      <Button type="button" variant="outline" onClick={clear}>Limpar</Button>
    </div>
  </div>;
}
function Message({ text }: { text: string }) { return <Alert className="mt-5"><ShieldAlert className="h-4 w-4" /><AlertTitle>Emissão</AlertTitle><AlertDescription>{text}</AlertDescription></Alert>; }

function parseInspection(value: unknown): Inspection | null { if (!value || typeof value !== 'object' || Array.isArray(value)) return null; const row = value as Record<string, unknown>; const documents = row.documents && typeof row.documents === 'object' && !Array.isArray(row.documents) ? row.documents as Record<string, unknown> : null; if (typeof row.id !== 'string' || typeof row.protocol !== 'string' || !documents) return null; const photoUrls = Array.isArray(row.photo_urls) ? row.photo_urls.filter((u): u is string => typeof u === 'string' && /^https?:\/\//.test(u)) : []; return { id: row.id, protocol: row.protocol, risk: stringValue(row.risk_level), score: numberValue(row.score), occurredAt: stringValue(row.occurred_at), municipality: stringValue(row.municipality), organization: stringValue(row.organization), technician: parseInspectionTechnician(row.technician), address: stringValue(row.address), canViewSensitive: row.can_view_sensitive === true, documents: { laudo: documents.laudo === true, report: documents.report === true, term: documents.term === true }, photoCount: Math.max(0, Math.trunc(numberValue(row.photo_count) ?? 0)), formId: stringValue(row.form_id), agentName: stringValue(row.agent_name), requesterName: stringValue(row.responsible_name), answers: row.answers ?? null, riskSnapshot: row.risk_snapshot ?? null, photoUrls, agentUid: stringValue(row.agent_uid), mediaStatus: row.media_status ?? null, photoPaths: Array.isArray(row.photo_urls) ? row.photo_urls.filter((p): p is string => typeof p === 'string' && p.startsWith('fotos:')) : [] }; }
function parseResources(value: unknown, kind: 'laudo' | 'photo'): AuthorizedResource[] { if (!value || typeof value !== 'object' || Array.isArray(value)) return []; const row = value as Record<string, unknown>; if (row.ok !== true || row.kind !== kind || !Array.isArray(row.resources)) return []; return row.resources.flatMap((item): AuthorizedResource[] => { if (!item || typeof item !== 'object' || Array.isArray(item)) return []; const resource = item as Record<string, unknown>; return typeof resource.url === 'string' && resource.url.startsWith('https://') ? [{ url: resource.url, filename: typeof resource.filename === 'string' ? resource.filename : 'arquivo' }] : []; }); }
function stringValue(value: unknown): string | null { return typeof value === 'string' ? value : null; }
/** Busca um texto de resposta do formulário por chaves possíveis (ex.: nome do solicitante). */
function answerField(answers: unknown, keys: string[]): string | null {
  let record: Record<string, unknown> = {};
  if (typeof answers === 'string') { try { record = JSON.parse(answers) as Record<string, unknown>; } catch { return null; } }
  else if (answers && typeof answers === 'object' && !Array.isArray(answers)) record = answers as Record<string, unknown>;
  for (const key of keys) { const value = record[key]; if (typeof value === 'string' && value.trim()) return value.trim(); }
  return null;
}
function numberValue(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
function formatDate(value: string | null) { if (!value) return 'Data não informada'; const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Data não informada' : date.toLocaleString('pt-BR'); }
