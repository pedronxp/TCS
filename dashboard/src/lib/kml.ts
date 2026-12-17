/**
 * Gerador de KML para o Google Earth. Puro (sem DOM e sem rede).
 * Não recebe nem grava nome de morador/solicitante, fotos ou respostas.
 */
import { protocolDisplay } from '../../../utils/protocoloDisplay';
import { riskLabel } from './riskLevels';

export type KmlRisco = 'r1' | 'r2' | 'r3' | 'r4';

export type KmlVistoria = {
  lat: number;
  lng: number;
  /** null quando a vistoria não tem classificação reconhecida. */
  nivelRisco: KmlRisco | null;
  protocolo: string | null;
  endereco: string | null;
  municipio: string | null;
  agenteNome: string | null;
  dataVistoria: string | null;
  /** Nome do tipo de vistoria. */
  tipo?: string | null;
};

export type KmlAgendamento = {
  lat: number;
  lng: number;
  endereco: string | null;
  municipio: string | null;
  agenteNome: string | null;
  dataAgendada: string | null;
};

/** Informações que a pessoa pode ligar ou desligar em cada ponto. */
export const KML_CAMPOS = {
  protocolo: 'Protocolo',
  tipo: 'Tipo de vistoria',
  risco: 'Nível de risco',
  endereco: 'Endereço',
  municipio: 'Município',
  data: 'Data',
  vistoriador: 'Vistoriador',
} as const;
export type KmlCampo = keyof typeof KML_CAMPOS;
export type KmlAgrupamento = 'risco' | 'tipo' | 'municipio';
const TODOS: ReadonlySet<KmlCampo> = new Set(Object.keys(KML_CAMPOS) as KmlCampo[]);

/** Cores dos tokens de risco do painel (--risk-r1…r4). */
const COR_HEX: Record<KmlRisco | 'sem' | 'agenda', string> = {
  r1: '#1E7A4A',
  r2: '#F2C230',
  r3: '#DF6510',
  r4: '#C62A21',
  sem: '#94A3B8',
  agenda: '#2563EB',
};

/** KML usa aabbggrr (alfa, azul, verde, vermelho). */
export function corKml(hex: string): string {
  const h = hex.replace('#', '').toLowerCase();
  return `ff${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`;
}

