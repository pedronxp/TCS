/**
 * Relatório da "Vistoria Geral da Defesa Civil" (vistoria_geral_v1): segue o
 * documento de origem, de uma página — ocorrências marcadas, parecer em texto
 * corrido e assinatura. Campo em branco não aparece e não há pontuação.
 */
import { escapeHtml } from './htmlUtils';
import { ASSETS, flattenPerguntas, PerguntaModel } from './formulariosAssets';
import { lerSelecaoMultipla } from './respostaMultipla';
import { buildPdfBaseCss, PDF_COLORS, PDF_DESIGN_LABEL } from '../supabase/functions/_shared/pdfDesignSystem';
import { DEFESA_CIVIL_LOGO_BASE64 } from '../supabase/functions/_shared/defesaCivilLogo';

const PARECER = [
  ['vg_parecer_situacao', 'Situação encontrada'],
  ['vg_parecer_areas_internas', 'Áreas internas'],
  ['vg_parecer_area_externa', 'Área externa'],
  ['vg_parecer_riscos', 'Riscos associados'],
  ['vg_parecer_acoes', 'Ações corretivas'],
  ['vg_parecer_conclusao', 'Conclusão'],
] as const;

export interface VistoriaGeralPdfParams {
  formularioId: string;
  respostas: Record<string, unknown>;
  nivel: string;
  data: string;
  protocoloRotulo: string;
  municipio?: string;
  atendente?: string;
  solicitante?: string;
  endereco?: string;
  bairro?: string;
  cargo?: string;
  baseLegal?: string;
  observacoes?: string;
  /** Blocos já montados pelo gerador comum (avisos, fotos e traço da assinatura). */
  avisosHtml: string;
  fotosHtml: string;
  assinaturaHtml: string;
}

const preenchido = (valor: unknown) => {
  const texto = String(valor ?? '').trim();
  return texto === '-' || texto === '—' ? '' : texto;
};

