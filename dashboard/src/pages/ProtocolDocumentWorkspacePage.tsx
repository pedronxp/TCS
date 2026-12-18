import { SignedFileLink } from '@/components/domain/SignedFileLink';
import { openFileTab, showSignedFile } from '@/lib/openSignedFile';
import { useInspectionDocuments, useRefreshInspection, validVersion } from '@/lib/inspectionDocuments';
import { generationErrorMessage, isDefaultLegalBasis } from '@/lib/documentGeneration';
import { DocumentSummary, FormBlock, GenerateAction, LegalBasisField, NotesField, TextField } from '@/components/domain/DocumentForm';
import { IssuedVersions, type JustIssued } from '@/components/domain/IssuedVersions';
import { isOtherTechnician, parseInspectionTechnician, saveInspectionTechnician, type InspectionTechnician } from '@/lib/inspectionTechnician';
import { useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CircleCheck, Download, ExternalLink, Eye, FileCheck2, Image, PenLine, Printer, ShieldAlert } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/Alert';
import { AsyncBoundary } from '@/components/states/AsyncBoundary';
import { BlockError } from '@/components/domain/QueryBlock';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Label } from '@/components/ui/Label';
import { supabase } from '@/lib/supabase';
import { issuanceLabel } from '@/lib/documentIssuance';
import { useAuth } from '@/contexts/AuthContext';
import { InspectionMediaPanel } from '@/components/InspectionMediaPanel';
import { inspectionMediaLabel, parseInspectionMediaStatus } from '@/lib/inspectionWorkflow';
import { MODELO_DESATIVADO, useDocumentTerms } from '@/hooks/useDocumentTerms';
import { cpfValido } from '../../../utils/cpf';
import { vistoriaClassificadaPeloVistoriador } from '../../../utils/formulariosAssets';
import { BASE_LEGAL_PADRAO, buildTermoInterdicaoHtml, type LaudoData } from '../../../utils/laudoPdfBuilder';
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

// O que o PDF escreve sob a assinatura quando o cargo fica em branco (gerador do servidor e utils/laudoPdfBuilder).
const REPORT_DEFAULT_ROLE = 'Agente de Proteção e Defesa Civil';
const TERM_DEFAULT_ROLE = 'Vistoriador de Proteção e Defesa Civil';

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
      {query.data && <DocumentWorkspace kind={kind} inspection={query.data} />}
    </AsyncBoundary>
  </section>;
}