export function escaparXml(valor: string): string {
  return valor
    // Caracteres de controle não são permitidos em XML 1.0.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function coordenadaValida(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number'
    && Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    && !(lat === 0 && lng === 0);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function nomeProtocolo(protocolo: string | null): string {
  const { value, isOfficial } = protocolDisplay(protocolo);
  return isOfficial && !UUID.test(value) ? value : 'Protocolo pendente';
}

function formatarData(valor: string | null, comHora = false): string | null {
  if (!valor) return null;
  const soData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (soData) return `${soData[3]}/${soData[2]}/${soData[1]}`;
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return null;
  return comHora ? data.toLocaleString('pt-BR') : data.toLocaleDateString('pt-BR');
}

type Linha = [KmlCampo, string, string | null];

function linhasVisiveis(linhas: Linha[], campos: ReadonlySet<KmlCampo>): Array<[string, string]> {
  return linhas.flatMap(([campo, rotulo, valor]): Array<[string, string]> => (campos.has(campo) && valor?.trim() ? [[rotulo, valor]] : []));
}

/** Nome do alfinete. Sem protocolo e sem tipo, fica só "Vistoria". */
export function nomeVistoria(item: KmlVistoria, campos: ReadonlySet<KmlCampo> = TODOS): string {
  return [campos.has('protocolo') ? nomeProtocolo(item.protocolo) : null, campos.has('tipo') ? item.tipo : null].filter(Boolean).join(' · ') || 'Vistoria';
}

export function detalhesVistoria(item: KmlVistoria, campos: ReadonlySet<KmlCampo> = TODOS): Array<[string, string]> {
  return linhasVisiveis([
    ['tipo', 'Tipo', item.tipo ?? null],
    ['risco', 'Risco', riskLabel(item.nivelRisco)],
    ['endereco', 'Endereço', item.endereco],
    ['municipio', 'Município', item.municipio],
    ['data', 'Data', formatarData(item.dataVistoria)],
    ['vistoriador', 'Vistoriador', item.agenteNome],
  ], campos);
}

/** O balão é HTML; o conjunto é escapado de novo para entrar no XML. */
function balao(linhas: Array<[string, string]>): string {
  const html = linhas
    .map(([rotulo, valor]) => `<b>${rotulo}:</b> ${escaparXml(valor)}`)
    .join('<br/>');
  return escaparXml(html);
}

function ponto(nome: string, estilo: string, descricao: string, lat: number, lng: number): string {
  return `<Placemark><name>${escaparXml(nome)}</name><styleUrl>#${estilo}</styleUrl>`
    + `<description>${descricao}</description>`
    // KML: longitude antes da latitude.
    + `<Point><coordinates>${lng},${lat},0</coordinates></Point></Placemark>`;
}

function estilo(id: string, hex: string): string {
  return `<Style id="${id}"><IconStyle><color>${corKml(hex)}</color><scale>1.1</scale>`
    + '<Icon><href>https://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle></Style>';
}

function pasta(nome: string, itens: string[]): string {
  return `<Folder><name>${escaparXml(nome)} (${itens.length})</name>${itens.join('')}</Folder>`;
}

export function gerarKml(entrada: {
  vistorias: KmlVistoria[];
  /** Omitido quando a camada de agendamentos está oculta. */
  agendamentos?: KmlAgendamento[];
  /** Omitido: todas as informações. */
  campos?: ReadonlySet<KmlCampo>;
  agrupar?: KmlAgrupamento;
}): { kml: string; vistorias: number; agendamentos: number; semCoordenada: number } {
  const { campos = TODOS, agrupar = 'risco' } = entrada;
  let semCoordenada = 0;
  const grupos = new Map<string, string[]>();
  let vistorias = 0;
  for (const item of entrada.vistorias) {
    if (!coordenadaValida(item.lat, item.lng)) { semCoordenada += 1; continue; }
    const grupo = agrupar === 'tipo' ? item.tipo?.trim() || 'Outro tipo'
      : agrupar === 'municipio' ? item.municipio?.trim() || 'Sem município'
        : riskLabel(item.nivelRisco);
    const lista = grupos.get(grupo) ?? [];
    lista.push(ponto(nomeVistoria(item, campos), item.nivelRisco ?? 'sem', balao(detalhesVistoria(item, campos)), item.lat, item.lng));
    grupos.set(grupo, lista);
    vistorias += 1;
  }

  const agenda: string[] = [];
  for (const item of entrada.agendamentos ?? []) {
    if (!coordenadaValida(item.lat, item.lng)) { semCoordenada += 1; continue; }
    // O título do agendamento é texto livre e pode citar o solicitante: fica de fora.
    agenda.push(ponto('Agendamento', 'agenda', balao(linhasVisiveis([
      ['endereco', 'Endereço', item.endereco],
      ['municipio', 'Município', item.municipio],
      ['data', 'Data', formatarData(item.dataAgendada, true)],
      ['vistoriador', 'Vistoriador', item.agenteNome],
    ], campos)), item.lat, item.lng));
  }

  // Por risco, a ordem alfabética já é R1, R2, R3, R4 e "Sem classificação".
  const pastas = Array.from(grupos).sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([nome, itens]) => pasta(nome, itens));
  if (agenda.length) pastas.push(pasta('Agendamentos', agenda));

  const kml = '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>TCS — Vistorias</name>'
    + (['r1', 'r2', 'r3', 'r4', 'sem', 'agenda'] as const).map((id) => estilo(id, COR_HEX[id])).join('')
    + pastas.join('')
    + '</Document></kml>\n';

  return { kml, vistorias, agendamentos: agenda.length, semCoordenada };
}
