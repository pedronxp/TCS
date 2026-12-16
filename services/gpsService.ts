/**
 * Leitura de GPS única do app. A primeira posição costuma ser a pior: escuta o
 * aparelho, guarda a melhor leitura e para quando ela é boa o bastante, quando
 * deixa de melhorar ou no limite de tempo. A escuta é sempre encerrada.
 */
import * as Location from 'expo-location';
import { normalizeCoordinatePair } from '../utils/coordinateUtils';

export const PRECISAO_ALVO_M = 5;
/** Acima disto a tela avisa e sugere céu aberto ou ajuste no mapa. */
export const PRECISAO_ATENCAO_M = 20;
const LIMITE_MS = 20_000;
const SEM_MELHORA_MS = 6_000;
/** Leitura feita antes disto (guardada pelo sistema) não vale como nova. */
const TOLERANCIA_ANTIGA_MS = 10_000;
const IDADE_MAXIMA_ULTIMA_POSICAO_MS = 15 * 60 * 1000;
const PRECISAO_MAXIMA_ULTIMA_POSICAO_M = 50;

export interface LeituraGps {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  timestamp: number;
}

export interface PermissaoGps {
  concedida: boolean;
  /** iOS sem "Localização Precisa" ou Android só com localização aproximada. */
  aproximada: boolean;
}

export async function pedirPermissaoGps(): Promise<PermissaoGps> {
  try {
    const resposta = await Location.requestForegroundPermissionsAsync();
    return {
      concedida: resposta.status === 'granted',
      aproximada: resposta.ios?.accuracy === 'reduced' || resposta.android?.accuracy === 'coarse',
    };
  } catch {
    return { concedida: false, aproximada: false };
  }
}

/** Descarta leitura simulada ou inválida. */
function aproveitar(posicao: Location.LocationObject | null | undefined): LeituraGps | null {
  if (!posicao || posicao.mocked) return null;
  const par = normalizeCoordinatePair(posicao.coords.latitude, posicao.coords.longitude);
  const { accuracy, altitude } = posicao.coords;
  if (!par || (typeof accuracy === 'number' && (!Number.isFinite(accuracy) || accuracy < 0))) return null;
  return {
    latitude: par.latitude,
    longitude: par.longitude,
    accuracy: accuracy ?? null,
    altitude: typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : null,
    timestamp: posicao.timestamp,
  };
}

export interface Medicao {
  /** Melhor leitura; null se nenhuma serviu ou se a medição foi cancelada. */
  resultado: Promise<LeituraGps | null>;
  /** Encerra já com o melhor ponto obtido; sem ponto ainda, continua medindo. */
  usarAgora(): void;
  /** Encerra sem resultado (saída da tela, nova medição). */
  cancelar(): void;
}

export function medirPosicao(opcoes: {
  aoMelhorar?: (leitura: LeituraGps) => void;
  limiteMs?: number;
  /** Sem leitura nenhuma no limite, espera até aqui pela primeira. */
  limiteSemLeituraMs?: number;
  semMelhoraMs?: number;
} = {}): Medicao {
  const inicio = Date.now();
  let melhor: LeituraGps | null = null;
  let assinatura: { remove(): void } | null = null;
  let parado = false;
  let estagnado: ReturnType<typeof setTimeout> | undefined;
  let concluir!: (leitura: LeituraGps | null) => void;
  const resultado = new Promise<LeituraGps | null>(resolve => { concluir = resolve; });

  const encerrar = (leitura: LeituraGps | null) => {
    if (parado) return;
    parado = true;
    clearTimeout(limite);
    clearTimeout(estagnado);
    assinatura?.remove();
    concluir(leitura);
  };
  const limiteMs = opcoes.limiteMs ?? LIMITE_MS;
  let esperandoPrimeira = false;
  let limite = setTimeout(() => {
    const resto = (opcoes.limiteSemLeituraMs ?? limiteMs) - limiteMs;
    if (melhor || resto <= 0) return encerrar(melhor);
    esperandoPrimeira = true;
    limite = setTimeout(() => encerrar(melhor), resto);
  }, limiteMs);

  const receber = (posicao: Location.LocationObject) => {
    if (parado) return;
    const leitura = aproveitar(posicao);
    if (!leitura || leitura.timestamp < inicio - TOLERANCIA_ANTIGA_MS) return;
    if (melhor && (leitura.accuracy ?? Infinity) >= (melhor.accuracy ?? Infinity)) return;
    melhor = leitura;
    opcoes.aoMelhorar?.(leitura);
    if (esperandoPrimeira || (leitura.accuracy !== null && leitura.accuracy <= PRECISAO_ALVO_M)) return encerrar(leitura);
    clearTimeout(estagnado);
    estagnado = setTimeout(() => encerrar(melhor), opcoes.semMelhoraMs ?? SEM_MELHORA_MS);
  };

  Promise.resolve(Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 500, distanceInterval: 0 },
    receber,
  )).then(nova => {
    // A tela pode ter saído antes de a escuta começar.
    if (parado) nova?.remove();
    else assinatura = nova;
  }).catch(() => encerrar(melhor));

  return {
    resultado,
    usarAgora: () => { if (melhor) encerrar(melhor); },
    cancelar: () => encerrar(null),
  };
}

/**
 * Última posição do sistema, só se recente e, sem `qualquerPrecisao`, precisa o
 * bastante. Quem a usar precisa identificá-la: não é medida na hora.
 */
export async function ultimaPosicaoAceitavel(opcoes: { qualquerPrecisao?: boolean } = {}): Promise<LeituraGps | null> {
  try {
    const leitura = aproveitar(await Location.getLastKnownPositionAsync());
    if (!leitura) return null;
    if (!opcoes.qualquerPrecisao && (leitura.accuracy === null || leitura.accuracy > PRECISAO_MAXIMA_ULTIMA_POSICAO_M)) return null;
    return Date.now() - leitura.timestamp <= IDADE_MAXIMA_ULTIMA_POSICAO_MS ? leitura : null;
  } catch {
    return null;
  }
}
