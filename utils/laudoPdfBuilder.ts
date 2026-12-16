/**
 * utils/laudoPdfBuilder.ts
 * Gerador único de HTML para PDF de laudo técnico de vistoria.
 * Substitui as 3 implementações inline em resultado.tsx, laudo.tsx e relatorio.tsx.
 */

import { photoUrlToEvidence, PhotoEvidence } from './photoToBase64';
import { escapeHtml, formatarDataHora } from './htmlUtils';
import { protocolDisplay } from './protocoloDisplay';
import { formatGeoForDocument } from '../supabase/functions/_shared/exifGps';
import {
  CalculoRiscoSnapshot,
  formatarPontuacaoRisco,
  normalizarNivelRisco,
  parseCalculoRiscoSnapshot,
  resolverApresentacaoRisco,
} from './riscoUtils';
import { DEFESA_CIVIL_LOGO_BASE64 } from '../supabase/functions/_shared/defesaCivilLogo';
import {
  buildPdfBaseCss,
  humanizePdfFieldKey,
  PDF_COLORS,
  PDF_DESIGN_LABEL,
  PDF_RISK_COLORS,
} from '../supabase/functions/_shared/pdfDesignSystem';
import {
  ASSETS,
  calcularRaioAlvoArvore,
  classificacaoEhDoVistoriador,
  flattenPerguntas,
  getObservacaoCondicionalRiscoKey,
  getPerguntaIdFromObservacaoCondicionalRiscoKey,
  PerguntaModel,
} from './formulariosAssets';
import { SignatureStroke } from '../types/documentAcknowledgement';
import { signaturePath } from './signatureCurve';
import { buildVistoriaGeralHtml } from './laudoVistoriaGeral';
import type { FuncaoAssinante } from './assinantesVistoria';
import type { DocumentIdentity } from './documentIdentity';
import { referenciaDoLocal } from './localVistoria';

/** Texto padrão da Base Legal do relatório (editável por emissão no Console). */
export const BASE_LEGAL_PADRAO =
  'Este relatório técnico foi elaborado em conformidade com a Lei Federal ' +
  'nº 12.608/2012, que institui a Política Nacional de Proteção e Defesa ' +
  'Civil, e com a Lei Federal nº 10.257/2001, denominada Estatuto da Cidade. ' +
  'Esses dispositivos estabelecem diretrizes para a prevenção de desastres e a proteção da vida.';

export interface LaudoData {
  id: string;
  protocolo?: string;
  nivelRisco: string;
  pontuacaoTotal: number;
  endereco: string;
  municipio: string;
  dataVistoria: string | null;
  agenteNome: string;
  formularioId?: string;
  respostasJson?: string;
  calculoRisco?: CalculoRiscoSnapshot | string | null;
  foto_url?: string | null;
  fotosUrls?: string[] | null;
  // Mantido no contrato de entrada para compatibilidade com snapshots antigos.
  // A conduta não é mais exibida no PDF de vistoria.
  condutaRecomendada?: string;
  observacoesTecnicas?: string;
  documentStatus?: 'preliminary' | 'final';
  mediaCompleteness?: { expected_count: number | null; available_count: number; pending_count: number | null };
  mediaWaiverReason?: string;
  mediaRevision?: number | null;
  /** Base Legal exibida no rodapé do relatório; usa o texto padrão quando vazia. */
  baseLegal?: string;
  cargo?: string;
  bairro?: string;
  responsavelNome?: string;
  modoTreinamento?: boolean;
  /**
   * Modelo visual do relatório. 'classico' preserva o painel colorido por risco;
   * os demais são layouts neutros aprovados na revisão visual de set/2026.
   * Ausente = 'classico' (mantém o comportamento atual do painel web).
   */
  layout?: LaudoLayout;
  /** Traço coletado no momento da emissão, incorporado à versão imutável do PDF. */
  agentSignatureStrokes?: SignatureStroke[] | null;
  /** Imagem de assinatura escolhida pelo agente, incorporada somente na emissão atual. */
  agentSignatureImageBase64?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** Só a Vistoria Geral: quem traçou a assinatura e em que função. Sem os dois, as linhas saem em branco. */
  assinanteNome?: string;
  assinanteFuncao?: FuncaoAssinante;
  /** Só a Vistoria Geral: CREA conferido por quem assina como engenheiro. */
  assinanteCrea?: string;
  /** Só a Vistoria Geral: impressão sem rodapé por página (iOS). */
  rodapeNoTexto?: boolean;
  /** Só a Vistoria Geral: cabeçalho institucional já resolvido. */
  identidade?: DocumentIdentity | null;
}

/** Modelos de relatório disponíveis para o agente escolher ao gerar o PDF. */
export type LaudoLayout = 'classico' | 'oficio' | 'ficha' | 'resumo';

export const LAUDO_LAYOUTS: { id: LaudoLayout; titulo: string; descricao: string }[] = [
  { id: 'classico', titulo: 'Clássico', descricao: 'Painel colorido na cor do risco' },
  { id: 'ficha', titulo: 'Ficha técnica', descricao: 'Bloco azul com classificação em destaque lateral' },
  { id: 'oficio', titulo: 'Ofício', descricao: 'Documento formal, classificação em linha de tabela' },
  { id: 'resumo', titulo: 'Resumo executivo', descricao: 'Quadro-resumo 2×2 no topo da página' },
];

const LAUDO_LAYOUT_IDS: LaudoLayout[] = ['classico', 'oficio', 'ficha', 'resumo'];

/** Dados extras para o Termo de Interdição (R3/R4) */
export interface TermoInterdicaoData {
  nomeNotificado: string;
  cpfNotificado: string;
  enderecoRua: string;
  enderecoNumero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  telefone: string;
}

/**
 * Formata data ISO para formato extenso brasileiro.
 * Ex: "02 de abril de 2026"
 */
function dataExtenso(iso: string | null | undefined): string {
  if (!iso) return '-';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  } catch {
    return '-';
  }
}

/**
 * Linha de proveniência impressa sob cada foto do registro fotográfico.
 *
 * Sem convênio com o órgão municipal, a sustentação do registro depende da
 * própria evidência: por isso o documento informa as coordenadas, o instante
 * e o hash do arquivo — todos lidos do próprio JPEG, verificáveis por
 * qualquer auditor com `exiftool` e `sha256sum`, sem depender do TCS.
 */
function formatarProveniencia(evidencia: PhotoEvidence): string {
  const geo = formatGeoForDocument(evidencia.geo);
  const hashCurto = evidencia.hash.slice(0, 16);
  if (!geo) {
    return `
      <div class="photo-provenance">
        <div>Foto sem georreferência — captura sem sinal de GPS.</div>
        <div class="photo-hash">SHA-256 ${escapeHtml(hashCurto)}…</div>
      </div>`;
  }
  return `
    <div class="photo-provenance">
      <div>${escapeHtml(geo)}</div>
      <div class="photo-hash">SHA-256 ${escapeHtml(hashCurto)}…</div>
    </div>`;
}

function signatureSvg(strokes: SignatureStroke[] | null | undefined): string {
  if (!strokes?.length) return '';
  const paths = strokes.map(stroke => {
    const points = (stroke.points || [])
      .filter(point => Number.isFinite(point.x) && Number.isFinite(point.y))
      .map(point => ({ x: Math.max(0, Math.min(1, point.x)), y: Math.max(0, Math.min(1, point.y)) }));
    return points.length ? `<path d="${signaturePath(points, 600, 180)}" fill="none" stroke="${PDF_COLORS.navy}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />` : '';
  }).join('');
  if (!paths) return '';
  return `<svg viewBox="0 0 600 180" role="img" aria-label="Assinatura manuscrita do agente" style="display:block;width:100%;height:72px">${paths}</svg>`;
}

