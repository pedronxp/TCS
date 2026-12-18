import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { RiskBadge, RiskPill, RISK_LABELS } from '../RiskBadge';
import { IconTile } from '../IconTile';
import { Segmented } from '../Segmented';
import { InsetGroup, InsetRow } from '../InsetGroup';
import { LargeTitle } from '../LargeTitle';
import { TabBar, badgeText } from '../TabBar';
import { tcTile } from '../../../constants/tokens';

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { Feather: ({ name }: { name: string }) => React.createElement(Text, null, `icon:${name}`) };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));

jest.mock('../../../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: require('../../../constants/Colors').Colors.light,
    isDark: false,
    themeMode: 'light',
  }),
}));

describe('Kit iOS (fase 2)', () => {
  it('usa os rótulos oficiais de risco, sem "Crítico"', () => {
    expect(RISK_LABELS).toEqual({ R1: 'Risco baixo', R2: 'Risco médio', R3: 'Risco alto', R4: 'Risco muito alto' });
    expect(Object.values(RISK_LABELS).join(' ')).not.toMatch(/cr[ií]tico/i);
  });

  it('anuncia código e rótulo do risco', () => {
    const view = render(<><RiskBadge code="R3" /><RiskPill code="R4" withCode /></>);
    expect(view.getByLabelText('R3, Risco alto')).toBeTruthy();
    expect(view.getByText('R4 · Risco muito alto')).toBeTruthy();
  });

  it('dá contorno ao R2 amarelo no tema claro', () => {
    const view = render(<RiskBadge code="R2" testID="r2" />);
    const style = Object.assign({}, ...[view.getByTestId('r2').props.style].flat(3).filter(Boolean));
    expect(style.borderWidth).toBe(1);
  });

  it('pinta o quadrado de ícone com a cor do token', () => {
    const view = render(<IconTile icon="bell" color="red" />);
    expect(view.getByText('icon:bell', { includeHiddenElements: true })).toBeTruthy();
    expect(tcTile.red).toBe('#C62A21');
  });

  it('troca o segmento e marca o selecionado', () => {
    const onChange = jest.fn();
    const view = render(
      <Segmented
        accessibilityLabel="Período"
        value="30d"
        onChange={onChange}
        options={[{ value: '7d', label: '7 dias' }, { value: '30d', label: '30 dias' }]}
      />,
    );
    expect(view.getByRole('tab', { name: '30 dias' }).props.accessibilityState.selected).toBe(true);
    fireEvent.press(view.getByRole('tab', { name: '30 dias' }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.press(view.getByRole('tab', { name: '7 dias' }));
    expect(onChange).toHaveBeenCalledWith('7d');
  });

  it('monta lista agrupada com cabeçalho, rodapé e célula tocável', () => {
    const onPress = jest.fn();
    const view = render(
      <InsetGroup header="Comunicação" footer="Avisos também ficam no sino.">
        <InsetRow title="Avisos" value="2" onPress={onPress} />
        <InsetRow title="Onde ficam os dados" value="Neste aparelho" />
      </InsetGroup>,
    );
    expect(view.getByText('Comunicação')).toBeTruthy();
    expect(view.getByText('icon:chevron-right')).toBeTruthy();
    fireEvent.press(view.getByRole('button', { name: 'Avisos, 2' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('título grande é cabeçalho para o leitor de tela', () => {
    const view = render(<LargeTitle title="Relatórios técnicos" subtitle="7 vistorias" />);
    expect(view.getByRole('header', { name: 'Relatórios técnicos' })).toBeTruthy();
  });

  it('barra de abas: no máximo 5, selo acessível e seleção', () => {
    const onSelect = jest.fn();
    const items = [
      { key: 'inicio', label: 'Início', icon: 'home' as const },
      { key: 'municipios', label: 'Municípios', icon: 'briefcase' as const },
      { key: 'mapa', label: 'Mapa', icon: 'map' as const },
      { key: 'qe', label: 'Qualidade', icon: 'check-square' as const, badge: 5 },
      { key: 'mais', label: 'Mais', icon: 'grid' as const },
      { key: 'extra', label: 'Extra', icon: 'x' as const },
    ];
    const view = render(<TabBar items={items} activeKey="inicio" onSelect={onSelect} />);
    expect(view.getAllByRole('tab')).toHaveLength(5);
    expect(view.queryByText('Extra')).toBeNull();
    expect(view.getByRole('tab', { name: 'Qualidade, 5 não lidos' })).toBeTruthy();
    expect(view.getByRole('tab', { name: 'Início' }).props.accessibilityState.selected).toBe(true);
    fireEvent.press(view.getByRole('tab', { name: 'Mapa' }));
    expect(onSelect).toHaveBeenCalledWith('mapa');
  });

  it('formata o selo', () => {
    expect(badgeText(0)).toBe('');
    expect(badgeText(7)).toBe('7');
    expect(badgeText(140)).toBe('99+');
  });
});
