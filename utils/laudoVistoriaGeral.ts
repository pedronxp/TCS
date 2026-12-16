/**
 * Relatório da "Vistoria Geral da Defesa Civil" (vistoria_geral_v1): segue o
 * documento em papel do município — cabeçalho institucional, todas as
 * ocorrências com ( X ) ou ( ), parecer em texto e assinaturas lado a lado.
 * Não leva risco nem pontuação.
 */
import { escapeHtml } from './htmlUtils';
import { blocosDeAssinatura, FuncaoAssinante } from './assinantesVistoria';
import { DocumentIdentity } from './documentIdentity';
import { lerSelecaoMultipla } from './respostaMultipla';
import { buildPdfBaseCss, PDF_COLORS } from '../supabase/functions/_shared/pdfDesignSystem';
import { DEFESA_CIVIL_LOGO_BASE64 } from '../supabase/functions/_shared/defesaCivilLogo';

/** Linhas do papel: título e itens. Uma linha leva X quando algum item dela foi marcado. */
const GRADE = [
  { titulo: 'Ameaça de desabamento de:', itens: [['ameaca_desab_casa', 'Casa'], ['ameaca_desab_muro', 'Muro']] },
  { titulo: 'Ameaça de escorregamento de:', itens: [['ameaca_escor_barranco', 'Barranco'], ['ameaca_escor_pedra', 'Pedra']] },
  { titulo: 'Desabamento de:', itens: [['desab_casa', 'Casa'], ['desab_muro', 'Muro']] },
  { titulo: 'Escorregamento de:', itens: [['escor_barranco', 'Barranco'], ['escor_pedra', 'Pedra']] },
];
const AVULSAS = [
  ['inundacao', 'Inundação'], ['alagamento', 'Alagamento'], ['queimada', 'Queimada'], ['incendio', 'Incêndio'],
  ['desabrigada', 'Desabrigada'], ['desalojada', 'Desalojada'], ['afogamento', 'Afogamento'], ['outros', 'Outros'],
];

export interface VistoriaGeralPdfParams {
  respostas: Record<string, unknown>;
  data: string;
  protocoloRotulo: string;
  /** Município da vistoria. */
  municipio?: string;
  atendente?: string;
  solicitante?: string;
  /** Endereço ou, sem rua, a referência do local. */
  local?: string;
  /** "Endereço", ou "Local" quando é só a referência. */
  rotuloLocal?: string;
  assinanteCrea?: string;
  /** O motor de impressão desenha o rodapé por página; sem isso o protocolo fecha o texto. */
  rodapeNoMotor?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  cargo?: string;
  baseLegal?: string;
  observacoes?: string;
  identidade?: DocumentIdentity | null;
  assinanteNome?: string;
  assinanteFuncao?: FuncaoAssinante;
  /** Blocos já montados pelo gerador comum (avisos, fotos e traço da assinatura). */
  avisosHtml: string;
  fotosHtml: string;
  assinaturaHtml: string;
}

const preenchido = (valor: unknown) => {
  const texto = String(valor ?? '').trim();
  return texto === '-' || texto === '—' ? '' : texto;
};

/** Até umas seis linhas o parágrafo não se divide entre páginas. */
const PARAGRAFO_INTEIRO = 500;

const paragrafos = (texto: string) => texto
  .split(/\r?\n/)
  .map(linha => linha.trim())
  .filter(Boolean)
  .map(linha => `<p class="paragrafo${linha.length <= PARAGRAFO_INTEIRO ? ' inteiro' : ''}">${escapeHtml(linha)}</p>`)
  .join('');