function DocumentWorkspace({ kind, inspection }: { kind: WorkspaceKind; inspection: Inspection }) {
  const { user } = useAuth();
  const { rules, loading: loadingRules } = useDocumentTerms();
  const refreshInspection = useRefreshInspection(inspection.id);
  const onUpdated = () => void refreshInspection();
  const issued = useInspectionDocuments(inspection.id);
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
  // O mesmo conteúdo repete o pedido (nada duplica); conteúdo diferente é outro documento.
  const operation = useRef<{ id: string; content: string } | null>(null);
  const operationLock = useRef(false);
  const [issuance, setIssuance] = useState<'preliminary' | 'final'>('preliminary');
  const [justIssued, setJustIssued] = useState<JustIssued | null>(null);
  const [resources, setResources] = useState<AuthorizedResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, showMessage] = useState<{ text: string; done: boolean } | null>(null);
  const setMessage = (text: string | null, done = false) => showMessage(text ? { text, done } : null);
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
  // Mesma regra do servidor ao gravar a troca (set_inspection_technician).
  // Nome vazio é sempre erro, mesmo sem mudança: sem ele o documento sairia sem autoria.
  const technicianError = !techName.trim() ? 'Informe o técnico responsável.'
    : techName.trim() === savedTechnician ? null
      : techName.trim().length < 3 ? 'O nome precisa ter pelo menos 3 letras.' : null;
  // Com o nome de outro técnico, a linha sai em branco para ele assinar.
  const otherTechnician = isOtherTechnician(techName, inspection.agentName);
  const mediaReady = media.complete || Boolean(mediaWaiverReason);
  const finalBlocked = !ownTechnicalInspection ? 'só quem registrou a vistoria pode emitir a versão final'
    : otherTechnician ? 'o documento está em nome de outro técnico'
      : !mediaReady ? 'há fotos pendentes ou sem quantidade informada' : null;
  // Trocar o técnico depois de escolher "Final" volta para preliminar sozinho.
  const effectiveIssuance = finalBlocked ? 'preliminary' : issuance;
  const [baseLegal, setBaseLegal] = useState(BASE_LEGAL_PADRAO);
  const [signature, setSignature] = useState<SignatureStroke[]>([]);
  const [signatureModal, setSignatureModal] = useState<'relatorio' | 'termo' | null>(null);
  const [term, setTerm] = useState({ name: '', cpf: '', street: '', number: '', complement: '', district: '', city: inspection.municipality ?? '', phone: '' });
  const report = validVersion(issued.data?.docs, 'report');
  const termVersion = validVersion(issued.data?.docs, 'interdiction_term');
  const available = kind === 'laudo' ? inspection.documents.laudo || Boolean(validVersion(issued.data?.docs, 'technical_report'))
    : kind === 'relatorio' ? Boolean(justIssued || report) || inspection.documents.report
      : kind === 'termo' ? Boolean(termVersion) || inspection.documents.term : inspection.photoCount > 0;
  const saveTechnician = async () => {
    if (operationLock.current || technicianError) return;
    operationLock.current = true; setLoading(true); setMessage(null);
    try {
      await saveInspectionTechnician(inspection.id, techName, techRole);
      onUpdated();
      setMessage('Técnico salvo. O aplicativo e o site passam a usar este nome e cargo. Documentos já emitidos não mudam: gere uma nova versão.', true);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Não foi possível salvar o técnico.'); }
    finally { operationLock.current = false; setLoading(false); }
  };
  const generatePreservedReport = async () => {
    if (operationLock.current || loadingRules || technicianError) return;
    if (!rules.report) { setMessage(MODELO_DESATIVADO); return; }
    operationLock.current = true; setLoading(true); setMessage(null);
    const request = {
      inspection_id: inspection.id, issuance_status: effectiveIssuance,
      notes: reportNotes, requester_name: requesterName, technical_signature_strokes: effectiveIssuance === 'final' ? signature : null,
      media_waiver_reason: mediaWaiverReason, base_legal: baseLegal, technical_role: techRole,
    };
    const content = JSON.stringify([request, techName, media.revision]);
    if (operation.current?.content !== content) operation.current = { id: crypto.randomUUID(), content };
    try {
      if (technicianChanged) await saveInspectionTechnician(inspection.id, techName, techRole);
      const { data, error } = await supabase.functions.invoke('generate-inspection-laudo', { body: { ...request, document_id: operation.current.id } });
      if (error || data?.ok !== true || typeof data.signed_url !== 'string' || typeof data.document_id !== 'string') throw new Error(await generationErrorMessage(error, data));
      setJustIssued({ id: data.document_id, version: data.document_version, url: data.signed_url, issuance: data.issuance_status, technician: techName.trim() || inspection.agentName });
      operation.current = null;
      setMessage(`Versão ${data.document_version} ${data.issuance_status === 'final' ? 'final' : 'preliminar'} gerada e guardada. Abra o PDF ou colete a ciência do morador logo abaixo.`, true);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Não foi possível gerar o documento.'); }
    // Mesmo com erro: a versão pode ter sido gravada antes de a resposta se perder.
    finally { operationLock.current = false; setLoading(false); onUpdated(); }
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

  const requestReport = () => {
    if (effectiveIssuance === 'final' && signature.length === 0) { setSignatureModal('relatorio'); return; }
    void generatePreservedReport();
  };
  const termBlocked = !inspection.canViewSensitive ? 'Sua conta não tem acesso aos dados pessoais desta vistoria, e o Termo precisa deles.'
    : !ownTechnicalInspection ? `O Termo só pode ser gerado por quem registrou a vistoria${inspection.agentName ? ` (${inspection.agentName})` : ''}. Ninguém assina no lugar dessa pessoa.`
      : !mediaReady ? `Complete as fotos antes de gerar o Termo. ${inspectionMediaLabel(media)}.` : null;
  const cpfError = !rules.requireCpf || cpfValido(term.cpf) ? null : term.cpf.trim() ? 'CPF inválido.' : 'Informe o CPF do notificado.';
  const termMissing = [!term.name.trim() && 'o nome do notificado', cpfError && (term.cpf.trim() ? 'um CPF válido' : 'o CPF do notificado')].filter((item): item is string => Boolean(item));
  const requestTerm = () => {
    if (loadingRules) return;
    if (!rules.term) { setMessage(MODELO_DESATIVADO); return; }
    if (termBlocked) { setMessage(termBlocked); return; }
    if (termMissing.length) return;
    if (signature.length === 0 && !otherTechnician) { setSignatureModal('termo'); setMessage(null); return; }
    void printTerm();
  };

  const printTerm = async () => {
    // Não usar 'noopener' aqui: ele faz window.open retornar null nos navegadores
    // modernos e impede o document.write, deixando a aba travada em about:blank.
    const popup = window.open('', '_blank');
    if (!popup) { setMessage('O navegador bloqueou a nova janela. Libere pop-ups para gerar o PDF.'); return; }
    popup.opener = null;
    setLoading(true); setMessage(null);
    // Mesmo gerador do app (utils/laudoPdfBuilder), para o documento ser idêntico.
    let html: string;
    try {
      html = buildTermoInterdicaoHtml(laudoData(), {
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
    const saveIt = 'Salve o PDF na janela de impressão: o site não guarda cópia deste Termo.';
    try {
      const { error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ error: Error | null }>)('mark_inspection_document_generated', { p_inspection_id: inspection.id, p_document_type: 'termo' });
      if (error) throw error;
      setMessage(`Termo aberto para impressão. ${saveIt}`, true); onUpdated();
    } catch { setMessage(`Termo aberto para impressão, mas a vistoria não foi marcada como “Termo gerado”. ${saveIt}`); }
    finally { setLoading(false); }
  };

  const signatureGateModal = signatureModal && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="signature-title">
      <div className="max-h-[calc(100dvh-2rem)] w-full max-w-2xl overflow-y-auto rounded-lg border bg-background p-6 shadow-xl">
        <h2 id="signature-title" className="text-lg font-bold">Assinatura obrigatória</h2>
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
          <Button variant="outline" onClick={() => { setSignature([]); setSignatureModal(null); setMessage('Nada foi gerado aqui. Abra a vistoria no aplicativo TCS e gere o documento lá.'); }}>Vou gerar no aplicativo</Button>
          <Button disabled={signature.length === 0} onClick={() => { const type = signatureModal; setSignatureModal(null); if (type === 'relatorio') void generatePreservedReport(); else void printTerm(); }}><PenLine />Assinar e gerar {titles[signatureModal].toLowerCase()}</Button>
        </div>
      </div>
    </div>
  );

  if (kind === 'laudo') return <DocumentCard title="Laudo técnico" available={available} description={inspection.documents.laudo ? 'Último PDF enviado pelo aplicativo. O link de acesso é temporário. Confira abaixo se a versão é preliminar ou final.' : 'O laudo técnico é gerado no aplicativo: abra a vistoria e toque em “Laudo técnico”. Por aqui você pode gerar o relatório de vistoria.'}>
    <div className="flex flex-wrap gap-2">
      {inspection.documents.laudo ? <>
        <Button disabled={loading} onClick={() => void viewResource('view')}><Eye />{loading ? 'Autorizando…' : 'Ver laudo'}</Button>
        <Button disabled={loading} variant="outline" onClick={() => void viewResource('download')}><Download />Baixar PDF</Button>
      </> : <Button asChild variant="outline"><Link to={`/app/protocolos/${inspection.id}/relatorio`}>Ir para o relatório de vistoria</Link></Button>}
    </div>
    {resources[0] && <SignedFileLink className="mt-4 inline-flex text-sm font-medium text-primary underline" href={resources[0].url}><ExternalLink className="mr-1 h-4 w-4" />Abrir link autorizado</SignedFileLink>}
    {message && <Message {...message} />}
    <IssuedVersions inspectionId={inspection.id} currentTechnician={savedTechnician} types={['technical_report', 'report']} />
  </DocumentCard>;
  if (kind === 'fotos') return <DocumentCard title="Evidências fotográficas" available={available} description="Fotos acessadas por links temporários; elas não ficam públicas no Console."><InspectionMediaPanel inspectionId={inspection.id} mediaStatus={inspection.mediaStatus} photoPaths={inspection.photoPaths} onUpdated={onUpdated} /><Button className="mt-4" disabled={!available || loading} onClick={() => void viewResource()}><Image />{loading ? 'Abrindo…' : 'Visualizar fotos'}</Button>{resources.length > 0 && <div className="mt-5 grid gap-3 sm:grid-cols-2">{resources.map((item, index) => <SignedFileLink key={item.url} href={item.url} className="overflow-hidden rounded-xl border bg-muted"><img src={item.url} alt={`Foto registrada ${index + 1}`} className="h-60 w-full object-cover" /><span className="flex items-center gap-2 p-3 text-sm font-medium">Foto {index + 1}<ExternalLink className="h-4 w-4" /></span></SignedFileLink>)}</div>}{message && <Message {...message} />}</DocumentCard>;
  if (kind === 'relatorio' && snapshotLookup.isLoading) return <p className="text-sm text-muted-foreground" role="status">Carregando documento…</p>;
  if (kind === 'relatorio' && snapshotLookup.isError) return <BlockError message="Não foi possível identificar o modelo desta vistoria." onRetry={() => void snapshotLookup.refetch()} busy={snapshotLookup.isFetching} />;
  if (kind === 'relatorio' && reportFromAppOnly) return <AppIssuedReport inspection={inspection} available={available} />;
  if (kind === 'relatorio') return <>
    <DocumentCard title="Relatório de vistoria" available={available} description="Confira os dados, escolha o tipo e gere o PDF. Cada geração cria uma nova versão; as anteriores não mudam.">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,.72fr)]">
        <div className="min-w-0 space-y-8">
          <FormBlock step={1} title="Quem fez e quem pediu">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField id="technician-name" label="Técnico responsável" required maxLength={120} value={techName} onChange={setTechName} error={technicianError}
                description={otherTechnician ? `Registrada por ${inspection.agentName ?? 'outra conta'}. O documento sai com o nome de ${techName.trim()} e a linha de assinatura em branco.` : 'Troque o nome se outra pessoa fez a vistoria. Vale para o aplicativo e o site.'} />
              <TextField id="technician-role" label="Cargo / função" maxLength={120} value={techRole} onChange={setTechRole} placeholder="Ex.: Engenheiro civil"
                description={`Sai abaixo do nome na assinatura. Em branco, sai “${REPORT_DEFAULT_ROLE}”.`} />
            </div>
            {technicianChanged && <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 p-3">
              <p className="min-w-0 flex-1 basis-52 text-xs leading-5 text-muted-foreground">Técnico ou cargo alterado. A troca é salva ao gerar o PDF, ou agora, sem gerar.</p>
              <Button size="sm" variant="secondary" disabled={loading || Boolean(technicianError)} onClick={() => void saveTechnician()}>Salvar técnico</Button>
            </div>}
            <TextField id="requester-name" label="Solicitante" maxLength={200} value={requesterName} onChange={setRequesterName} placeholder="Nome de quem pediu a vistoria"
              description="No PDF aparece como “Responsável pelo imóvel”. Em branco, sai um traço." />
          </FormBlock>
          <FormBlock step={2} title="O que vai escrito">
            <NotesField value={reportNotes} onChange={setReportNotes} />
            <LegalBasisField value={baseLegal} standard={BASE_LEGAL_PADRAO} onChange={setBaseLegal} />
          </FormBlock>
        </div>
        <FormBlock step={3} title="Confira o que sai no documento">
          <DocumentSummary risk={inspection.risk} rows={[
            { label: 'Protocolo', value: inspection.protocol },
            { label: 'Data da vistoria', value: formatDate(inspection.occurredAt) },
            { label: 'Técnico responsável', value: technicianError ? null : techName.trim(), empty: technicianError ? 'Falta preencher' : 'Não informado', note: otherTechnician ? 'Assinatura em branco' : undefined },
            { label: 'Cargo / função', value: techRole.trim(), empty: REPORT_DEFAULT_ROLE, note: techRole.trim() ? undefined : 'Padrão, porque o campo está vazio' },
            { label: 'Solicitante', value: requesterName.trim() },
            { label: 'Observações', value: reportNotes.trim() && 'Incluídas', empty: 'Nenhuma' },
            { label: 'Base legal', value: isDefaultLegalBasis(baseLegal, BASE_LEGAL_PADRAO) ? 'Texto padrão' : 'Texto editado' },
          ]} />
        </FormBlock>
      </div>
      <FormBlock step={4} title="Tipo e PDF" className="mt-8 border-t pt-6">
        <div className="space-y-2 text-sm">
          <label className="block font-semibold" htmlFor="issuance-status">Tipo de emissão</label>
          <select id="issuance-status" aria-describedby="issuance-help" className="h-[30px] w-full min-w-0 rounded-[7px] border-[0.5px] border-input bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25 max-lg:h-11 sm:max-w-sm" value={effectiveIssuance} onChange={e => setIssuance(e.target.value as 'preliminary' | 'final')}>
            <option value="preliminary">Versão preliminar</option>
            <option value="final" disabled={Boolean(finalBlocked)}>Final — assinada por quem registrou</option>
          </select>
          <p id="issuance-help" className="text-muted-foreground">{effectiveIssuance === 'final'
            ? 'Sai com a sua assinatura e passa a ser a versão que vale.'
            : `Sai sem assinatura e com o aviso “versão preliminar” no PDF.${finalBlocked ? ` A final está bloqueada: ${finalBlocked}.` : ''}`}</p>
          <p className="text-muted-foreground">{inspectionMediaLabel(media)}</p>
          {report && issuanceLabel(report) === 'Final' && effectiveIssuance === 'preliminary' && <p>Já existe a versão {report.document_version} final. Uma preliminar não a substitui.</p>}
          {effectiveIssuance === 'final' && <SignatureStatus count={signature.length} onClear={() => setSignature([])} />}
        </div>
        {rules.report
          ? <GenerateAction disabled={loading || loadingRules} missing={technicianError ? [techName.trim() ? 'o nome completo do técnico responsável' : 'o nome do técnico responsável'] : []} onClick={requestReport}><Printer />{loading ? 'Gerando PDF…' : effectiveIssuance === 'final' ? 'Gerar versão final em PDF' : 'Gerar versão preliminar em PDF'}</GenerateAction>
          : <Message text={MODELO_DESATIVADO} done={false} />}
      </FormBlock>
      {message && <Message {...message} />}
      <IssuedVersions inspectionId={inspection.id} currentTechnician={savedTechnician} types={['report', 'technical_report']} justIssued={justIssued} />
    </DocumentCard>
    {signatureGateModal}
  </>;
  const mayGenerateTerm = ['r3', 'r4'].includes((inspection.risk ?? '').toLowerCase());
  return <>
    <DocumentCard title="Termo de Interdição" available={available} description={!rules.term ? MODELO_DESATIVADO : mayGenerateTerm ? 'Preencha os dados do notificado, assine e salve o PDF na janela de impressão.' : 'O Termo de Interdição só pode ser emitido para vistorias classificadas como R3 ou R4.'}>
      {mayGenerateTerm && rules.term && (termBlocked
        ? <p className="rounded-xl border p-4 text-sm" role="note">{termBlocked}</p>
        : <>
          <p className="mb-5 rounded-xl border p-4 text-sm" role="note">O site não guarda cópia deste Termo e não coleta a ciência dele. Para guardar no sistema e colher a ciência do morador, gere o Termo pelo aplicativo.</p>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,.72fr)]">
            <div className="min-w-0 space-y-8">
              <FormBlock step={1} title="Quem está sendo notificado">
                <TextField id="term-name" label="Nome do notificado" required value={term.name} onChange={(name) => setTerm({ ...term, name })} error={term.name.trim() ? null : 'Informe o nome do notificado.'} />
                <div className="grid gap-4 sm:grid-cols-2">
                  {rules.requireCpf && <TextField id="term-cpf" label="CPF" required inputMode="numeric" value={term.cpf} onChange={(cpf) => setTerm({ ...term, cpf })} error={cpfError} />}
                  <TextField id="term-phone" label="Telefone" type="tel" value={term.phone} onChange={(phone) => setTerm({ ...term, phone })} />
                </div>
              </FormBlock>
              <FormBlock step={2} title="Endereço do notificado">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField id="term-street" label="Rua" value={term.street} onChange={(street) => setTerm({ ...term, street })} />
                  <TextField id="term-number" label="Número" value={term.number} onChange={(number) => setTerm({ ...term, number })} />
                  <TextField id="term-complement" label="Complemento" value={term.complement} onChange={(complement) => setTerm({ ...term, complement })} />
                  <TextField id="term-district" label="Bairro" value={term.district} onChange={(district) => setTerm({ ...term, district })} />
                  <TextField id="term-city" label="Cidade" value={term.city} onChange={(city) => setTerm({ ...term, city })} />
                </div>
                <p className="text-xs leading-5 text-muted-foreground">Telefone e endereço são opcionais: em branco, sai um traço no documento.</p>
              </FormBlock>
            </div>
            <FormBlock step={3} title="Confira o que sai no documento">
              <DocumentSummary risk={inspection.risk} rows={[
                { label: 'Protocolo', value: inspection.protocol },
                { label: 'Data da vistoria', value: formatDate(inspection.occurredAt) },
                { label: 'Notificado', value: term.name.trim(), empty: 'Falta preencher' },
                ...(rules.requireCpf ? [{ label: 'CPF', value: term.cpf.trim(), empty: 'Falta preencher' }] : []),
                { label: 'Endereço', value: [term.street, term.number, term.complement, term.district, term.city].map(part => part.trim()).filter(Boolean).join(', ') },
                { label: 'Técnico responsável', value: techName.trim() || inspection.agentName, empty: 'Não informado', note: otherTechnician ? 'Assinatura em branco' : undefined },
                { label: 'Cargo / função', value: techRole.trim(), empty: TERM_DEFAULT_ROLE },
              ]} />
              <p className="text-xs leading-5 text-muted-foreground">Técnico e cargo são trocados na tela do <Link className="underline" to={`/app/protocolos/${inspection.id}/relatorio`}>Relatório de vistoria</Link>.</p>
            </FormBlock>
          </div>
          <FormBlock step={4} title="Assinatura e PDF" className="mt-8 border-t pt-6">
            {otherTechnician
              ? <p className="text-sm text-muted-foreground">O Termo sai com o nome de {techName.trim()} e a linha de assinatura em branco.</p>
              : <SignatureStatus count={signature.length} onClear={() => setSignature([])} />}
            <GenerateAction disabled={loading || loadingRules} missing={termMissing} onClick={requestTerm}><Printer />Gerar Termo e abrir impressão</GenerateAction>
          </FormBlock>
        </>)}
      {message && <Message {...message} />}
      <IssuedVersions inspectionId={inspection.id} currentTechnician={savedTechnician} types={['interdiction_term']} />
    </DocumentCard>
    {signatureGateModal}
  </>;
}

