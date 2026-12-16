import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { Spacing } from '../constants/Spacing';
import { TextStyles } from '../constants/Typography';
import { AppHeader, Button, FormField, InsetGroup, RiskBadge, type RiskCode } from './ui';

/** Campos do notificado e do imóvel, iguais em Resultado, Laudo e Relatório. */
export interface TermoInterdicaoCampos {
  nomeNotificado: string;
  cpfNotificado: string;
  enderecoRua: string;
  enderecoNumero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  telefone: string;
}

export type TermoInterdicaoCampo = Exclude<keyof TermoInterdicaoCampos, 'cpfNotificado' | 'telefone'>;

export interface TermoInterdicaoModalProps {
  visible: boolean;
  form: TermoInterdicaoCampos;
  /** Texto, sem máscara, de cada campo comum (nome, rua, número, complemento, bairro, cidade). */
  onField: (campo: TermoInterdicaoCampo, valor: string) => void;
  /** O CPF só aparece quando a equipe TCS ligou "Exigir CPF" no modelo do termo. */
  exigirCpf: boolean;
  cpfErro?: string;
  nomeErro?: boolean;
  /** Recebem o texto digitado; a máscara continua a cargo de cada tela (as regras não mudam). */
  onCpfChange: (texto: string) => void;
  onPhoneChange: (texto: string) => void;
  onClose: () => void;
  onConfirm: () => void;
  /** Protocolo oficial (ou a mensagem de pendência) para o rodapé; nunca o id interno. */
  protocolo?: string;
  /** Faixa do risco no alto: selo, nível e endereço da vistoria. Opcional; sem ela a faixa não aparece. */
  riscoCodigo?: RiskCode | null;
  riscoLabel?: string;
  endereco?: string;
}

/**
 * Formulário do Termo de Interdição. Uma só cópia para as três telas: o conteúdo, as condições (CPF opcional,
 * telefone, campos obrigatórios) e as validações continuam nas telas; aqui só mora a apresentação.
 */
export function TermoInterdicaoModal({
  visible, form, onField, exigirCpf, cpfErro, nomeErro, onCpfChange, onPhoneChange, onClose, onConfirm, protocolo,
  riscoCodigo, riscoLabel, endereco,
}: TermoInterdicaoModalProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <KeyboardAvoidingView style={[styles.root, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppHeader
        title="Termo de Interdição"
        subtitle={protocolo}
        backLabel="Cancelar"
        backAccessibilityLabel="Cancelar"
        onBack={onClose}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {riscoCodigo || riscoLabel || endereco ? (
        <View style={[styles.faixa, riscoCodigo ? { backgroundColor: (theme as any)[`risco${riscoCodigo}Light`], borderRadius: 14, padding: Spacing[3] } : null]}>
          {riscoCodigo ? <RiskBadge code={riscoCodigo} size={44} /> : null}
          <View style={{ flex: 1 }}>
            {riscoLabel ? <Text style={[TextStyles.headline, { color: theme.text }]}>{riscoLabel}</Text> : null}
            {endereco ? <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={2}>{endereco}</Text> : null}
          </View>
        </View>
      ) : null}
      <InsetGroup header="Notificado">
        <FormField
          variant="settings"
          label="Nome"
          accessibilityLabel="Nome do Notificado"
          required
          valueAlign="start"
          quietPlaceholder
          placeholder="Nome completo"
          error={nomeErro ? 'Campo obrigatório' : undefined}
          value={form.nomeNotificado}
          onChangeText={t => onField('nomeNotificado', t)}
        />
        {exigirCpf ? (
          <FormField
            variant="settings"
            label="CPF"
            required
            valueAlign="start"
            error={cpfErro}
            placeholder="000.000.000-00"
            keyboardType="numeric"
            maxLength={14}
            value={form.cpfNotificado}
            onChangeText={onCpfChange}
          />
        ) : null}
        <FormField
          variant="settings"
          label="Telefone"
          valueAlign="start"
          placeholder="(00) 00000-0000"
          keyboardType="phone-pad"
          maxLength={15}
          value={form.telefone}
          onChangeText={onPhoneChange}
        />
      </InsetGroup>
      <InsetGroup header="Imóvel">
        <FormField variant="settings" valueAlign="start" label="Rua" placeholder="Logradouro" value={form.enderecoRua} onChangeText={t => onField('enderecoRua', t)} />
        <FormField variant="settings" valueAlign="start" label="Nº" accessibilityLabel="Nº" placeholder="Nº" keyboardType="numeric" value={form.enderecoNumero} onChangeText={t => onField('enderecoNumero', t)} />
        <FormField variant="settings" valueAlign="start" label="Complemento" placeholder="Apto, Bloco..." value={form.complemento} onChangeText={t => onField('complemento', t)} />
        <FormField variant="settings" valueAlign="start" label="Bairro" placeholder="Bairro" value={form.bairro} onChangeText={t => onField('bairro', t)} />
        <FormField variant="settings" valueAlign="start" label="Cidade" placeholder="Município" value={form.cidade} onChangeText={t => onField('cidade', t)} />
      </InsetGroup>
      <Text style={[TextStyles.footnote, { color: theme.textSecondary, marginHorizontal: Spacing[4] }]}>
        {exigirCpf ? 'Entram no PDF os dados do notificado e do imóvel, o protocolo e a assinatura do agente. O CPF segue a configuração do município.' : 'Entram no PDF os dados do notificado e do imóvel, o protocolo e a assinatura do agente.'}
      </Text>
      </ScrollView>
      <View style={[styles.footer, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}>
        <Button label="Gerar termo" onPress={onConfirm} fullWidth size="lg" />
      </View>
    </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: Spacing[4], gap: Spacing[4], paddingBottom: Spacing[8] },
  faixa: { flexDirection: 'row', alignItems: 'center', gap: Spacing[3] },
  pdfRow: { paddingHorizontal: Spacing[4], paddingVertical: Spacing[3] },
  footer: { paddingHorizontal: Spacing[4], paddingTop: Spacing[3], borderTopWidth: StyleSheet.hairlineWidth },
});