function agentSignatureMarkup(dados: Pick<LaudoData, 'agentSignatureStrokes' | 'agentSignatureImageBase64'>): string {
  if (dados.agentSignatureImageBase64 && /^data:image\/(?:png|jpe?g|webp);base64,/i.test(dados.agentSignatureImageBase64)) {
    return `<img src="${dados.agentSignatureImageBase64}" alt="Assinatura do agente" style="display:block;max-width:100%;width:280px;height:72px;margin:0 auto;object-fit:contain" />`;
  }
  return signatureSvg(dados.agentSignatureStrokes);
}

/**
 * Gera o HTML do TERMO DE INTERDIÇÃO — somente para R3/R4.
 * Segue o modelo oficial do Laudo.docx com {{DATA_EXTENSO}}, {{Cidade}} e {{ANO}}.
 */
export function buildTermoInterdicaoHtml(
  laudo: LaudoData,
  notificado: TermoInterdicaoData,
): string {
  const oficial = protocolDisplay(laudo.protocolo);
  const protocolo = escapeHtml(oficial.value);
  const numeroDoTermo = oficial.isOfficial ? `Nº ${protocolo}` : protocolo;
  const relatorioCitado = oficial.isOfficial
    ? `nº <strong>${protocolo}</strong>`
    : `(<strong>${protocolo}</strong>)`;
  const rodapeProtocolo = oficial.isOfficial ? `Protocolo ${protocolo}` : protocolo;
  const dataExt = dataExtenso(laudo.dataVistoria);
  const cidade = notificado.cidade || laudo.municipio || '-';
  const calculo = parseCalculoRiscoSnapshot(laudo.calculoRisco);
  const nivel = normalizarNivelRisco(laudo.nivelRisco || calculo?.nivelRisco, 'r1');
  const trainingNotice = laudo.modoTreinamento
    ? `<div class="training-notice">MODO DE TESTE - documento sem validade operacional</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
  ${buildPdfBaseCss()}
  .doc-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 2px solid ${PDF_COLORS.navy};
    padding-bottom: 14px;
    margin-bottom: 22px;
  }
  .training-notice {
    border: 1px solid ${PDF_COLORS.warning};
    background: ${PDF_COLORS.warningSoft};
    color: ${PDF_COLORS.warning};
    border-radius: 6px;
    padding: 8px 12px;
    margin-bottom: 14px;
    font-size: 9px;
    font-weight: bold;
    text-align: center;
    text-transform: uppercase;
    letter-spacing: 0.7px;
  }
  .doc-header-logo img {
    height: 54px;
    width: auto;
    display: block;
  }
  .doc-header-text {
    text-align: right;
  }
  .doc-title {
    font-size: 17px;
    font-weight: bold;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: ${PDF_COLORS.navy};
    margin-bottom: 4px;
  }
  .doc-number {
    font-size: 10px;
    color: ${PDF_COLORS.muted};
    font-weight: bold;
  }
  .preambulo {
    text-align: justify;
    margin-bottom: 20px;
    font-size: 10.5pt;
    line-height: 1.65;
  }
  .section-title {
    font-size: 9px;
    font-weight: bold;
    text-transform: uppercase;
    letter-spacing: 0.9px;
    color: ${PDF_COLORS.navy};
    border-bottom: 1px solid ${PDF_COLORS.line};
    padding-bottom: 5px;
    margin-bottom: 10px;
    margin-top: 20px;
  }
  .field-grid {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 16px;
    border: 1px solid ${PDF_COLORS.line};
  }
  .field-grid td {
    padding: 7px 9px;
    border: 1px solid ${PDF_COLORS.lineSoft};
    font-size: 9.5pt;
    vertical-align: top;
  }
  .field-grid .field-label {
    font-weight: bold;
    width: 118px;
    background: ${PDF_COLORS.surface};
    color: ${PDF_COLORS.muted};
    font-size: 8.5pt;
    text-transform: uppercase;
    letter-spacing: 0.3px;
  }
  .motivo {
    text-align: justify;
    line-height: 1.65;
    margin-top: 12px;
    font-size: 10.5pt;
  }
  .motivo strong {
    font-weight: bold;
    text-transform: uppercase;
  }
  .lei {
    margin-top: 14px;
    padding: 11px 13px;
    font-size: 8.8pt;
    color: ${PDF_COLORS.text};
    border: 1px solid ${PDF_COLORS.lineSoft};
    border-left: 3px solid ${PDF_COLORS.blue};
    background: ${PDF_COLORS.surface};
    line-height: 1.55;
  }
  .assinatura-section {
    margin-top: 48px;
    text-align: center;
    page-break-inside: avoid;
  }
  .assinatura-linha {
    border-top: 1px solid ${PDF_COLORS.navy};
    width: 280px;
    margin: 0 auto 8px;
  }
  .assinatura-ink { width: 280px; min-height: 72px; margin: 0 auto -4px; }
  .assinatura-nome {
    font-size: 10pt;
    font-weight: bold;
    color: ${PDF_COLORS.navy};
  }
  .assinatura-cargo {
    font-size: 8.5pt;
    color: ${PDF_COLORS.muted};
  }
</style>
</head>
<body>
  ${trainingNotice}

  <div class="doc-header">
    <div class="doc-header-logo">
      <img src="${DEFESA_CIVIL_LOGO_BASE64}" alt="Defesa Civil Municipal" />
    </div>
    <div class="doc-header-text">
      <div class="doc-title">Termo de Interdição</div>
      <div class="doc-number">${numeroDoTermo}</div>
    </div>
  </div>

  <div class="preambulo">
    Vistoria realizada em dia <strong>${escapeHtml(dataExt)}</strong>,
    equipe de Proteção e Defesa Civil de <strong>${escapeHtml(cidade)}</strong>,
    relacionado com o Relatório de Vistoria ${relatorioCitado}.
  </div>

  <div class="section-title">Identificação do Notificado</div>
  <table class="field-grid">
    <tr>
      <td class="field-label">Nome</td>
      <td colspan="3">${escapeHtml(notificado.nomeNotificado || '-')}</td>
    </tr>
    ${notificado.cpfNotificado ? `<tr>
      <td class="field-label">CPF</td>
      <td colspan="3">${escapeHtml(notificado.cpfNotificado)}</td>
    </tr>` : ''}
    <tr>
      <td class="field-label">Endereço</td>
      <td>R: ${escapeHtml(notificado.enderecoRua || '-')}</td>
      <td class="field-label" style="width:50px">Nº</td>
      <td style="width:80px">${escapeHtml(notificado.enderecoNumero || '-')}</td>
    </tr>
    <tr>
      <td class="field-label">Complemento</td>
      <td>${escapeHtml(notificado.complemento || '-')}</td>
      <td class="field-label">Bairro</td>
      <td>${escapeHtml(notificado.bairro || '-')}</td>
    </tr>
    <tr>
      <td class="field-label">Cidade</td>
      <td>${escapeHtml(cidade)}</td>
      <td class="field-label">Contato</td>
      <td>${escapeHtml(notificado.telefone || '-')}</td>
    </tr>
  </table>

  <div class="section-title">Motivo da Interdição</div>

  <div class="motivo">
    Em decorrência das anomalias constatadas na edificação/solo pelo vistoriador de
    Proteção e Defesa Civil e relatadas no relatório de vistoria
    ${relatorioCitado}, fica <strong>INTERDITADO</strong>,
    ${nivel === 'r4'
      ? 'as manifestações patológicas comprometem gravemente o desempenho da construção e representam risco iminente à vida de seus moradores/usuários.'
      : 'manifestações patológicas comprometem o desempenho da construção e colocam em risco à vida de seus moradores/usuários.'}
    O notificado deve providenciar a remoção imediata de todos os moradores e seus usuários,
    devendo a edificação permanecer <strong>INTERDITADA</strong> até que as condições de
    segurança e habitabilidade sejam restabelecidas.
  </div>

  <div class="lei">
    O vistoriador atesta que a presente interdição obedece criteriosamente aos princípios da
    <strong>Lei Federal Nº 12.608, de 10 de abril de 2012</strong>, que aduz no Art.2º a seguinte redação:<br/>
    <em>Art. 2º É dever da União, dos Estados, do Distrito Federal e dos Municípios adotar as medidas
    necessárias à redução dos riscos de desastre.</em><br/>
    <em>§ 2º A incerteza quanto ao risco de desastre não constituirá óbice para a adoção das medidas
    preventivas e mitigadoras da situação de risco.</em>
  </div>

  <div class="assinatura-section">
    <div class="assinatura-ink">${agentSignatureMarkup(laudo)}</div>
    <div class="assinatura-linha"></div>
    <div class="assinatura-nome">${escapeHtml(laudo.agenteNome || '-')}</div>
    <div class="assinatura-cargo">${escapeHtml(laudo.cargo || 'Vistoriador de Proteção e Defesa Civil')}</div>
  </div>

  <div class="pdf-page-footer">
    <div class="pdf-page-footer-row">
      <span>Defesa Civil - Termo de Interdição - ${PDF_DESIGN_LABEL}</span>
      <span>${rodapeProtocolo}</span>
    </div>
  </div>

</body>
</html>`;
}