/** Só abre o que o aplicativo já emitiu; o Console não gera PDF para este modelo. */
function AppIssuedReport({ inspection, available }: { inspection: Inspection; available: boolean }) {
  return <DocumentCard title="Relatório de vistoria" available={available} description="Gere este documento pelo aplicativo: o site ainda não monta o modelo Vistoria Geral.">
    <IssuedVersions inspectionId={inspection.id} currentTechnician={inspection.technician?.name ?? inspection.agentName} types={['report', 'technical_report']} openSuperseded emptyText="O aplicativo ainda não enviou nenhuma versão deste relatório." />
    {inspection.documents.laudo && <Button asChild className="mt-4" variant="outline"><Link to={`/app/protocolos/${inspection.id}/laudo`}>Abrir o laudo emitido</Link></Button>}
  </DocumentCard>;
}

function SignatureStatus({ count, onClear }: { count: number; onClear: () => void }) {
  return <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 p-4">
    <PenLine className="h-4 w-4 text-primary" aria-hidden="true" />
    <p className="flex-1 text-sm"><span className="font-semibold">{count ? 'Assinatura pronta' : 'Falta assinar'}</span><span className="text-muted-foreground">{count ? ' — entra no próximo PDF gerado nesta tela.' : ' — o quadro de assinatura abre ao gerar.'}</span></p>
    {count > 0 && <Button variant="outline" onClick={onClear}>Limpar assinatura</Button>}
  </div>;
}

function DocumentCard({ title, available, description, children }: { title: string; available: boolean; description: string; children: ReactNode }) { return <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle className="flex items-center gap-2"><FileCheck2 className="h-5 w-5 text-primary" />{title}</CardTitle><Badge variant={available ? 'success' : 'secondary'}>{available ? 'Disponível' : 'Não gerado'}</Badge></div><p className="text-sm leading-6 text-muted-foreground">{description}</p></CardHeader><CardContent>{children}</CardContent></Card>; }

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
function Message({ text, done }: { text: string; done: boolean }) {
  const Icon = done ? CircleCheck : ShieldAlert;
  return <Alert className="mt-5" role={done ? 'status' : 'alert'}><Icon className="h-4 w-4" aria-hidden="true" /><AlertTitle>{done ? 'Pronto' : 'Atenção'}</AlertTitle><AlertDescription>{text}</AlertDescription></Alert>;
}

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
function formatDate(value: string | null) { if (!value) return 'Data não informada'; const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Data não informada' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); }
