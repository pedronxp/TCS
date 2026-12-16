import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TermoInterdicaoModal, type TermoInterdicaoCampos } from '../TermoInterdicaoModal';

jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn().mockResolvedValue(undefined), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('../../constants/Colors').Colors.light, isDark: false, themeMode: 'light' }),
}));

const vazio: TermoInterdicaoCampos = {
  nomeNotificado: '', cpfNotificado: '', enderecoRua: '', enderecoNumero: '', complemento: '', bairro: '', cidade: '', telefone: '',
};

function montar(extra: Partial<React.ComponentProps<typeof TermoInterdicaoModal>> = {}) {
  const props = {
    visible: true,
    form: vazio,
    onField: jest.fn(),
    exigirCpf: false,
    onCpfChange: jest.fn(),
    onPhoneChange: jest.fn(),
    onClose: jest.fn(),
    onConfirm: jest.fn(),
    ...extra,
  };
  render(<TermoInterdicaoModal {...props} />);
  return props;
}

/**
 * Contrato que as três cópias antigas (Resultado, Laudo e Relatório) tinham em comum e que não pode mudar:
 * os mesmos campos, com os mesmos limites, e o CPF só quando a equipe TCS exige.
 */
describe('Termo de Interdição (uma cópia só)', () => {
  it('mostra os mesmos campos de antes e esconde o CPF quando não é exigido', () => {
    montar();
    for (const campo of ['Nome do Notificado', 'Rua', 'Nº', 'Complemento', 'Bairro', 'Cidade', 'Telefone']) {
      expect(screen.getByLabelText(campo)).toBeTruthy();
    }
    expect(screen.queryByLabelText('CPF')).toBeNull();
  });

  it('com "Exigir CPF" ligado mostra o CPF com máscara de 14 e erro do próprio campo', () => {
    const props = montar({ exigirCpf: true, cpfErro: 'CPF inválido' });
    const cpf = screen.getByLabelText('CPF');
    expect(cpf.props.maxLength).toBe(14);
    expect(cpf.props.keyboardType).toBe('numeric');
    expect(screen.getByText('CPF inválido')).toBeTruthy();
    fireEvent.changeText(cpf, '12345678909');
    expect(props.onCpfChange).toHaveBeenCalledWith('12345678909');
  });

  it('telefone mantém teclado e limite; os demais campos devolvem o texto à tela', () => {
    const props = montar();
    const telefone = screen.getByLabelText('Telefone');
    expect(telefone.props.maxLength).toBe(15);
    expect(telefone.props.keyboardType).toBe('phone-pad');
    fireEvent.changeText(telefone, '35999990000');
    expect(props.onPhoneChange).toHaveBeenCalledWith('35999990000');
    fireEvent.changeText(screen.getByLabelText('Nome do Notificado'), 'Maria');
    expect(props.onField).toHaveBeenCalledWith('nomeNotificado', 'Maria');
    expect(screen.getByLabelText('Nº').props.keyboardType).toBe('numeric');
  });

  it('o nome obrigatório mostra o erro no campo; Gerar termo e Cancelar chamam as telas', () => {
    const props = montar({ nomeErro: true, protocolo: 'Protocolo pendente de sincronização' });
    expect(screen.getByText('Campo obrigatório')).toBeTruthy();
    expect(screen.getByText(/Protocolo pendente de sincronização/)).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Gerar termo'));
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByLabelText('Voltar para Cancelar'));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
