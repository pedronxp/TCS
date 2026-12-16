import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '../../../utils/supabase';
import { Spacing } from '../../../constants/Spacing';
import { router } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { AppHeader, IconTile, InsetGroup, InsetRow } from '../../../components/ui';
import { TextStyles } from '../../../constants/Typography';

interface FaqItem {
  q: string;
  a: string;
}

const FAQS: FaqItem[] = [
  {
    q: 'Quem emite o protocolo?',
    a: 'O servidor, ao concluir a vistoria, em sequência dentro da série do município e do ano. O aplicativo nunca inventa um número no aparelho.',
  },
  {
    q: 'E se a vistoria for feita sem internet?',
    a: 'Enquanto não sincroniza, a vistoria mostra "Protocolo pendente de sincronização". O número oficial aparece assim que o aparelho envia o registro.',
  },
  {
    q: 'Posso usar o protocolo para pesquisar uma vistoria?',
    a: 'Sim. Na lista de vistorias e no Laudo Técnico, o protocolo completo é exibido. Em versões futuras, haverá campo de busca por protocolo.',
  },
  {
    q: 'O protocolo muda se eu editar a vistoria?',
    a: 'Não. O protocolo é emitido uma única vez; editar os campos do documento não o altera.',
  },
  {
    q: 'Posso ter dois protocolos iguais?',
    a: 'Não. O banco recusa números repetidos e a sequência de cada série e ano é controlada pelo servidor.',
  },
  {
    q: 'E os protocolos que já foram emitidos no formato antigo?',
    a: 'Continuam válidos e não são renumerados. Eles convivem com os novos na lista e nos documentos.',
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

  // Exemplo real: o protocolo mais recente visível a esta conta (nunca um número fixo).
  const [exemplo, setExemplo] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const { data } = await supabase.from('vistorias').select('protocolo').not('protocolo', 'is', null).order('dataVistoria', { ascending: false }).limit(1);
        const valor = (data as { protocolo?: string }[] | null)?.[0]?.protocolo;
        if (vivo && valor && /^TCS-[A-Z]{3}-\d{4}-\d{6}$/.test(valor)) setExemplo(valor);
      } catch { /* sem conexão: a anatomia continua sem exemplo */ }
    })();
    return () => { vivo = false; };
  }, []);
  const partes = exemplo ? exemplo.split('-') : ['TCS', 'SÉRIE', 'ANO', 'NÚMERO'];
  const copiar = async () => {
    if (!exemplo) return;
    await Clipboard.setStringAsync(exemplo);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const parte = { backgroundColor: theme.primarySubtle };
  const parteTexto = { color: theme.primaryText };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Protocolo documental"
        backLabel="Início"
        onBack={() => router.back()}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]} showsVerticalScrollIndicator={false}>

        <View style={[styles.padded, styles.cabecalho]}>
          <IconTile icon="hash" color="blue" size={44} />
          <View style={{ flex: 1 }}>
            <Text style={[TextStyles.headline, { color: theme.text }]}>Identificação oficial das vistorias</Text>
            <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Emitido pelo servidor ao concluir a vistoria</Text>
          </View>
        </View>

        <InsetGroup header="O que é o protocolo?" footer="É permanente: editar o documento não o altera.">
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
            {partes.map((texto, i) => (
              <React.Fragment key={i}>
                {i > 0 ? <Text style={[styles.protoDivider, { color: theme.textSecondary }]}>—</Text> : null}
                <View style={[styles.protoParte, parte]}>
                  <Text style={[styles.protoParteText, parteTexto]}>{texto}</Text>
                </View>
              </React.Fragment>
            ))}
          </View>

          {/* Legenda */}
          {[
            { label: 'TCS', desc: 'Prefixo fixo do sistema' },
            { label: 'SÉRIE', desc: 'Série do município (por exemplo CAT, UBA, AST). Contas individuais usam IND' },
            { label: 'ANO', desc: 'Ano em que o protocolo foi emitido' },
            { label: 'NÚMERO', desc: 'Sequência de 6 dígitos dentro da série e do ano, emitida pelo servidor' },
          ].map(({ label, desc }) => (
            <InsetRow key={label} title={label} subtitle={desc} />
          ))}
        </InsetGroup>

        {exemplo ? (
          <InsetGroup header="Exemplo do seu município" footer="Toque para copiar.">
            <InsetRow
              title={exemplo}
              subtitle={copiado ? 'Protocolo copiado' : 'Último protocolo emitido para o seu município'}
              onPress={() => void copiar()}
              chevron={false}
              trailing={<Feather name={copiado ? 'check' : 'copy'} size={18} color={theme.primaryText} />}
            />
          </InsetGroup>
        ) : null}

        <InsetGroup header="Protocolos antigos">
          <View style={styles.cell}>
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              Vistorias emitidas antes desta numeração continuam com o protocolo que já têm. Eles seguem válidos e não são renumerados.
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
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: 12 },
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