/**
 * Gera o HTML completo do RELATÓRIO DE VISTORIA para exportação via expo-print.
 * Formato profissional com cabeçalho institucional, tabela de dados estruturada,
 * data por extenso, itens de resposta numerados e seção de assinatura formal.
 */
export async function buildLaudoHtml(dados: LaudoData): Promise<string> {
  const calculo = parseCalculoRiscoSnapshot(dados.calculoRisco);
  const nivel = normalizarNivelRisco(dados.nivelRisco || calculo?.nivelRisco, 'r1');
  const pontuacaoTotal = calculo?.pontuacaoTotal ?? dados.pontuacaoTotal ?? 0;
  // Formulários publicados no servidor têm UUID; o código de sistema (que vem
  // no snapshot do cálculo) reencontra o modelo nativo e a metodologia dele.
  const formRef = (dados.formularioId && ASSETS[dados.formularioId] ? dados.formularioId : undefined)
    || (calculo?.formularioSystemCode && ASSETS[calculo.formularioSystemCode] ? calculo.formularioSystemCode : undefined)
    || dados.formularioId;
  const apresentacao = resolverApresentacaoRisco({
    formularioId: formRef,
    pontuacao: pontuacaoTotal,
    nivelRisco: nivel,
    calculoRisco: calculo,
  });
  const isAvaliacaoArvore = formRef === 'avaliacao_arvore_cbmmg_v1';
  const riskColorKey = apresentacao.codigo === 'risco_iminente'
    ? 'iminente'
    : apresentacao.codigo === 'nao_iminente'
      ? 'nao_iminente'
      : nivel;
  const cor = PDF_RISK_COLORS[riskColorKey];
  const label = apresentacao.label;
  const data = formatarDataHora(dados.dataVistoria);
  const oficial = protocolDisplay(dados.protocolo);
  // "protocolo" vai em células já rotuladas; "protocoloRotulo" em texto corrido.
  const protocolo = oficial.isOfficial ? oficial.value : 'Pendente de sincronização';
  const protocoloRotulo = oficial.isOfficial ? `Protocolo ${oficial.value}` : oficial.value;
  const agravantes = calculo?.agravantes || [];
  const regrasCondicionais = calculo?.regrasCondicionais || [];
  const agravantesHtml = agravantes.length
    ? `<div class="risk-aggravants">
        <div class="risk-aggravants-title">Agravante aplicado</div>
        ${agravantes.map(agravante => `
          <div class="risk-aggravant-item">
            <strong>${escapeHtml(agravante.label)}</strong><br/>
            ${escapeHtml(agravante.descricao)}
          </div>
        `).join('')}
      </div>`
    : '';
  const regrasCondicionaisHtml = regrasCondicionais.length
    ? `<div class="risk-rules">
        <div class="risk-rules-title">Regra técnica aplicada</div>
        ${regrasCondicionais.map(regra => `
          <div class="risk-rule-item">
            <strong>${escapeHtml(regra.label)}</strong><br/>
            <span>${escapeHtml(regra.descricao)}</span><br/>
            <span><strong>Resposta do agente:</strong> ${escapeHtml(regra.resposta)}</span><br/>
            <span><strong>Efeito no cálculo:</strong> ${escapeHtml(regra.efeito)}</span>
            ${regra.justificativa ? `<div class="risk-rule-justification"><strong>Justificativa técnica:</strong> ${escapeHtml(regra.justificativa)}</div>` : ''}
          </div>
        `).join('')}
      </div>`
    : '';
  const trainingNotice = dados.modoTreinamento
    ? `<div class="training-notice">MODO DE TESTE - documento sem validade operacional</div>`
    : '';

  // O schema form mapeia os IDs para textos ricos
  let schemaForm = null;
  let perguntasFlat: PerguntaModel[] = [];
  if (formRef && ASSETS[formRef]) {
    schemaForm = ASSETS[formRef];
    perguntasFlat = flattenPerguntas(schemaForm);
  }
  let respostasObjeto: Record<string, unknown> = {};
  try {
    respostasObjeto = typeof dados.respostasJson === 'string'
      ? JSON.parse(dados.respostasJson || '{}')
      : (dados.respostasJson || {}) as Record<string, unknown>;
  } catch { /* respostas inválidas */ }

  // Gerar tabela de respostas mapeadas
  let respostasHtml = '';
  let itemCount = 0;
  if (calculo?.itens?.length && !isAvaliacaoArvore) {
    const itensPorPerguntaId = new Map(calculo.itens.map(item => [item.perguntaId, item]));
    const perguntaIdsDoSchema = new Set(perguntasFlat.map(pergunta => pergunta.id));
    const itensParaExibir: Array<{ pergunta: string; resposta: string; pesoRisco: number; observacao?: string }> = [];

    for (const pergunta of perguntasFlat) {
      if (pergunta.tipo === 'foto') continue;

      const valor = respostasObjeto[pergunta.id];
      const itemCalculado = itensPorPerguntaId.get(pergunta.id);
      const possuiValor = valor !== undefined && valor !== null && String(valor).trim() !== '';
      if (!possuiValor && !itemCalculado) continue;

      let resposta = itemCalculado?.resposta || '';
      let pesoRisco = itemCalculado?.pesoRisco ?? 0;
      let observacao = itemCalculado?.observacao;

      if (!itemCalculado) {
        if (pergunta.tipo === 'cards' || pergunta.tipo === 'multipla_escolha') {
          const opcao = pergunta.opcoes.find(op => op.id === String(valor));
          resposta = opcao?.texto || String(valor);
          pesoRisco = Number(opcao?.pesoRisco ?? 0);
        } else {
          resposta = Array.isArray(valor) ? valor.join(', ') : String(valor);
          if (pergunta.unidade && pergunta.tipoEntrada === 'numero_decimal') {
            resposta = `${resposta} ${pergunta.unidade}`;
          }
        }
      }

      if (!observacao) {
        observacao = String(respostasObjeto[getObservacaoCondicionalRiscoKey(pergunta.id)] ?? '').trim() || undefined;
      }

      itensParaExibir.push({
        pergunta: pergunta.texto || pergunta.id,
        resposta,
        pesoRisco,
        observacao,
      });
    }

    for (const item of calculo.itens) {
      if (perguntaIdsDoSchema.has(item.perguntaId)) continue;
      itensParaExibir.push(item);
    }

    itemCount = itensParaExibir.length;
    respostasHtml = itensParaExibir.map((item, index) => {
      const pontuacaoDesc = item.pesoRisco > 0
        ? ` <span class="answer-score">(+${formatarPontuacaoRisco(item.pesoRisco)} pts)</span>`
        : '';
      const observacaoDesc = item.observacao
        ? `<div class="item-observation"><strong>Observação:</strong> ${escapeHtml(item.observacao)}</div>`
        : '';
      return `<tr><td class="td-param">${String(index + 1).padStart(2, '0')} - ${escapeHtml(item.pergunta)}</td><td class="td-resp">${escapeHtml(item.resposta)}${pontuacaoDesc}${observacaoDesc}</td></tr>`;
    }).join('');
  } else if (dados.respostasJson) {
    try {
      const respostas = respostasObjeto;

      respostasHtml = Object.entries(respostas as Record<string, unknown>)
        .map(([k, val]) => {
          // Remover campo foto das perguntas normais caso seja o "id"
          if (k.includes('foto')) return '';
          if (k.toLowerCase().includes('conduta_recomendada')) return '';
          if (k.toLowerCase().includes('formulario_utilizado')) return '';
          if (k.toLowerCase() === 'formularioid') return '';
          if (getPerguntaIdFromObservacaoCondicionalRiscoKey(k)) return '';

          itemCount++;
          let safeKey = escapeHtml(humanizePdfFieldKey(k));
          let safeVal = escapeHtml(Array.isArray(val) ? (val as string[]).join(', ') : String(val));
          let pontuacaoDesc = '';
          let observacaoDesc = '';

          // De-Para usando o Formulário JSON
          if (schemaForm) {
            const pDef = perguntasFlat.find((p: any) => p.id === k);
            if (pDef) {
              safeKey = escapeHtml(pDef.texto || safeKey);
              if (pDef.unidade && pDef.tipoEntrada === 'numero_decimal') {
                safeVal = `${safeVal} ${escapeHtml(pDef.unidade)}`;
              }
              if (pDef.tipo === 'cards' || pDef.tipo === 'multipla_escolha') {
                const opDef = pDef.opcoes?.find((o: any) => o.id === String(val));
                if (opDef) {
                  let vExtenso = escapeHtml(opDef.texto);
                  if (opDef.descricao) vExtenso += `<br/><span style="font-size: 10px; color: #64748B;">(${escapeHtml(opDef.descricao)})</span>`;
                  safeVal = vExtenso;
                  if (opDef.pesoRisco > 0) {
                      pontuacaoDesc = ` <span class="answer-score">(+${formatarPontuacaoRisco(opDef.pesoRisco)} pts)</span>`;
                  }
                  const observacaoKey = getObservacaoCondicionalRiscoKey(pDef.id);
                  const observacao = String((respostas as Record<string, unknown>)[observacaoKey] ?? '').trim();
                  if (observacao) {
                    observacaoDesc = `<div class="item-observation"><strong>Observação:</strong> ${escapeHtml(observacao)}</div>`;
                  }
                }
              }
            }
          }
          const raioDerivado = isAvaliacaoArvore && k === 'arv_altura_m'
            ? calcularRaioAlvoArvore(String(val))
            : null;
          const derivadoHtml = raioDerivado !== null
            ? `<div class="item-observation"><strong>Raio de referência dos alvos (altura × 1,5):</strong> ${formatarPontuacaoRisco(raioDerivado)} m</div>`
            : '';
          return `<tr><td class="td-param">${String(itemCount).padStart(2, '0')} - ${safeKey}</td><td class="td-resp">${safeVal}${pontuacaoDesc}${observacaoDesc}${derivadoHtml}</td></tr>`;
        }).join('');
    } catch { /* sem respostas */ }
  }

  // Tratamento de múltiplas imagens
  // Prioridade: fotosUrls[] > [foto_url] — deduplica por valor
  const urlsParaProcessar: string[] = [];
  if (dados.fotosUrls && dados.fotosUrls.length > 0) {
    dados.fotosUrls.forEach(u => u && urlsParaProcessar.push(u));
  }
  if (dados.foto_url && !urlsParaProcessar.includes(dados.foto_url)) {
    urlsParaProcessar.unshift(dados.foto_url);
  }
  if (isAvaliacaoArvore) {
    perguntasFlat.filter(p => p.tipo === 'foto').forEach(p => {
      const uri = String(respostasObjeto[p.id] || '');
      if (uri && !urlsParaProcessar.includes(uri)) urlsParaProcessar.push(uri);
    });
  }

  const evidencias = (await Promise.all(urlsParaProcessar.map(photoUrlToEvidence)))
    .filter((e): e is PhotoEvidence => e !== null);

  let imageHtml = '';
  if (evidencias.length > 0) {
    const isSingle = evidencias.length === 1;
    const fotosHtml = evidencias.map((evidencia, i) => `
      <div class="photo-card" style="${isSingle ? 'max-width:480px; margin:0 auto;' : ''}">
        <img src="${evidencia.dataUrl}" alt="Evidência ${i + 1}"/>
        <div style="font-size:9px; color:#64748B; text-align:center; padding:5px;">Evidência fotográfica ${i + 1}${isAvaliacaoArvore && i === 0 ? ' - visão geral da árvore' : isAvaliacaoArvore ? ' - defeito determinante' : ''}</div>
        ${formatarProveniencia(evidencia)}
      </div>`).join('');
    imageHtml = `
      <div class="section">
        <div class="section-title">Registro Fotográfico (${evidencias.length})</div>
        <div style="display:${isSingle ? 'block' : 'grid'}; ${isSingle ? '' : 'grid-template-columns: repeat(2, 1fr);'} gap:10px;">
          ${fotosHtml}
        </div>
      </div>`;
  }

  const obsHtml = dados.observacoesTecnicas
    ? `<div class="section">
        <div class="section-title">Observações Técnicas</div>
        <div class="obs-box pdf-preserve-lines">${escapeHtml(dados.observacoesTecnicas)}</div>
      </div>`
    : '';

  // Modelos com classificação do vistoriador têm documento próprio, sem pontuação.
  if (formRef && classificacaoEhDoVistoriador(formRef)) {
    const aviso = (conteudo: string) => `<div class="aviso">${conteudo}</div>`;
    const fotos = dados.mediaCompleteness;
    return buildVistoriaGeralHtml({
      respostas: respostasObjeto,
      data,
      protocoloRotulo,
      municipio: dados.municipio,
      atendente: dados.agenteNome,
      solicitante: dados.responsavelNome,
      // Sem rua, o local é a referência escrita pelo agente.
      local: referenciaDoLocal(respostasObjeto)
        || [dados.endereco, dados.bairro && !String(dados.endereco).includes(dados.bairro) ? dados.bairro : '']
          .filter(valor => String(valor ?? '').replace(/[\s,—-]/g, '')).join(' - '),
      rotuloLocal: referenciaDoLocal(respostasObjeto) ? 'Local' : 'Endereço',
      assinanteCrea: dados.assinanteCrea,
      rodapeNoTexto: dados.rodapeNoTexto,
      latitude: dados.latitude,
      longitude: dados.longitude,
      identidade: dados.identidade,
      assinanteNome: dados.assinanteNome,
      assinanteFuncao: dados.assinanteFuncao,
      cargo: dados.cargo,
      baseLegal: dados.baseLegal?.trim() === BASE_LEGAL_PADRAO ? '' : dados.baseLegal,
      observacoes: dados.observacoesTecnicas,
      avisosHtml: [
        dados.modoTreinamento ? aviso('MODO DE TESTE - documento sem validade operacional') : '',
        dados.documentStatus === 'preliminary' ? aviso(`<strong>VERSÃO PRELIMINAR</strong><br/>Este documento não representa uma emissão técnica final.${fotos ? `<br/>${fotos.expected_count === null ? `${fotos.available_count} foto(s) disponível(is); quantidade esperada não informada.` : `${fotos.available_count} de ${fotos.expected_count} fotos disponíveis; ${fotos.pending_count ?? 0} pendente(s).`}` : ''}`) : '',
        dados.mediaWaiverReason ? aviso(`<strong>Dispensa de evidências pendentes</strong><br/>${escapeHtml(dados.mediaWaiverReason)}`) : '',
      ].join(''),
      fotosHtml: imageHtml,
      assinaturaHtml: agentSignatureMarkup(dados),
    });
  }

  const layout: LaudoLayout = LAUDO_LAYOUT_IDS.includes(dados.layout as LaudoLayout)
    ? (dados.layout as LaudoLayout)
    : 'classico';
  const isClassico = layout === 'classico';

  // Cor de fundo suave para o painel de risco (apenas layout clássico)
  const corBg = apresentacao.codigo === 'nao_iminente' || nivel === 'r1'
    ? PDF_COLORS.successSoft
    : nivel === 'r2'
      ? PDF_COLORS.warningSoft
      : PDF_COLORS.dangerSoft;
  const corBorder = PDF_COLORS.line;
  const riskDetailsHtml = agravantesHtml || regrasCondicionaisHtml
    ? `<div class="risk-details${isClassico ? '' : ' neutral'}">${agravantesHtml}${regrasCondicionaisHtml}</div>`
    : '';

  const classificacaoValor = isAvaliacaoArvore ? label : nivel.toUpperCase();
  const classificacaoLegenda = isAvaliacaoArvore ? 'Resultado CBMMG' : 'Classificação Técnica';
  const labelSuave = label ? label.charAt(0).toUpperCase() + label.slice(1).toLowerCase() : '';
  const classificacaoCompleta = isAvaliacaoArvore ? label : `${nivel.toUpperCase()} — ${labelSuave}`;
  const pontuacaoTxt = `${formatarPontuacaoRisco(pontuacaoTotal)} pontos`;
  const municipioTxt = dados.municipio || '-';
  const solicitanteTxt = dados.responsavelNome || '-';
  const logoImg = DEFESA_CIVIL_LOGO_BASE64;

  // ═══════════ CABEÇALHO + ÁREA DE CLASSIFICAÇÃO, por layout ═══════════
  let headerHtml = '';
  let dadosSectionHtml = '';
  let layoutCss = '';

  if (layout === 'oficio') {
    headerHtml = `
  <div class="lx-head">
    <img class="lx-head-logo" src="${logoImg}" alt="Defesa Civil" />
    <div class="lx-head-org">Defesa Civil${dados.municipio ? ` · ${escapeHtml(dados.municipio)}` : ''}</div>
    <div class="lx-head-title">Relatório Técnico de Vistoria</div>
    <div class="lx-head-proto">${escapeHtml(protocoloRotulo)} · ${escapeHtml(data)}</div>
  </div>
  ${riskDetailsHtml}`;
    dadosSectionHtml = `
  <div class="section">
    <div class="section-title">Identificação</div>
    <table class="data-table">
      <tr><td class="dt-label">Protocolo</td><td class="dt-value">${escapeHtml(protocolo)}</td></tr>
      <tr><td class="dt-label">Data e hora</td><td class="dt-value">${escapeHtml(data)}</td></tr>
      <tr><td class="dt-label">Município</td><td class="dt-value">${escapeHtml(municipioTxt)}</td></tr>
      <tr><td class="dt-label">Endereço</td><td class="dt-value">${escapeHtml(dados.endereco || '-')}</td></tr>
      <tr><td class="dt-label">Agente responsável</td><td class="dt-value">${escapeHtml(dados.agenteNome || '-')}</td></tr>
      <tr><td class="dt-label">Solicitante ou responsável</td><td class="dt-value">${escapeHtml(solicitanteTxt)}</td></tr>
      <tr><td class="dt-label">${classificacaoLegenda}</td><td class="dt-value"><strong>${escapeHtml(classificacaoCompleta)}</strong></td></tr>
      <tr><td class="dt-label">Pontuação apurada</td><td class="dt-value"><strong>${escapeHtml(pontuacaoTxt)}</strong></td></tr>
    </table>
  </div>`;
    layoutCss = `
  .lx-head { text-align: center; border-bottom: 3px double ${PDF_COLORS.navy}; padding-bottom: 14px; margin-bottom: 18px; }
  .lx-head-logo { height: 52px; margin-bottom: 8px; }
  .lx-head-org { font-size: 8pt; letter-spacing: 2px; text-transform: uppercase; color: ${PDF_COLORS.muted}; font-weight: 700; }
  .lx-head-title { font-size: 15pt; font-weight: 900; color: ${PDF_COLORS.navy}; text-transform: uppercase; letter-spacing: 1px; margin: 6px 0 4px; }
  .lx-head-proto { font-size: 9pt; color: ${PDF_COLORS.text}; font-weight: 700; }
  .risk-details.neutral { background: ${PDF_COLORS.surface}; border-color: ${PDF_COLORS.lineSoft}; }
  .risk-details.neutral .risk-aggravants-title,
  .risk-details.neutral .risk-rules-title { color: ${PDF_COLORS.navy}; }`;
  } else if (layout === 'ficha') {
    headerHtml = `
  <div class="lf-hero pdf-avoid-break">
    <div class="lf-hero-logo"><img src="${logoImg}" alt="Defesa Civil" /></div>
    <div class="lf-hero-text">
      <div class="lf-hero-org">Defesa Civil${dados.municipio ? ` · ${escapeHtml(dados.municipio)}` : ''}</div>
      <div class="lf-hero-title">Relatório Técnico de Vistoria</div>
      <div class="lf-hero-proto">${escapeHtml(protocoloRotulo)}</div>
    </div>
    <div class="lf-class">
      <div class="lf-class-lbl">${escapeHtml(classificacaoLegenda)}</div>
      <div class="lf-class-val"${isAvaliacaoArvore ? ' style="font-size:12pt;letter-spacing:0;"' : ''}>${escapeHtml(classificacaoValor)}</div>
      <div class="lf-class-pts">${escapeHtml(pontuacaoTxt)}</div>
    </div>
  </div>
  <div class="lf-grid pdf-avoid-break">
    <div class="lf-cell"><div class="lf-k">Data e hora</div><div class="lf-v">${escapeHtml(data)}</div></div>
    <div class="lf-cell"><div class="lf-k">Município</div><div class="lf-v">${escapeHtml(municipioTxt)}</div></div>
    <div class="lf-cell"><div class="lf-k">Agente responsável</div><div class="lf-v">${escapeHtml(dados.agenteNome || '-')}</div></div>
    <div class="lf-cell"><div class="lf-k">Solicitante</div><div class="lf-v">${escapeHtml(solicitanteTxt)}</div></div>
    <div class="lf-cell lf-wide"><div class="lf-k">Endereço</div><div class="lf-v">${escapeHtml(dados.endereco || '-')}</div></div>
  </div>
  ${riskDetailsHtml}`;
    dadosSectionHtml = '';
    layoutCss = `
  .lf-hero { background: ${PDF_COLORS.navy}; color: #fff; border-radius: 10px; padding: 16px 18px; display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
  .lf-hero-logo { width: 54px; height: 54px; background: #fff; border-radius: 10px; padding: 4px; flex: none; }
  .lf-hero-logo img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .lf-hero-text { flex: 1; }
  .lf-hero-org { font-size: 7.5pt; letter-spacing: 1.6px; text-transform: uppercase; opacity: .75; font-weight: 700; }
  .lf-hero-title { font-size: 12.5pt; font-weight: 900; text-transform: uppercase; letter-spacing: .6px; margin: 4px 0 3px; }
  .lf-hero-proto { font-size: 8.5pt; opacity: .85; font-weight: 600; }
  .lf-class { text-align: center; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.35); border-radius: 10px; padding: 10px 16px; flex: none; }
  .lf-class-lbl { font-size: 7pt; letter-spacing: 1.2px; text-transform: uppercase; opacity: .8; font-weight: 700; }
  .lf-class-val { font-size: 22pt; font-weight: 900; line-height: 1.05; }
  .lf-class-pts { font-size: 8pt; opacity: .85; font-weight: 700; }
  .lf-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; margin-bottom: 16px; }
  .lf-cell { border: 1px solid ${PDF_COLORS.lineSoft}; border-radius: 8px; padding: 9px 12px; }
  .lf-cell.lf-wide { grid-column: 1 / -1; }
  .lf-k { font-size: 7pt; font-weight: 800; letter-spacing: .8px; text-transform: uppercase; color: ${PDF_COLORS.muted}; }
  .lf-v { font-size: 10pt; font-weight: 700; color: ${PDF_COLORS.ink}; margin-top: 3px; }
  .risk-details.neutral { background: ${PDF_COLORS.surface}; border-color: ${PDF_COLORS.lineSoft}; }
  .risk-details.neutral .risk-aggravants-title,
  .risk-details.neutral .risk-rules-title { color: ${PDF_COLORS.navy}; }`;
  } else if (layout === 'resumo') {
    headerHtml = `
  <div class="lr-head">
    <img class="lr-logo" src="${logoImg}" alt="Defesa Civil" />
    <div class="lr-head-text">
      <div class="lr-title">Relatório Técnico de Vistoria</div>
      <div class="lr-sub">Defesa Civil${dados.municipio ? ` · ${escapeHtml(dados.municipio)}` : ''}</div>
    </div>
    <div class="lr-proto">Protocolo<br/><strong>${escapeHtml(protocolo)}</strong></div>
  </div>
  <div class="lr-quad pdf-avoid-break">
    <div class="lr-q"><div class="lr-qk">${escapeHtml(classificacaoLegenda)}</div><div class="lr-qv"${classificacaoValor.length > 3 ? ' style="font-size:11pt;"' : ''}>${escapeHtml(classificacaoValor)}${!isAvaliacaoArvore ? ` — ${escapeHtml(labelSuave)}` : ''}</div></div>
    <div class="lr-q"><div class="lr-qk">Pontuação apurada</div><div class="lr-qv">${escapeHtml(formatarPontuacaoRisco(pontuacaoTotal))}</div></div>
    <div class="lr-q"><div class="lr-qk">Data da vistoria</div><div class="lr-qv lr-small">${escapeHtml(data)}</div></div>
    <div class="lr-q"><div class="lr-qk">Agente responsável</div><div class="lr-qv lr-small">${escapeHtml(dados.agenteNome || '-')}</div></div>
  </div>
  <div class="lr-addr pdf-avoid-break"><span class="lr-addr-lbl">Local vistoriado</span>${escapeHtml(dados.endereco || '-')} · ${escapeHtml(municipioTxt)}</div>
  <div class="lr-subdata">Solicitante ou responsável: ${escapeHtml(solicitanteTxt)}</div>
  ${riskDetailsHtml}`;
    dadosSectionHtml = '';
    layoutCss = `
  .lr-head { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid ${PDF_COLORS.navy}; padding-bottom: 10px; }
  .lr-logo { width: 44px; height: 44px; object-fit: contain; }
  .lr-head-text { flex: 1; }
  .lr-title { font-size: 12pt; font-weight: 800; color: ${PDF_COLORS.navy}; text-transform: uppercase; letter-spacing: .8px; }
  .lr-sub { font-size: 9px; font-weight: 600; color: ${PDF_COLORS.muted}; margin-top: 2px; }
  .lr-proto { font-size: 9px; color: ${PDF_COLORS.muted}; text-align: right; }
  .lr-proto strong { color: ${PDF_COLORS.ink}; }
  .lr-quad { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 18px 0; }
  .lr-q { background: ${PDF_COLORS.surface}; border: 1px solid ${PDF_COLORS.lineSoft}; border-radius: 8px; padding: 12px 14px; }
  .lr-qk { font-size: 7pt; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; color: ${PDF_COLORS.muted}; }
  .lr-qv { font-size: 15pt; font-weight: 900; color: ${PDF_COLORS.ink}; margin-top: 4px; }
  .lr-qv.lr-small { font-size: 10.5pt; font-weight: 700; }
  .lr-addr { background: ${PDF_COLORS.navy}; color: #fff; border-radius: 8px; padding: 10px 14px; font-weight: 700; font-size: 10.5pt; margin-bottom: 6px; }
  .lr-addr-lbl { font-size: 7pt; letter-spacing: 1.2px; text-transform: uppercase; opacity: .75; display: block; margin-bottom: 3px; }
  .lr-subdata { font-size: 8.5pt; color: ${PDF_COLORS.muted}; margin-bottom: 16px; }
  .risk-details.neutral { background: ${PDF_COLORS.surface}; border-color: ${PDF_COLORS.lineSoft}; }
  .risk-details.neutral .risk-aggravants-title,
  .risk-details.neutral .risk-rules-title { color: ${PDF_COLORS.navy}; }`;
  } else {
    headerHtml = `
  <!-- CABEÇALHO -->
  <div class="doc-header">
    <div class="doc-brand">
      <img src="${logoImg}" alt="Defesa Civil Municipal" />
    </div>
    <div class="doc-info">
      <div class="doc-type">RELATÓRIO TÉCNICO DE VISTORIA</div>
      <div class="doc-num">${escapeHtml(protocoloRotulo)}</div>
    </div>
  </div>

  <!-- PAINEL DE RISCO -->
  <div class="risk-panel pdf-avoid-break">
    <div class="risk-indicator">
      <div class="risk-level-label">${escapeHtml(classificacaoLegenda)}</div>
      <div class="risk-level-value">${escapeHtml(classificacaoValor)}</div>
    </div>
    <div class="risk-score">
      <div class="risk-score-label">Pontuação apurada</div>
      <div class="risk-score-value">${formatarPontuacaoRisco(pontuacaoTotal)}</div>
    </div>
  </div>
  ${riskDetailsHtml}`;
    dadosSectionHtml = `
  <!-- DADOS DA VISTORIA -->
  <div class="section">
    <div class="section-title">Dados da Vistoria</div>
    <table class="data-table">
      <tr><td class="dt-label">Protocolo</td><td class="dt-value">${escapeHtml(protocolo)}</td></tr>
      <tr><td class="dt-label">Data e hora</td><td class="dt-value">${escapeHtml(data)}</td></tr>
      <tr><td class="dt-label">Município</td><td class="dt-value">${escapeHtml(municipioTxt)}</td></tr>
      <tr><td class="dt-label">Agente responsável</td><td class="dt-value">${escapeHtml(dados.agenteNome || '-')}</td></tr>
      <tr><td class="dt-label">Solicitante ou responsável</td><td class="dt-value">${escapeHtml(solicitanteTxt)}</td></tr>
      <tr><td class="dt-label">Endereço</td><td class="dt-value">${escapeHtml(dados.endereco || '-')}</td></tr>
    </table>
  </div>`;
  }

  const metodologiaHtml = isAvaliacaoArvore ? `
  <div class="section" style="page-break-inside: avoid;">
    <div class="section-title">Metodologia e Quadro de Pontuação</div>
    <div class="legal-note" style="margin-bottom:12px;">
      <strong>${escapeHtml(schemaForm?.metodologia?.titulo || 'Quadro de Avaliação de Árvore de Risco')}</strong><br/>
      ${escapeHtml(calculo?.fonteMetodologica || schemaForm?.metodologia?.fonte || '')}<br/>
      Versão metodológica: ${escapeHtml(calculo?.metodologiaVersao || schemaForm?.metodologia?.versao || '1.0')}
    </div>
    <table class="resp-table">
      <thead><tr><th>Item</th><th>Critério determinante</th><th>Pontos</th></tr></thead>
      <tbody>${(calculo?.itens || []).map((item, index) => `<tr><td class="td-num">${index + 1}</td><td class="td-param">${escapeHtml(item.pergunta)}<br/><span style="font-weight:normal;">${escapeHtml(item.resposta)}</span></td><td class="td-resp"><strong>${formatarPontuacaoRisco(item.pesoRisco)}</strong></td></tr>`).join('')}</tbody>
      <tfoot>
        <tr><td colspan="2"><strong>Soma bruta</strong></td><td><strong>${formatarPontuacaoRisco(calculo?.somaBruta ?? pontuacaoTotal)}</strong></td></tr>
        <tr><td colspan="2"><strong>Total após teto metodológico</strong></td><td><strong>${formatarPontuacaoRisco(pontuacaoTotal)} / ${formatarPontuacaoRisco(calculo?.tetoAplicado ?? 10)}</strong></td></tr>
      </tfoot>
    </table>
  </div>` : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
  ${buildPdfBaseCss()}
  @page { size: A4 portrait; margin: 13.5mm 16mm 20mm; }
  body {
    color: ${PDF_COLORS.ink};
    font-size: 10.5pt;
  }

  /* ═══ CABEÇALHO ═══ */
  .doc-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid ${PDF_COLORS.navy};
    padding-bottom: 10px;
    margin-bottom: 28px;
  }
  .training-notice {
    border: 1px solid ${PDF_COLORS.warning};
    background: ${PDF_COLORS.warningSoft};
    color: ${PDF_COLORS.warning};
    border-radius: 6px;
    padding: 8px 12px;
    margin-bottom: 14px;
    text-align: center;
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 0.8px;
    text-transform: uppercase;
  }
  .doc-brand {
    min-width: 76px;
  }
  .doc-brand img {
    display: block;
    width: 58px;
    height: 58px;
    object-fit: contain;
  }
  .doc-info { text-align: right; }
  .doc-type {
    font-size: 12pt;
    font-weight: 800;
    color: ${PDF_COLORS.navy};
    letter-spacing: 0.8px;
    text-transform: uppercase;
  }
  .doc-num {
    font-size: 9px;
    font-weight: 600;
    color: ${PDF_COLORS.muted};
    margin-top: 4px;
  }

  /* ═══ PAINEL DE RISCO ═══ */
  .risk-panel {
    display: flex;
    border: 0;
    border-radius: 0;
    overflow: hidden;
    margin-bottom: 26px;
  }
  .risk-indicator {
    background: ${cor};
    color: white;
    padding: 14px 16px;
    width: 60%;
    min-height: 62px;
  }
  .risk-level-label {
    font-size: 8px;
    font-weight: 700;
    letter-spacing: 1.2px;
    opacity: 0.85;
    text-transform: uppercase;
  }
  .risk-level-value {
    font-size: 19pt;
    font-weight: 900;
    margin: 4px 0 2px;
    letter-spacing: -0.5px;
  }
  .risk-score {
    background: ${corBg};
    padding: 12px 16px;
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    text-align: right;
  }
  .risk-score-label {
    font-size: 8px;
    font-weight: 800;
    color: ${cor};
    letter-spacing: 0.7px;
    text-transform: uppercase;
  }
  .risk-score-value {
    font-size: 24px;
    line-height: 1;
    font-weight: 900;
    color: ${cor};
    margin: 4px 0 2px;
  }
  .risk-details {
    background: ${corBg};
    border: 1px solid ${corBorder};
    border-radius: 6px;
    padding: 10px 12px;
    margin: 0 0 20px;
    page-break-inside: avoid;
  }
  .risk-aggravants {
    margin-top: 0;
    padding-top: 0;
    border-top: 0;
  }
  .risk-rules {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid ${corBorder};
  }
  .risk-aggravants-title,
  .risk-rules-title {
    font-size: 9px;
    font-weight: 800;
    color: ${cor};
    letter-spacing: 1px;
    text-transform: uppercase;
    margin-bottom: 5px;
  }
  .risk-aggravant-item,
  .risk-rule-item {
    font-size: 11px;
    line-height: 1.5;
    color: ${PDF_COLORS.text};
  }
  .risk-rule-justification {
    margin-top: 6px;
    padding: 8px 10px;
    background: rgba(255,255,255,0.55);
    border: 1px solid ${corBorder};
    border-radius: 6px;
  }

  /* ═══ SEÇÕES ═══ */
  .section { margin-bottom: 20px; }
  .section-title {
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 0.9px;
    color: ${PDF_COLORS.navy};
    text-transform: uppercase;
    border-bottom: 1px solid ${PDF_COLORS.line};
    padding-bottom: 5px;
    margin-bottom: 10px;
  }

  /* ═══ TABELA DE DADOS ═══ */
  .data-table {
    width: 100%;
    border-collapse: collapse;
    border: 1px solid ${PDF_COLORS.line};
    border-radius: 6px;
    overflow: hidden;
  }
  .data-table td {
    padding: 7px 10px;
    border-bottom: 1px solid ${PDF_COLORS.lineSoft};
    font-size: 9.5pt;
    vertical-align: top;
  }
  .data-table .dt-label {
    font-weight: 700;
    color: ${PDF_COLORS.muted};
    background: ${PDF_COLORS.surface};
    width: 26%;
    font-size: 7.5pt;
  }
  .data-table .dt-value {
    color: ${PDF_COLORS.ink};
    font-weight: 400;
  }

  /* ═══ TABELA DE RESPOSTAS ═══ */
  .resp-table {
    width: 100%;
    border-collapse: collapse;
    border: 1px solid ${PDF_COLORS.line};
  }
  .resp-table th {
    font-size: 7.5px;
    font-weight: 800;
    color: ${PDF_COLORS.muted};
    text-transform: uppercase;
    letter-spacing: 0.7px;
    text-align: left;
    padding: 7px 9px;
    background: ${PDF_COLORS.surface};
    border-bottom: 1px solid ${PDF_COLORS.line};
  }
  .resp-table td {
    font-size: 9.2pt;
    padding: 7px 9px;
    border-bottom: 1px solid ${PDF_COLORS.lineSoft};
    vertical-align: top;
  }
  .td-num {
    width: 36px;
    text-align: center;
    font-weight: 800;
    color: ${PDF_COLORS.subtle};
    font-size: 8px;
  }
  .td-param {
    font-weight: 600;
    color: ${PDF_COLORS.muted};
    width: 43%;
    font-size: 7.8pt;
  }
  .td-resp {
    color: ${PDF_COLORS.ink};
  }
  .answer-score {
    color: ${PDF_COLORS.ink};
    white-space: nowrap;
  }
  .item-observation {
    margin-top: 7px;
    padding: 7px 9px;
    border: 1px solid ${PDF_COLORS.lineSoft};
    border-left: 3px solid ${PDF_COLORS.blue};
    border-radius: 4px;
    background: ${PDF_COLORS.surface};
    font-size: 8px;
    line-height: 1.5;
    color: ${PDF_COLORS.text};
  }
  .resp-table tr:nth-child(even) {
    background: ${PDF_COLORS.surface};
  }

  /* ═══ OBSERVAÇÕES ═══ */
  .obs-box {
    background: transparent;
    border: 0;
    padding: 0;
    border-radius: 0;
    font-size: 9.2pt;
    line-height: 1.5;
    color: ${PDF_COLORS.text};
  }
  .photo-card {
    border: 1px solid ${PDF_COLORS.line};
    overflow: hidden;
    page-break-inside: avoid;
  }
  .photo-card img {
    display: block;
    width: 100%;
    max-height: 205px;
    object-fit: contain;
  }
  .photo-provenance {
    border-top: 1px solid ${PDF_COLORS.lineSoft};
    padding: 5px 6px 6px;
    font-size: 7.5px;
    line-height: 1.45;
    color: ${PDF_COLORS.text};
    text-align: center;
  }
  .photo-hash {
    font-family: monospace;
    font-size: 7px;
    color: ${PDF_COLORS.muted};
    margin-top: 2px;
  }

  /* ═══ BASE LEGAL ═══ */
  .legal-note {
    background: transparent;
    border: 0;
    border-radius: 0;
    padding: 0;
    margin-bottom: 20px;
    font-size: 8.5pt;
    color: ${PDF_COLORS.muted};
    line-height: 1.6;
  }
  .legal-note strong {
    color: ${PDF_COLORS.text};
  }

  /* ═══ RODAPÉ & ASSINATURA ═══ */
  .footer-section {
    margin-top: 26px;
    page-break-inside: avoid;
  }
  .sig-block {
    width: 65%;
    margin: 0 auto;
    text-align: center;
  }
  .sig-line {
    border-top: 1px solid ${PDF_COLORS.navy};
    width: 100%;
    margin: 48px 0 12px;
  }
  .sig-ink { min-height: 72px; margin: 0 auto -4px; }
  .sig-name {
    font-size: 9.5pt;
    font-weight: 700;
    color: ${PDF_COLORS.navy};
    text-align: center;
  }
  .sig-role {
    margin-top: 4px;
    font-size: 8pt;
    color: ${PDF_COLORS.muted};
    text-align: center;
  }
  body.document-tree .section {
    margin-bottom: 12px;
  }
  body.document-tree .data-table td,
  body.document-tree .resp-table td {
    padding-top: 5px;
    padding-bottom: 5px;
  }
  body.document-tree .legal-note {
    margin-bottom: 10px;
  }
  body.document-tree .footer-section {
    margin-top: 10px;
  }
  body.document-tree .sig-line {
    margin-top: 18px;
    margin-bottom: 8px;
  }
  body.document-tree .pdf-page-footer {
    margin-top: 2mm;
  }
  ${layoutCss}
