import { agruparPontos } from '../agruparPontos';

const p = (id: string, lat: number, lng: number) => ({ id, lat, lng });

it('junta vizinhos com o mapa aberto e separa ao aproximar', () => {
  const pontos = [p('a', -19.9, -43.9), p('b', -19.901, -43.901), p('c', -19.5, -43.5)];
  expect(agruparPontos(pontos, 0.1, 0.1).map(g => g.itens.length)).toEqual([2, 1]);
  expect(agruparPontos(pontos, 0.001, 0.001).map(g => g.itens.length)).toEqual([1, 1, 1]);
});

it('a mesma coordenada continua agrupada no maior zoom, para virar lista', () => {
  const [grupo] = agruparPontos([p('a', -19.9, -43.9), p('b', -19.9, -43.9)], 0.0005, 0.0005);
  expect(grupo).toMatchObject({ mesmoLugar: true });
  expect(grupo.itens).toHaveLength(2);
});

it('500 pontos: nenhum se perde e o cálculo é rápido', () => {
  const pontos = Array.from({ length: 500 }, (_, i) => p(String(i), -20 + (i % 25) * 0.01, -44 + Math.floor(i / 25) * 0.01));
  const inicio = Date.now();
  for (const delta of [30, 0.3, 0.05, 0.001]) {
    expect(agruparPontos(pontos, delta, delta).reduce((s, g) => s + g.itens.length, 0)).toBe(500);
  }
  expect(Date.now() - inicio).toBeLessThan(1000);
});
