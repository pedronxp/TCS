import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { AppHeader, IconTile, InsetGroup, InsetRow, StateBanner } from '../../../components/ui';
import { TextStyles } from '../../../constants/Typography';

interface FaqItem {
  q: string;
  a: string;
}

const FAQS: FaqItem[] = [
  {
    q: 'Por que aparece "SEMCIDADE" no protocolo?',
    a: 'O município não foi informado durante o preenchimento da vistoria. Verifique os dados da inspeção e corrija o campo Município. Vistorias legadas sem município salvo manterão este valor.',
  },
  {
    q: 'Os 4 caracteres finais são aleatórios?',
    a: 'Não. Eles são derivados do ID interno único da vistoria (UUID). Isso garante que o mesmo registro sempre gere o mesmo protocolo, mesmo se gerado em dispositivos diferentes.',
  },
  {
    q: 'Posso usar o protocolo para pesquisar uma vistoria?',
    a: 'Sim. Na lista de inspeções e no Laudo Técnico, o número de protocolo completo é exibido. Em versões futuras, haverá campo de busca por protocolo.',
  },
  {
    q: 'Por que as letras I, O, 0 e 1 não aparecem no hash?',
    a: 'Para evitar confusão visual entre "I" (i maiúsculo) e "l" (l minúsculo), e entre "O" (letra) e "0" (zero). Todos os caracteres usados são visualmente distintos.',
  },
  {
    q: 'O protocolo muda se eu editar a vistoria?',
    a: 'Não. O protocolo é gerado uma única vez com base no ID imutável da vistoria e sua data. Edições nos campos não alteram o protocolo.',
  },
  {
    q: 'Posso ter dois protocolos iguais?',
    a: 'É muito improvável, mas um hash curto não elimina matematicamente a possibilidade de colisão. O sistema combina cidade, data e 4 caracteres derivados do UUID para reduzir esse risco; a unicidade definitiva deve ser validada no armazenamento.',
  },
];

function FaqRow({ item }: { item: FaqItem }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <TouchableOpacity
      style={styles.faqRow}
      onPress={() => setOpen(o => !o)}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
    >
      <View style={styles.faqHeader}>
        <Text style={[styles.faqQ, { color: theme.text }]}>{item.q}</Text>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSecondary} />
      </View>
      {open && (
        <Text style={[styles.faqA, { color: theme.textSecondary }]}>{item.a}</Text>
      )}
    </TouchableOpacity>
  );
}