export function buildVistoriaGeralHtml(params: VistoriaGeralPdfParams): string {
  const identidade = params.identidade || {};
  const municipio = preenchido(params.municipio);
  const brasao = /^data:image\/(?:png|jpe?g|webp|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(identidade.crestDataUri || '')
    ? identidade.crestDataUri!
    : DEFESA_CIVIL_LOGO_BASE64;
  const titulo = preenchido(identidade.title) || (municipio ? `Defesa Civil de ${municipio}` : 'Defesa Civil');
  const frase = preenchido(identidade.motto);
  const orgao = preenchido(identidade.agencyLine);

  const campo = (rotulo: string, valor: string) => valor
    ? `<div><strong>${rotulo}:</strong> ${escapeHtml(valor)}</div>`
    : '';
  const coordenadas = typeof params.latitude === 'number' && typeof params.longitude === 'number'
    ? `${params.latitude.toFixed(5)} e ${params.longitude.toFixed(5)}`
    : '';

  const marcadas = new Set(lerSelecaoMultipla(params.respostas.vg_ocorrencias));
  const marca = (marcado: boolean, texto: string) =>
    `<span class="${marcado ? 'marcada' : 'opcao'}">${marcado ? '( X )' : '(&nbsp;&nbsp;&nbsp;)'} ${escapeHtml(texto)}</span>`;
  const linhas = GRADE.map(linha => `<div class="linha-grade">${[
    marca(linha.itens.some(([id]) => marcadas.has(id)), linha.titulo),
    ...linha.itens.map(([id, texto]) => marca(marcadas.has(id), texto)),
  ].join('')}</div>`).join('');
  const outros = preenchido(params.respostas.vg_ocorrencias_outros);
  const avulsas = AVULSAS
    .map(([id, texto]) => marca(marcadas.has(id), id === 'outros' && marcadas.has(id) && outros ? `${texto}: ${outros}` : texto))
    .join('');

  // Texto de rodapé dentro de CSS: sem aspas, barras ou marcação.
  const protocoloCss = params.protocoloRotulo.replace(/["\\<>\r\n]/g, ' ');
  // Só o motor Chromium 131+ desenha estas margens; nos demais o protocolo fecha o texto.
  const rodape = `@page {
    @bottom-left { content: "${protocoloCss}"; font: 8pt "Times New Roman", serif; color: #555555; }
    @bottom-right { content: "Página " counter(page) " de " counter(pages); font: 8pt "Times New Roman", serif; color: #555555; }
  }`;

  const parecer = paragrafos([preenchido(params.respostas.vg_parecer), preenchido(params.observacoes)].join('\n'));
  const baseLegal = preenchido(params.baseLegal);

  const blocos = blocosDeAssinatura({
    respostas: params.respostas,
    municipio,
    atendente: params.atendente,
    cargo: params.cargo,
    assinanteNome: params.assinanteNome,
    assinanteCrea: params.assinanteCrea,
    funcao: params.assinanteFuncao,
    temTraco: Boolean(params.assinaturaHtml),
  });
  const assinaturas = blocos.map(bloco => `<div class="assinatura" data-funcao="${bloco.funcao}">
      <div class="tinta">${bloco.assinado ? params.assinaturaHtml : ''}</div>
      <div class="linha">${[bloco.nome, ...bloco.linhas].map(linha => `<div>${escapeHtml(linha)}</div>`).join('')}</div>
    </div>`).join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
  ${buildPdfBaseCss()}
  @page { size: A4 portrait; margin: 13.5mm 18mm 20mm; }
  ${rodape}
  body { color: #111111; font-family: "Times New Roman", Times, serif; font-size: 11.5pt; }
  .cabecalho { position: relative; min-height: 80px; text-align: center; padding: 4px 90px 0; margin-bottom: 22px; }
  .cabecalho img { position: absolute; left: 0; top: 0; width: 74px; height: 80px; object-fit: contain; }
  .titulo { font-size: 17pt; font-weight: 700; }
  .frase { font-style: italic; margin-top: 4px; }
  .orgao { font-weight: 700; margin-top: 4px; }
  .aviso { border: 1px solid ${PDF_COLORS.warning}; background: ${PDF_COLORS.warningSoft}; padding: 7px 10px; margin-bottom: 12px; font-size: 9.5pt; }
  .identificacao { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; line-height: 1.55; }
  .identificacao > div:first-child { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  h2 { text-align: center; font-size: 11.5pt; margin: 22px 0 10px; break-after: avoid; }
  .ocorrencias { break-inside: avoid; }
  .linha-grade { display: grid; grid-template-columns: 40% 20% 1fr; padding: 2px 0; }
  .avulsas { display: flex; flex-wrap: wrap; gap: 4px 20px; padding-top: 2px; }
  .avulsas span { overflow-wrap: anywhere; }
  .marcada { font-weight: 700; }
  .paragrafo { margin: 0 0 8px; line-height: 1.55; text-align: justify; text-indent: 3em; overflow-wrap: anywhere; orphans: 3; widows: 3; }
  .inteiro { break-inside: avoid; page-break-inside: avoid; }
  .fecho { margin-top: 18px; text-align: right; font-size: 8pt; color: #555555; }
  .base-legal { font-size: 9.5pt; }
  .assinaturas { display: flex; justify-content: center; gap: 28px; margin-top: 26px; break-inside: avoid; page-break-inside: avoid; }
  .assinatura { flex: 1; max-width: 330px; min-width: 0; text-align: center; }
  .tinta { min-height: 72px; display: flex; align-items: flex-end; }
  .tinta > * { width: 100%; }
  .linha { border-top: 1px solid #111111; padding-top: 4px; line-height: 1.4; overflow-wrap: anywhere; }
  .fotos { margin-top: 22px; }
  .section-title { font-size: 11pt; font-weight: 700; text-align: center; margin-bottom: 8px; }
  .photo-card { border: 1px solid ${PDF_COLORS.line}; overflow: hidden; page-break-inside: avoid; }
  .photo-card img { display: block; width: 100%; max-height: 205px; object-fit: contain; }
  .photo-provenance { border-top: 1px solid ${PDF_COLORS.lineSoft}; padding: 5px 6px; font-size: 7.5px; text-align: center; }
  .photo-hash { font-family: monospace; font-size: 7px; color: ${PDF_COLORS.muted}; }
</style>
</head>
<body>
  <div class="cabecalho">
    <img src="${brasao}" alt="Brasão"/>
    <div class="titulo">${escapeHtml(titulo)}</div>
    ${frase ? `<div class="frase">“${escapeHtml(frase.replace(/^["“]+|["”]+$/g, ''))}”</div>` : ''}
    ${orgao ? `<div class="orgao">${escapeHtml(orgao)}</div>` : ''}
  </div>
  ${params.avisosHtml}
  <div class="identificacao">
    <div>
      ${campo('Atendente', preenchido(params.atendente))}
      ${campo('Solicitante', preenchido(params.solicitante))}
      ${campo(params.rotuloLocal || 'Endereço', preenchido(params.local))}
      ${campo('Coordenadas geográficas', coordenadas)}
    </div>
    ${campo('Data', preenchido(params.data).replace(/[,\s]+\d{2}:\d{2}.*$/, ''))}
  </div>
  <h2>OCORRÊNCIAS</h2>
  <div class="ocorrencias">${linhas}<div class="avulsas">${avulsas}</div></div>
  ${parecer ? `<h2>PARECER</h2>${parecer}` : ''}
  ${baseLegal ? `<p class="base-legal pdf-preserve-lines">${escapeHtml(baseLegal)}</p>` : ''}
  <div class="assinaturas">${assinaturas}</div>
  ${params.fotosHtml ? `<div class="fotos">${params.fotosHtml}</div>` : ''}
  ${params.rodapeNoMotor ? '' : `<div class="fecho">${escapeHtml(params.protocoloRotulo)}</div>`}
</body>
</html>`;
}
