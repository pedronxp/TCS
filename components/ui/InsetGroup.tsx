// components/ui/InsetGroup.tsx
// Lista agrupada inset do iOS: cabeçalho curto, células brancas com cantos 12, separadores recuados e rodapé explicativo.
import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { SpacingAlias } from '../../constants/Spacing';
import { TabularNums, TextStyles } from '../../constants/Typography';

export interface InsetGroupProps {
  children: React.ReactNode;
  header?: string;
  footer?: string;
  /** Recuo do separador: 16 sem ícone, 58 com IconTile de 30 pt, 64 com RiskBadge de 36 pt. */
  separatorInset?: number;
  style?: ViewStyle;
  testID?: string;
}

export function InsetGroup({ children, header, footer, separatorInset = 16, style, testID }: InsetGroupProps) {
  const { theme } = useTheme();
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.section, style]} testID={testID}>
      {header ? (
        <Text accessibilityRole="header" style={[styles.header, { color: theme.textSecondary }]}>{header}</Text>
      ) : null}
      <View style={[styles.group, { backgroundColor: theme.surface }]}>
        {rows.map((row, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <View style={[styles.sep, { marginLeft: separatorInset, backgroundColor: theme.divider }]} /> : null}
            {row}
          </React.Fragment>
        ))}
      </View>
      {footer ? <Text style={[styles.footer, { color: theme.textSecondary }]}>{footer}</Text> : null}
    </View>
  );
}

export interface InsetRowProps {
  title: string;
  subtitle?: string;
  /** Texto cinza à direita (ex.: "Neste aparelho", "2 de 2"). */
  value?: string;
  /** IconTile, RiskBadge ou avatar. */
  leading?: React.ReactNode;
  /** Elemento à direita no lugar do valor (Switch, pílula). */
  trailing?: React.ReactNode;
  onPress?: () => void;
  /** Mostra a seta. Padrão: só quando há onPress e o tom é normal. */
  chevron?: boolean;
  tone?: 'default' | 'action' | 'danger';
  disabled?: boolean;
  testID?: string;
  accessibilityHint?: string;
  /** Linhas do subtítulo antes de cortar com reticências. 0 mostra o texto inteiro (orientação de segurança nunca é cortada). Padrão 3. */
  subtitleLines?: number;
}

export function InsetRow({
  title, subtitle, value, leading, trailing, onPress, chevron, tone = 'default', disabled, testID, accessibilityHint, subtitleLines = 3,
}: InsetRowProps) {
  const { theme } = useTheme();
  const showChevron = chevron ?? (Boolean(onPress) && tone === 'default');
  const titleColor = tone === 'danger' ? theme.errorText : tone === 'action' ? theme.primaryText : theme.text;
  const content = (
    <>
      {leading}
      <View style={styles.copy}>
        <Text style={[styles.title, { color: titleColor }]} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={subtitleLines === 0 ? undefined : subtitleLines}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={[styles.value, TabularNums, { color: theme.textSecondary }]} numberOfLines={1}>{value}</Text> : null}
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {showChevron ? <Feather name="chevron-right" size={20} color={theme.textTertiary} /> : null}
    </>
  );
  // Uma linha só com ícone de 30 pt fecha em 44 pt (padding menor); com subtítulo ou selo maior, 60.
  const compacta = !subtitle && Boolean(leading);
  const minHeight = subtitle ? 60 : 44;
  if (!onPress) {
    return <View testID={testID} style={[styles.row, { minHeight, ...(compacta ? { paddingVertical: 7 } : null) }]}>{content}</View>;
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.row,
        { minHeight, ...(compacta ? { paddingVertical: 7 } : null) },
        pressed && { backgroundColor: theme.sunken },
        disabled && { opacity: theme.disabledOpacity },
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { marginHorizontal: 16 },
  header: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: 16, marginBottom: 6 },
  group: { borderRadius: SpacingAlias.radiusLg, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth },
  footer: { ...TextStyles.footnote, marginHorizontal: 16, marginTop: 6 },
  // O selo (Badge) se alinha ao topo sozinho; o contêiner o centra na vertical, mesmo com subtítulo.
  trailing: { alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  copy: { flex: 1, minWidth: 0 },
  title: { ...TextStyles.body },
  subtitle: { ...TextStyles.subhead, marginTop: 1 },
  value: { ...TextStyles.body, maxWidth: '45%' },
});
