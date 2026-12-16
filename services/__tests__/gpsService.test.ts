import * as Location from 'expo-location';
import { medirPosicao, pedirPermissaoGps, ultimaPosicaoAceitavel } from '../gpsService';

jest.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  requestForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
}));

const mock = Location as jest.Mocked<typeof Location>;
const remove = jest.fn();
let emitir: (posicao: any) => void;
const ponto = (accuracy: number, extra: Record<string, unknown> = {}) =>
  ({ coords: { latitude: -19.9, longitude: -43.9, accuracy, altitude: 800 }, timestamp: Date.now(), ...extra });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mock.watchPositionAsync.mockImplementation(async (_opcoes, receber) => { emitir = receber; return { remove }; });
});
afterEach(() => jest.useRealTimers());

it('guarda a melhor leitura, avisa a cada melhora e para ao chegar a 5 m', async () => {
  const vistas: number[] = [];
  const medicao = medirPosicao({ aoMelhorar: l => vistas.push(l.accuracy!) });
  await Promise.resolve();
  [40, 60, 18, 4].forEach(a => emitir(ponto(a)));
  await expect(medicao.resultado).resolves.toMatchObject({ accuracy: 4 });
  expect(vistas).toEqual([40, 18, 4]);
  expect(remove).toHaveBeenCalledTimes(1);
});

it('para quando deixa de melhorar', async () => {
  const medicao = medirPosicao();
  await Promise.resolve();
  emitir(ponto(30));
  jest.advanceTimersByTime(6000);
  await expect(medicao.resultado).resolves.toMatchObject({ accuracy: 30 });
  expect(remove).toHaveBeenCalled();
});

it('no tempo esgotado sem leitura devolve null e encerra a escuta', async () => {
  const medicao = medirPosicao();
  await Promise.resolve();
  jest.advanceTimersByTime(20000);
  await expect(medicao.resultado).resolves.toBeNull();
  expect(remove).toHaveBeenCalled();
});

it('descarta posição simulada, antiga e inválida', async () => {
  const medicao = medirPosicao();
  await Promise.resolve();
  emitir(ponto(2, { mocked: true }));
  emitir(ponto(2, { timestamp: Date.now() - 60000 }));
  emitir(ponto(-1));
  emitir({ coords: { latitude: 200, longitude: 0, accuracy: 2 }, timestamp: Date.now() });
  jest.advanceTimersByTime(20000);
  await expect(medicao.resultado).resolves.toBeNull();
});

it('usar agora só encerra quando há ponto; cancelar antes de a escuta começar também a remove', async () => {
  const medicao = medirPosicao();
  await Promise.resolve();
  medicao.usarAgora();
  expect(remove).not.toHaveBeenCalled();
  emitir(ponto(25));
  medicao.usarAgora();
  await expect(medicao.resultado).resolves.toMatchObject({ accuracy: 25 });

  remove.mockClear();
  const outra = medirPosicao();
  outra.cancelar();
  await expect(outra.resultado).resolves.toBeNull();
  await Promise.resolve();
  expect(remove).toHaveBeenCalledTimes(1);
});

it.each([
  ['iOS sem localização precisa', { ios: { accuracy: 'reduced' } }, true],
  ['Android só aproximada', { android: { accuracy: 'coarse' } }, true],
  ['precisa', { android: { accuracy: 'fine' } }, false],
])('permissão: %s', async (_caso, detalhe, aproximada) => {
  mock.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted', ...detalhe } as any);
  await expect(pedirPermissaoGps()).resolves.toEqual({ concedida: true, aproximada });
});

it.each([
  ['recente e precisa', ponto(10), true],
  ['imprecisa', ponto(80), false],
  ['antiga', ponto(10, { timestamp: 0 }), false],
  ['simulada', ponto(10, { mocked: true }), false],
])('última posição %s', async (_caso, posicao, aceita) => {
  mock.getLastKnownPositionAsync.mockResolvedValue(posicao as any);
  const leitura = await ultimaPosicaoAceitavel();
  expect(leitura !== null).toBe(aceita);
});
