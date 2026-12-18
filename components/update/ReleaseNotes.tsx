import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TextStyles } from '../../constants/Typography';
import { useTheme } from '../../context/ThemeContext';
import { parseReleaseNotes } from '../../utils/appUpdateRules';
import { InsetGroup } from '../ui';

/** "O que mudou": some quando o servidor não tem o texto desta versão. */
export function ReleaseNotes({ notes }: { notes: string | null | undefined }) {
  const { theme } = useTheme();
  const items = parseReleaseNotes(notes);
  if (!items.length) return null;
  const ink = { Novo: theme.primaryText, Melhoria: theme.successText, 'Correção': theme.warningText };
  return (
    <InsetGroup header="O que mudou" style={styles.group}>
      {items.map((item, index) => (
        <View key={index} style={styles.row}>
          {item.kind ? <Text style={[TextStyles.footnote, styles.kind, { color: ink[item.kind] }]}>{item.kind}</Text> : null}
          <Text style={[TextStyles.subhead, { color: theme.text }]}>{item.text}</Text>
        </View>
      ))}
    </InsetGroup>
  );
}

const styles = StyleSheet.create({
  group: { marginHorizontal: 0 },
  row: { paddingHorizontal: 16, paddingVertical: 10 },
  kind: { fontWeight: '600' },
});
