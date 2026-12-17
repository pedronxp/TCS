import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ExcluirVistoriasModal } from '../ExcluirVistoriasModal';
import { supabase } from '../../utils/supabase';

jest.mock('../../utils/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../../context/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
jest.setTimeout(60000);

const rpc = supabase.rpc as unknown as jest.Mock;
const chamadas = (nome: string) => rpc.mock.calls.filter(([n]) => n === nome);

it('pede a senha uma vez, vale para as próximas e para na falha', async () => {
  const onClose = jest.fn();
  const onExcluidas = jest.fn();
  rpc.mockImplementation(async (nome: string) => ({ data: nome === 'confirm_sensitive_action' ? { ok: true } : null, error: null }));
  const tela = (ids: string[] | null) => <ExcluirVistoriasModal ids={ids} onClose={onClose} onExcluidas={onExcluidas} />;
  const { rerender } = render(tela(['a', 'b']));

  fireEvent.changeText(screen.getByLabelText('Motivo da exclusão'), 'Teste duplicado');
  fireEvent.press(screen.getByText('Mover 2 para a lixeira'));
  expect(rpc).not.toHaveBeenCalled(); // sem senha não sai do lugar
  fireEvent.changeText(screen.getByLabelText('Sua senha'), 'senha-de-teste');
  fireEvent.press(screen.getByText('Mover 2 para a lixeira'));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(onExcluidas).toHaveBeenCalledWith(['a', 'b']);
  expect(chamadas('trash_inspection').map(([, p]) => p)).toEqual([
    { p_inspection_id: 'a', p_reason: 'Teste duplicado' }, { p_inspection_id: 'b', p_reason: 'Teste duplicado' },
  ]);

  // Outra exclusão em seguida: sem senha e com o motivo já escrito.
  rerender(tela(null));
  rerender(tela(['c']));
  expect(screen.queryByLabelText('Sua senha')).toBeNull();
  fireEvent.press(screen.getByText('Mover para a lixeira'));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
  expect(chamadas('confirm_sensitive_action')).toHaveLength(1);

  // O servidor decide: confirmação vencida volta a pedir a senha, sem perder a que já foi.
  rerender(tela(null));
  rpc.mockImplementation(async (nome: string, p: { p_inspection_id?: string }) => ({
    data: nome === 'confirm_sensitive_action' ? { ok: true } : null,
    error: p.p_inspection_id === 'e' ? { message: 'aal2_required' } : null,
  }));
  rerender(tela(['d', 'e']));
  fireEvent.press(screen.getByText('Mover 2 para a lixeira'));
  expect(await screen.findByLabelText('Sua senha')).toBeTruthy();
  expect(onExcluidas).toHaveBeenLastCalledWith(['d']);
  expect(screen.getByText(/^1 excluída/)).toBeTruthy();
  expect(onClose).toHaveBeenCalledTimes(2);
});