</style>
</head>
<body class="${isAvaliacaoArvore ? 'document-tree' : ''}">
  ${trainingNotice}

  ${headerHtml}
  ${dados.documentStatus === 'preliminary' ? `<div class="obs-box pdf-preserve-lines"><strong>VERSÃO PRELIMINAR</strong><br/>Este documento não representa uma emissão técnica final.${dados.mediaCompleteness ? `<br/>${dados.mediaCompleteness.expected_count === null ? `${dados.mediaCompleteness.available_count} foto(s) disponível(is); quantidade esperada não informada.` : `${dados.mediaCompleteness.available_count} de ${dados.mediaCompleteness.expected_count} fotos disponíveis; ${dados.mediaCompleteness.pending_count ?? 0} pendente(s).`}` : ''}</div>` : ''}
  ${dados.mediaWaiverReason ? `<div class="obs-box pdf-preserve-lines"><strong>Dispensa de evidências pendentes</strong><br/>${escapeHtml(dados.mediaWaiverReason)}</div>` : ''}

  ${dadosSectionHtml}

  ${metodologiaHtml}

  <!-- RESPOSTAS DO FORMULÁRIO -->
  ${respostasHtml ? `
  <div class="section">
    <div class="section-title">Itens Vistoriados</div>
    <table class="resp-table" style="page-break-inside: auto;">
      <tbody>${respostasHtml}</tbody>
    </table>
  </div>` : ''}

  <!-- FOTO SE EXISTIR -->
  ${imageHtml}

  <!-- OBSERVAÇÕES -->
  ${obsHtml}

  <!-- BASE LEGAL -->
  <div class="section" style="page-break-inside: avoid;">
    <div class="section-title">Base Legal</div>
    <div class="legal-note">
      ${isAvaliacaoArvore ? `${escapeHtml(schemaForm?.metodologia?.fonte || '')}<br/>` : ''}
      ${dados.baseLegal?.trim()
        ? escapeHtml(dados.baseLegal).replace(/\n/g, '<br/>')
        : `Este relatório técnico foi elaborado em conformidade com a Lei Federal
      nº 12.608/2012, que institui a Política Nacional de Proteção e Defesa
      Civil, e com a Lei Federal nº 10.257/2001, denominada Estatuto da Cidade.
      Esses dispositivos estabelecem diretrizes para a prevenção de desastres
      e a proteção da vida.`}
    </div>
  </div>

  <div class="section" style="page-break-inside: avoid;">
    <div class="section-title">Responsabilidade Técnica</div>
    <div class="legal-note">
      Documento emitido com base nas condições observadas na data da vistoria.
      Sua interpretação deve considerar os registros fotográficos e as normas
      técnicas aplicáveis.
    </div>
  </div>

  <!-- ASSINATURA -->
  <div class="footer-section" style="page-break-inside: avoid;">
    <div class="sig-block">
      <div class="sig-ink">${agentSignatureMarkup(dados)}</div>
      <div class="sig-line"></div>
      <div class="sig-name">${escapeHtml(dados.agenteNome || '-')}</div>
      <div class="sig-role">${escapeHtml(dados.cargo || 'Agente de Proteção e Defesa Civil')}</div>
    </div>
  </div>

  <div class="pdf-page-footer">
    <div class="pdf-page-footer-row">
      <span>Defesa Civil - Relatório Técnico de Vistoria - ${PDF_DESIGN_LABEL}</span>
      <span>${escapeHtml(protocoloRotulo)}</span>
    </div>
  </div>

</body>
</html>`;
}