export default function ProtocoloDocScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();

  const parte = { backgroundColor: theme.primarySubtle };
  const parteTexto = { color: theme.primaryText };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Protocolo documental"
          subtitle="Identificação oficial das vistorias"
          onBack={() => router.back()}
        />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]} showsVerticalScrollIndicator={false}>

        <View style={styles.padded}>
          <StateBanner
            title="Identificador permanente"
            description="O protocolo é criado ao concluir a vistoria e não muda quando o conteúdo do documento é editado."
            variant="info"
          />
        </View>

        <InsetGroup header="O que é o Protocolo?">
          <View style={styles.cell}>
            <Text style={[styles.body, { color: theme.text }]}>
              O protocolo é o número oficial de identificação de cada vistoria registrada no sistema TCS. Ele aparece no Laudo Técnico, no Relatório de Vistoria e no Termo de Interdição.{'\n\n'}
              Cada vistoria tem um protocolo único, gerado automaticamente no momento em que a inspeção é concluída.
            </Text>
          </View>
        </InsetGroup>

        {/* Anatomia do protocolo */}
        <InsetGroup header="Anatomia do protocolo">
          <View style={[styles.cell, styles.protoPartes]}>
            <View style={[styles.protoParte, parte]}>
              <Text style={[styles.protoParteText, parteTexto]}>TCS</Text>
            </View>
            <Text style={[styles.protoDivider, { color: theme.textSecondary }]}>—</Text>
            <View style={[styles.protoParte, parte]}>
              <Text style={[styles.protoParteText, parteTexto]}>CAMPINAS</Text>
            </View>
            <Text style={[styles.protoDivider, { color: theme.textSecondary }]}>—</Text>
            <View style={[styles.protoParte, parte]}>
              <Text style={[styles.protoParteText, parteTexto]}>20260402</Text>
            </View>
            <Text style={[styles.protoDivider, { color: theme.textSecondary }]}>—</Text>
            <View style={[styles.protoParte, parte]}>
              <Text style={[styles.protoParteText, parteTexto]}>K7MP</Text>
            </View>
          </View>

          {/* Legenda */}
          {[
            { label: 'TCS', desc: 'Prefixo fixo do sistema (Technical Civil Survey)' },
            { label: 'CIDADE', desc: 'Município da vistoria — sem acentos, espaços ou caracteres especiais' },
            { label: 'DATA', desc: 'Data da vistoria no formato AAAAMMDD (ordenável cronologicamente)' },
            { label: 'HASH', desc: '4 caracteres derivados do ID interno. Sem letras I, O nem dígitos 0 e 1' },
          ].map(({ label, desc }) => (
            <InsetRow key={label} title={label} subtitle={desc} />
          ))}
        </InsetGroup>

        {/* Exemplos reais */}
        <InsetGroup header="Exemplos">
          {[
            { proto: 'TCS-CAMPINAS-20260402-K7MP', desc: 'Vistoria em Campinas, dia 02/04/2026' },
            { proto: 'TCS-SAOPAULO-20260315-X3NR', desc: 'Vistoria em São Paulo, dia 15/03/2026' },
            { proto: 'TCS-RIOJANEIRO-20260101-B9QA', desc: 'Vistoria no Rio de Janeiro, dia 01/01/2026' },
            { proto: 'TCS-SEMCIDADE-20260210-M4LF', desc: 'Município não informado — verifique os dados da vistoria' },
          ].map(({ proto, desc }) => (
            <InsetRow
              key={proto}
              title={proto}
              subtitle={desc}
              leading={proto.includes('SEMCIDADE') ? <IconTile icon="alert-triangle" color="orange" /> : undefined}
            />
          ))}
        </InsetGroup>

        {/* Caracteres permitidos no hash */}
        <InsetGroup header="Caracteres do Hash (HASH)">
          <View style={styles.cell}>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              O hash usa apenas os 32 caracteres abaixo — todos visualmente distintos:
            </Text>
            <View style={[styles.charBox, { backgroundColor: theme.background }]}>
              <Text style={[styles.charText, { color: theme.text }]}>
                A B C D E F G H J K L M N P Q R S T U V W X Y Z{'\n'}2 3 4 5 6 7 8 9
              </Text>
            </View>
          </View>
          <View style={styles.cell}>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Letras removidas: <Text style={styles.bold}>I</Text> (confunde com l) e <Text style={styles.bold}>O</Text> (confunde com 0){'\n'}
              Dígitos removidos: <Text style={styles.bold}>0</Text> (confunde com O) e <Text style={styles.bold}>1</Text> (confunde com I)
            </Text>
          </View>
        </InsetGroup>

        {/* FAQ */}
        <InsetGroup header="Perguntas Frequentes">
          {FAQS.map((f, i) => <FaqRow key={i} item={f} />)}
        </InsetGroup>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingTop: 16, paddingBottom: 60, gap: 22 },
  padded: { marginHorizontal: 16 },
  cell: { paddingHorizontal: 16, paddingVertical: 12 },
  body: { ...TextStyles.subhead },
  bold: { fontWeight: '700' },
  // Protocolo visual
  protoPartes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  protoParte: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  protoParteText: { fontWeight: '700', fontSize: 13, letterSpacing: 1 },
  protoDivider: { fontSize: 16, fontWeight: '800' },
  // Chars
  charBox: { borderRadius: 8, padding: 12, marginTop: 10 },
  charText: { fontSize: 13, fontWeight: '700', lineHeight: 22, letterSpacing: 2 },
  // FAQ
  faqRow: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  faqHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  faqQ: { ...TextStyles.body, flex: 1 },
  faqA: { ...TextStyles.subhead, marginTop: 8 },
});
