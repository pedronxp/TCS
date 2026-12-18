import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { AppHeader } from '../AppHeader';
import { Button } from '../Button';
import { MetricCard } from '../MetricCard';
import { OptionSheet } from '../OptionSheet';
import { FormSheet } from '../FormSheet';
import { ActionMenu } from '../ActionMenu';
import { FormField } from '../FormField';
import { ToastProvider, useToast } from '../Toast';
import { Switch } from '../Switch';
import { StateBanner } from '../StateBanner';
import { Text } from 'react-native';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light' },
}));

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { Feather: ({ name }: { name: string }) => React.createElement(Text, null, name) };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../../../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: require('../../../constants/Colors').Colors.light,
    isDark: false,
    themeMode: 'light',
  }),
}));

describe('base compartilhada do app (cabeçalho, cartões, folhas, menu e aviso)', () => {
  it('AppHeader: detalhe com voltar e rótulo; lista com título grande; X para sair do fluxo', () => {
    const onBack = jest.fn();
    const onClose = jest.fn();
    const detail = render(<AppHeader title="Resultado" onBack={onBack} backLabel="Vistorias" onClose={onClose} />);
    fireEvent.press(detail.getByLabelText('Voltar para Vistorias'));
    fireEvent.press(detail.getByLabelText('Fechar'));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(detail.getByText('Vistorias')).toBeTruthy();

    const list = render(<AppHeader title="Vistorias" subtitle="12 registros" />);
    const title = list.getByText('Vistorias');
    expect(title.props.accessibilityRole).toBe('header');
    expect(StyleFlat(title.props.style).fontSize).toBe(34);
    expect(list.getByText('12 registros')).toBeTruthy();

    // Sem rótulo, a seta continua com o nome acessível de sempre.
    const plain = render(<AppHeader title="Perfil" onBack={onBack} />);
    expect(plain.getByLabelText('Voltar')).toBeTruthy();
  });

  it('Button: CTA grande com 50 pt (toque ≥ 44) e variante tinted', () => {
    const onPress = jest.fn();
    const view = render(<Button label="Continuar" size="lg" variant="tinted" onPress={onPress} />);
    const button = view.getByRole('button', { name: 'Continuar' });
    const style = StyleFlat(typeof button.props.style === 'function' ? button.props.style({ pressed: false }) : button.props.style);
    expect(style.minHeight).toBe(50);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('MetricCard: rótulo, número e nota; tocável quando abre algo', () => {
    const onPress = jest.fn();
    const view = render(<MetricCard icon="users" label="Usuários" value={24} unit="de 30" detail="2 convites" onPress={onPress} />);
    fireEvent.press(view.getByRole('button', { name: 'Usuários: 24 de 30. 2 convites' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(view.getByText('24')).toBeTruthy();
    expect(view.getByText('2 convites')).toBeTruthy();

    // Sem onPress é só texto, sem papel de botão.
    const still = render(<MetricCard label="Chamados" value={3} />);
    expect(still.queryByRole('button')).toBeNull();
  });

  it('MetricCard: R3 usa a tinta laranja oficial, não a vermelha', () => {
    const { Colors } = require('../../../constants/Colors');
    const view = render(<MetricCard label="Risco alto" value={9} tone="r3" />);
    expect(StyleFlat(view.getByText('Risco alto').props.style).color).toBe(Colors.light.riscoR3Text);
    expect(Colors.light.riscoR3Text).not.toBe(Colors.light.riscoR4Text);
  });

  it('OptionSheet: padrão escolhe na hora; com onConfirm só vale em OK; Cancelar fecha sem escolher', () => {
    const onSelect = jest.fn();
    const onDismiss = jest.fn();
    const options = [
      { key: 'a', title: 'Todos', selected: true },
      { key: 'r4', title: 'Risco muito alto', meta: '4' },
    ];
    const instant = render(<OptionSheet visible title="Risco" options={options} onSelect={onSelect} onDismiss={onDismiss} footer="Filtra a lista." />);
    expect(instant.queryByLabelText('OK')).toBeNull();
    expect(instant.getByText('Filtra a lista.')).toBeTruthy();
    fireEvent.press(instant.getByText('Risco muito alto'));
    expect(onSelect).toHaveBeenCalledWith('r4');
    fireEvent.press(instant.getByLabelText('Cancelar'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    instant.unmount();

    const onConfirm = jest.fn();
    onSelect.mockClear();
    const confirming = render(<OptionSheet visible title="Risco" options={options} onSelect={onSelect} onDismiss={onDismiss} onConfirm={onConfirm} />);
    fireEvent.press(confirming.getByText('Risco muito alto'));
    expect(onSelect).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.press(confirming.getByLabelText('OK'));
    expect(onConfirm).toHaveBeenCalledWith('r4');
  });

  it('FormSheet: confirmar fica desligado até o formulário valer e bloqueia durante o envio', () => {
    const onSubmit = jest.fn();
    const onCancel = jest.fn();
    const view = render(
      <FormSheet visible title="Nova tarefa" onCancel={onCancel} onSubmit={onSubmit} submitDisabled error="Sem conexão">
        <Text>campos</Text>
      </FormSheet>,
    );
    fireEvent.press(view.getByLabelText('Salvar'));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(view.getByText('Sem conexão')).toBeTruthy();
    fireEvent.press(view.getByLabelText('Cancelar'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    view.rerender(
      <FormSheet visible title="Nova tarefa" onCancel={onCancel} onSubmit={onSubmit}>
        <Text>campos</Text>
      </FormSheet>,
    );
    fireEvent.press(view.getByLabelText('Salvar'));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    view.rerender(
      <FormSheet visible title="Nova tarefa" onCancel={onCancel} onSubmit={onSubmit} submitting>
        <Text>campos</Text>
      </FormSheet>,
    );
    fireEvent.press(view.getByLabelText('Salvar'));
    fireEvent.press(view.getByLabelText('Cancelar'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('ActionMenu: fecha o menu e só então executa a ação; Cancelar não executa nada', () => {
    const order: string[] = [];
    const onDismiss = jest.fn(() => order.push('fechou'));
    const onDelete = jest.fn(() => order.push('excluiu'));
    const view = render(
      <ActionMenu
        visible
        title="Tarefa"
        onDismiss={onDismiss}
        actions={[
          { key: 'edit', label: 'Editar', icon: 'edit-2', onPress: () => order.push('editou') },
          { key: 'delete', label: 'Excluir', icon: 'trash-2', destructive: true, onPress: onDelete },
          { key: 'off', label: 'Indisponível', disabled: true, onPress: () => order.push('nunca') },
        ]}
      />,
    );
    fireEvent.press(view.getByLabelText('Excluir'));
    expect(order).toEqual(['fechou', 'excluiu']);
    fireEvent.press(view.getByLabelText('Indisponível'));
    expect(order).not.toContain('nunca');
    fireEvent.press(view.getByLabelText('Cancelar'));
    expect(order).toEqual(['fechou', 'excluiu', 'fechou']);
  });

  it('FormField estilo Ajustes: rótulo à esquerda e "Obrigatório" no lugar do asterisco', () => {
    const onChangeText = jest.fn();
    const view = render(<FormField variant="settings" label="Endereço" required value="" onChangeText={onChangeText} error="Informe o endereço" />);
    expect(view.getByPlaceholderText('Obrigatório')).toBeTruthy();
    expect(view.queryByText('*')).toBeNull();
    fireEvent.changeText(view.getByLabelText('Endereço'), 'Rua A');
    expect(onChangeText).toHaveBeenCalledWith('Rua A');
    expect(view.getByText('Informe o endereço')).toBeTruthy();
  });

  it('FormField padrão continua igual (rótulo acima, asterisco de obrigatório)', () => {
    const view = render(<FormField label="Nome" required value="" onChangeText={() => undefined} />);
    expect(view.getByText('Nome', { exact: false })).toBeTruthy();
    expect(view.getByText('*', { exact: false })).toBeTruthy();
  });

  it('Toast: aparece, é anunciado como alerta, fecha ao toque e some sozinho', () => {
    jest.useFakeTimers();
    try {
      let api!: ReturnType<typeof useToast>;
      function Grab() { api = useToast(); return null; }
      const view = render(<ToastProvider><Grab /></ToastProvider>);
      act(() => api.show('Tarefa criada', { tone: 'success' }));
      expect(view.getByRole('alert')).toBeTruthy();
      expect(view.getByText('Tarefa criada')).toBeTruthy();
      fireEvent.press(view.getByRole('alert'));
      expect(view.queryByText('Tarefa criada')).toBeNull();

      act(() => api.show('Salvo no aparelho'));
      expect(view.getByText('Salvo no aparelho')).toBeTruthy();
      act(() => { jest.advanceTimersByTime(3100); });
      expect(view.queryByText('Salvo no aparelho')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('Switch: papel de interruptor, estado e nome acessível; muda ao tocar', () => {
    const onValueChange = jest.fn();
    const view = render(<Switch accessibilityLabel="Registrar testemunha presente" value={false} onValueChange={onValueChange} />);
    const control = view.getByRole('switch', { name: 'Registrar testemunha presente' });
    expect(control.props.accessibilityState.checked).toBe(false);
    fireEvent(control, 'valueChange', true);
    expect(onValueChange).toHaveBeenCalledWith(true);
  });

  it('StateBanner neutro para avisos sem urgência', () => {
    const view = render(<StateBanner variant="neutral" title="Disponível offline" description="Continua sem conexão." />);
    expect(view.getByText('Disponível offline')).toBeTruthy();
  });

  it('useToast fora do provider não quebra a tela', () => {
    let api!: ReturnType<typeof useToast>;
    function Grab() { api = useToast(); return null; }
    render(<Grab />);
    expect(() => api.show('sem provider')).not.toThrow();
  });
});

function StyleFlat(style: unknown): Record<string, any> {
  const out: Record<string, any> = {};
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.assign(out, value);
  };
  walk(style);
  return out;
}