export function buildVistoriaGeralHtml(params: VistoriaGeralPdfParams): string {
  const perguntas: PerguntaModel[] = flattenPerguntas(ASSETS[params.formularioId]);
  const opcoesDe = (id: string) => perguntas.find(pergunta => pergunta.id === id)?.opcoes || [];
  const resposta = (id: string) => preenchido(params.respostas[id]);
  const secao = (titulo: string, corpo: string) => corpo
    ? `<div class="section"><div class="section-title">${titulo}</div>${corpo}</div>`
    : '';

  const identificacao = [
    ['Data da vistoria', params.data],
    ['Atendente', params.atendente],
    ['Solicitante', params.solicitante],
    ['Endereço', params.endereco],
    ['Bairro', params.bairro],
  ]
    .filter(([, valor]) => preenchido(valor))
    .map(([rotulo, valor]) => `<tr><td class="rotulo">${rotulo}</td><td>${escapeHtml(preenchido(valor))}</td></tr>`)
    .join('');

  const marcadas = new Set(lerSelecaoMultipla(params.respostas.vg_ocorrencias));
  const ocorrencias = opcoesDe('vg_ocorrencias')
    .filter(opcao => marcadas.has(opcao.id))
    .map(opcao => {
      const detalhe = opcao.id === 'outros' ? resposta('vg_ocorrencias_outros') : '';
      return `<li><span class="marca">&#9746;</span> ${escapeHtml(opcao.texto)}${detalhe ? `: ${escapeHtml(detalhe)}` : ''}</li>`;
    })
    .join('');

  const parecer = PARECER
    .filter(([id]) => resposta(id))
    .map(([id, titulo]) => `<p class="pdf-preserve-lines"><strong>${titulo}.</strong> ${escapeHtml(resposta(id))}</p>`)
    .join('');

  const classificacao = opcoesDe('vg_risco').find(opcao => opcao.id === params.nivel)?.texto;
  const recomendacao = opcoesDe('vg_recomendacao').find(opcao => opcao.id === resposta('vg_recomendacao'))?.texto;
  const observacoes = preenchido(params.observacoes);
  const baseLegal = preenchido(params.baseLegal);

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
  ${buildPdfBaseCss()}
  @page { size: A4 portrait; margin: 13.5mm 16mm 20mm; }
  body { color: ${PDF_COLORS.ink}; font-size: 10.5pt; }
  .cabecalho { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid ${PDF_COLORS.navy}; padding-bottom: 10px; margin-bottom: 16px; }
  .cabecalho img { width: 52px; height: 52px; object-fit: contain; }
  .orgao { font-size: 9pt; color: ${PDF_COLORS.muted}; font-weight: 700; text-transform: uppercase; }
  .titulo { font-size: 13pt; font-weight: 800; color: ${PDF_COLORS.navy}; }
  .protocolo { font-size: 8.5pt; color: ${PDF_COLORS.muted}; }
  .aviso { border: 1px solid ${PDF_COLORS.warning}; background: ${PDF_COLORS.warningSoft}; padding: 7px 10px; margin-bottom: 12px; font-size: 9pt; }
  .section { margin-bottom: 14px; }
  .section-title { font-size: 9pt; font-weight: 800; letter-spacing: 0.9px; color: ${PDF_COLORS.navy}; text-transform: uppercase; border-bottom: 1px solid ${PDF_COLORS.line}; padding-bottom: 4px; margin-bottom: 8px; }
  .dados { width: 100%; border-collapse: collapse; }
  .dados td { padding: 3px 0; vertical-align: top; }
  .dados .rotulo { width: 28%; color: ${PDF_COLORS.muted}; font-weight: 700; }
  .ocorrencias { list-style: none; margin: 0; padding: 0; columns: 2; }
  .ocorrencias li { padding: 2px 0; break-inside: avoid; }
  .marca { font-size: 12pt; }
  p { margin: 0 0 8px; line-height: 1.5; text-align: justify; }
  .photo-card { border: 1px solid ${PDF_COLORS.line}; overflow: hidden; page-break-inside: avoid; }
  .photo-card img { display: block; width: 100%; max-height: 205px; object-fit: contain; }
  .photo-provenance { border-top: 1px solid ${PDF_COLORS.lineSoft}; padding: 5px 6px; font-size: 7.5px; text-align: center; }
  .photo-hash { font-family: monospace; font-size: 7px; color: ${PDF_COLORS.muted}; }
  .assinatura { width: 65%; margin: 18px auto 0; text-align: center; page-break-inside: avoid; }
  .tinta { min-height: 72px; }
  .linha { border-top: 1px solid ${PDF_COLORS.navy}; margin-bottom: 8px; }
  .nome { font-weight: 700; color: ${PDF_COLORS.navy}; }
  .cargo { font-size: 8pt; color: ${PDF_COLORS.muted}; }
</style>
</head>
<body>
  <div class="cabecalho">
    <img src="${DEFESA_CIVIL_LOGO_BASE64}" alt="Defesa Civil"/>
    <div>
      <div class="orgao">Defesa Civil${preenchido(params.municipio) ? ` · ${escapeHtml(preenchido(params.municipio))}` : ''}</div>
      <div class="titulo">Relatório de Vistoria Geral</div>
      <div class="protocolo">${escapeHtml(params.protocoloRotulo)}</div>
    </div>
  </div>
  ${params.avisosHtml}
  ${secao('Identificação', identificacao ? `<table class="dados">${identificacao}</table>` : '')}
  ${secao('Ocorrências', ocorrencias ? `<ul class="ocorrencias">${ocorrencias}</ul>` : '')}
  ${secao('Parecer', parecer)}
  ${secao('Classificação do vistoriador', classificacao ? `<p><strong>${escapeHtml(classificacao)}</strong></p>` : '')}
  ${secao('Recomendação', recomendacao ? `<p>${escapeHtml(recomendacao)}</p>` : '')}
  ${secao('Observações', observacoes ? `<p class="pdf-preserve-lines">${escapeHtml(observacoes)}</p>` : '')}
  ${params.fotosHtml}
  ${secao('Base Legal', baseLegal ? `<p class="pdf-preserve-lines">${escapeHtml(baseLegal)}</p>` : '')}
  <div class="assinatura">
    <div class="tinta">${params.assinaturaHtml}</div>
    <div class="linha"></div>
    <div class="nome">${escapeHtml(preenchido(params.atendente))}</div>
    <div class="cargo">${escapeHtml(preenchido(params.cargo) || 'Agente de Proteção e Defesa Civil')}</div>
  </div>
  <div class="pdf-page-footer">
    <div class="pdf-page-footer-row">
      <span>Defesa Civil - Vistoria Geral - ${PDF_DESIGN_LABEL}</span>
      <span>${escapeHtml(params.protocoloRotulo)}</span>
    </div>
  </div>
</body>
</html>`;
}
