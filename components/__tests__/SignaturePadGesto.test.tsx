import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SignaturePad } from '../SignaturePad';
import type { SignatureStroke } from '../../types/documentAcknowledgement';

jest.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('../../constants/Colors').Colors.light }),
}));

const touch = {
  touchActive: true, startPageX: 0, startPageY: 0, startTimeStamp: 1, currentPageX: 0, currentPageY: 0,
  currentTimeStamp: 1, previousPageX: 0, previousPageY: 0, previousTimeStamp: 1,
};
const touchHistory = { touchBank: [touch], numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: 1 };
let relogio = 1;
/** Área de 200 × 100 cujo canto está em (50, 300) na tela. */
const toque = (x: number, y: number) => ({
  nativeEvent: { locationX: x, locationY: y, pageX: 50 + x, pageY: 300 + y, identifier: 1 },
  // O PanResponder ignora movimento sem carimbo de tempo novo.
  touchHistory: { ...touchHistory, mostRecentTimeStamp: ++relogio },
});

function montar(value: SignatureStroke[] = []) {
  const onChange = jest.fn();
  const onInteractionChange = jest.fn();
  const tela = render(<SignaturePad value={value} onChange={onChange} onInteractionChange={onInteractionChange} />);
  const area = tela.getByLabelText('Área para assinatura manuscrita');
  fireEvent(area, 'layout', { nativeEvent: { layout: { width: 200, height: 100 } } });
  const gesto = (nome: string, x: number, y: number) => fireEvent(area, nome, toque(x, y));
  return { tela, gesto, onChange, onInteractionChange };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('avisa o pai uma única vez por traço, só ao soltar, com o último ponto', () => {
  const { gesto, onChange } = montar();
  gesto('responderGrant', 20, 20);
  for (let x = 30; x <= 100; x += 10) gesto('responderMove', x, 40);
  act(() => { jest.advanceTimersByTime(50); });
  expect(onChange).not.toHaveBeenCalled();
  gesto('responderRelease', 110, 50);
  expect(onChange).toHaveBeenCalledTimes(1);
  const pontos = onChange.mock.calls[0][0][0].points;
  expect(pontos).toHaveLength(10);
  expect(pontos[0]).toEqual({ x: 0.1, y: 0.2 });
  expect(pontos[9]).toEqual({ x: 0.55, y: 0.5 });
});

it('usa a posição na tela quando locationX salta para outra view', () => {
  const { tela, gesto, onChange } = montar();
  gesto('responderGrant', 20, 20);
  fireEvent(tela.getByLabelText('Área para assinatura manuscrita'), 'responderMove', {
    nativeEvent: { locationX: 3, locationY: 3, pageX: 150, pageY: 350, identifier: 1 }, touchHistory: { ...touchHistory, mostRecentTimeStamp: ++relogio },
  });
  gesto('responderTerminate', 0, 0);
  expect(onChange.mock.calls[0][0][0].points).toEqual([{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.5 }]);
});

it('gesto interrompido ou tela fechada no meio não perdem o traço', () => {
  const interrompido = montar();
  interrompido.gesto('responderGrant', 20, 20);
  interrompido.gesto('responderMove', 60, 20);
  interrompido.gesto('responderTerminate', 60, 20);
  expect(interrompido.onChange).toHaveBeenCalledTimes(1);
  expect(interrompido.onInteractionChange).toHaveBeenLastCalledWith(false);

  const fechado = montar();
  fechado.gesto('responderGrant', 20, 20);
  fechado.gesto('responderMove', 60, 20);
  fechado.tela.unmount();
  expect(fechado.onChange).toHaveBeenCalledTimes(1);
  expect(fechado.onChange.mock.calls[0][0][0].points).toHaveLength(2);
  expect(fechado.onInteractionChange).toHaveBeenLastCalledWith(false);
});

it('um toque simples vira um ponto', () => {
  const { gesto, onChange } = montar();
  gesto('responderGrant', 100, 50);
  gesto('responderRelease', 100, 50);
  expect(onChange.mock.calls[0][0]).toEqual([{ points: [{ x: 0.5, y: 0.5 }] }]);
});

it('desfaz só o último traço e limpa tudo, mantendo os anteriores intactos', () => {
  const dois = [{ points: [{ x: 0.1, y: 0.1 }] }, { points: [{ x: 0.2, y: 0.2 }] }];
  const { tela, onChange } = montar(dois);
  fireEvent.press(tela.getByLabelText('Desfazer último traço'));
  expect(onChange).toHaveBeenLastCalledWith([dois[0]]);
  fireEvent.press(tela.getByLabelText('Limpar assinatura'));
  expect(onChange).toHaveBeenLastCalledWith([]);
});

it('não passa de 80 traços', () => {
  const cheio = Array.from({ length: 80 }, () => ({ points: [{ x: 0.1, y: 0.1 }] }));
  const { gesto, onChange } = montar(cheio);
  gesto('responderGrant', 20, 20);
  gesto('responderMove', 60, 20);
  gesto('responderRelease', 60, 20);
  expect(onChange).not.toHaveBeenCalled();
});
