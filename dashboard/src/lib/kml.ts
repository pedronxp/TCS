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

/** O balão é HTML; o conjunto é escapado de novo para entrar no XML. */
function balao(linhas: Array<[string, string | null]>): string {
  const html = linhas
    .filter((linha): linha is [string, string] => Boolean(linha[1]?.trim()))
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
}): { kml: string; vistorias: number; agendamentos: number; semCoordenada: number } {
  let semCoordenada = 0;
  const porNivel = new Map<KmlRisco | 'sem', string[]>();
  let vistorias = 0;
  for (const item of entrada.vistorias) {
    if (!coordenadaValida(item.lat, item.lng)) { semCoordenada += 1; continue; }
    const nivel = item.nivelRisco ?? 'sem';
    const lista = porNivel.get(nivel) ?? [];
    lista.push(ponto([nomeProtocolo(item.protocolo), item.tipo].filter(Boolean).join(' · '), nivel, balao([
      ['Tipo', item.tipo ?? null],
      ['Risco', riskLabel(item.nivelRisco)],
      ['Endereço', item.endereco],
      ['Município', item.municipio],
      ['Data', formatarData(item.dataVistoria)],
      ['Vistoriador', item.agenteNome],
    ]), item.lat, item.lng));
    porNivel.set(nivel, lista);
    vistorias += 1;
  }

  const agenda: string[] = [];
  for (const item of entrada.agendamentos ?? []) {
    if (!coordenadaValida(item.lat, item.lng)) { semCoordenada += 1; continue; }
    // O título do agendamento é texto livre e pode citar o solicitante: fica de fora.
    agenda.push(ponto('Agendamento', 'agenda', balao([
      ['Endereço', item.endereco],
      ['Município', item.municipio],
      ['Data', formatarData(item.dataAgendada, true)],
      ['Vistoriador', item.agenteNome],
    ]), item.lat, item.lng));
  }

  const pastas = (['r1', 'r2', 'r3', 'r4'] as const)
    .filter((nivel) => porNivel.has(nivel))
    .map((nivel) => pasta(riskLabel(nivel), porNivel.get(nivel)!));
  if (porNivel.has('sem')) pastas.push(pasta('Sem classificação', porNivel.get('sem')!));
  if (agenda.length) pastas.push(pasta('Agendamentos', agenda));

  const kml = '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>TCS — Vistorias</name>'
    + (['r1', 'r2', 'r3', 'r4', 'sem', 'agenda'] as const).map((id) => estilo(id, COR_HEX[id])).join('')
    + pastas.join('')
    + '</Document></kml>\n';

  return { kml, vistorias, agendamentos: agenda.length, semCoordenada };
}
