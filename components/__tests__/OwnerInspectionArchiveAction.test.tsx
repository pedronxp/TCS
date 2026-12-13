import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { OwnerInspectionArchiveAction } from '../OwnerInspectionArchiveAction';
import { ownerMutation } from '../../services/OwnerAdministrationService';
import { confirmSensitiveAction } from '../../services/SensitiveActionService';
jest.mock('../../services/OwnerAdministrationService', () => ({ ownerMutation: jest.fn(), ownerActionError: (e: Error) => e.message }));
jest.mock('../../services/SensitiveActionService', () => ({ confirmSensitiveAction: jest.fn() }));
jest.mock('../../context/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock('../../utils/uuid', () => ({ generateUUID: () => 'operation-1' }));
// A primeira renderização de cada suíte carrega o React Native a frio e passa de 5 s.
jest.setTimeout(60000);
beforeEach(() => jest.clearAllMocks());

it('requires reason and password, then archives and refreshes', async () => {
  const refresh = jest.fn();
  jest.mocked(confirmSensitiveAction).mockResolvedValue(undefined);
  jest.mocked(ownerMutation).mockResolvedValue({ ok: true });
  render(<OwnerInspectionArchiveAction inspectionId="inspection-1" archived={false} onUpdated={refresh} />);
  fireEvent.press(screen.getByText('Excluir vistoria'));
  fireEvent.changeText(screen.getByLabelText('Motivo do arquivamento'), 'Registro duplicado');
  fireEvent.press(screen.getByText('Confirmar exclusão reversível'));
  expect(confirmSensitiveAction).not.toHaveBeenCalled();
  expect(ownerMutation).not.toHaveBeenCalled();
  fireEvent.changeText(screen.getByLabelText('Sua senha'), 'senha-de-teste');
  fireEvent.press(screen.getByText('Confirmar exclusão reversível'));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(confirmSensitiveAction).toHaveBeenCalledWith('senha-de-teste');
  expect(ownerMutation).toHaveBeenCalledWith('set_owner_inspection_archived', { p_inspection_id: 'inspection-1', p_archived: true }, 'Registro duplicado', 'operation-1');
});

it('does not run the action when the password is rejected', async () => {
  const refresh = jest.fn();
  jest.mocked(confirmSensitiveAction).mockRejectedValue(new Error('Senha incorreta.'));
  render(<OwnerInspectionArchiveAction inspectionId="inspection-1" archived={true} onUpdated={refresh} />);
  fireEvent.press(screen.getByText('Restaurar vistoria'));
  fireEvent.changeText(screen.getByLabelText('Motivo do arquivamento'), 'Restaurar registro');
  fireEvent.changeText(screen.getByLabelText('Sua senha'), 'errada');
  fireEvent.press(screen.getByText('Confirmar restauração'));
  expect(await screen.findByText('Senha incorreta.')).toBeTruthy();
  expect(ownerMutation).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
  expect(screen.getByText('Cancelar')).toBeTruthy();
});
