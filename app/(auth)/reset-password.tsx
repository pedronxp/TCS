import React, { useEffect, useState } from 'react';
import {
  StyleSheet, Text, View, TextInput, Pressable,
  KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { Button, StateBanner } from '../../components/ui';
import { validarSenha, calcularForcaSenha, FORCA_LABELS } from '../../utils/passwordValidation';
import {
  completeCustomerPasswordRecovery,
  hasValidPasswordRecoverySession,
} from '../../services/CustomerAuthService';
import { TextStyles } from '../../constants/Typography';
import { ComponentSize, HitSlop, Spacing, SpacingAlias } from '../../constants/Spacing';

export default function ResetPasswordScreen() {
  const { theme } = useTheme();
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState(false);
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [recoverySessionValid, setRecoverySessionValid] = useState<boolean | null>(null);

  const forca = calcularForcaSenha(novaSenha);
  const forcaLabel = FORCA_LABELS;
  // Força da senha por token do tema (antes vinha de FORCA_CORES, com hex fixo).
  const forcaCor = [theme.errorText, theme.warningText, theme.successText] as const;

  useEffect(() => {
    hasValidPasswordRecoverySession().then((valid) => {
      setRecoverySessionValid(valid);
      if (!valid) setError('Este link de recuperação é inválido, expirou ou já foi utilizado.');
    });
  }, []);

  const handleRedefinir = async () => {
    const validacao = validarSenha(novaSenha);
    if (!validacao.valido) {
      setError(validacao.erro ?? 'Senha inválida.');
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setError('As senhas não coincidem.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await completeCustomerPasswordRecovery(novaSenha, revokeOtherSessions);
      setSucesso(true);
    } catch {
      setError('Erro ao redefinir a senha. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  // Só apresentação: cada mensagem aparece junto do campo a que se refere.
  const erroGeral = error !== null && (recoverySessionValid === false || error.startsWith('Erro ao redefinir')) ? error : null;
  const erroConfirmacao = error === 'As senhas não coincidem.' ? error : null;
  const erroNovaSenha = error !== null && !erroGeral && !erroConfirmacao ? error : null;

  if (sucesso) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
        <View style={styles.centeredContainer}>
          <View style={[styles.iconWrap, { backgroundColor: theme.successLight }]}>
            <Feather name="check-circle" size={36} color={theme.successText} />
          </View>
          <Text accessibilityRole="header" style={[styles.successTitle, { color: theme.text }]}>Senha redefinida</Text>
          <Text style={[styles.successText, { color: theme.textSecondary }]}>
            Sua senha foi atualizada com sucesso. Entre com a nova senha.
          </Text>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onPress={() => router.replace('/(auth)/login')}
            style={styles.successButton}
          >
            Ir para o login
          </Button>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.navBar}>
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Voltar"
              hitSlop={HitSlop}
              style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.6 }]}
            >
              <Feather name="chevron-left" size={28} color={theme.primaryText} />
              <Text style={[styles.backText, { color: theme.primaryText }]}>Voltar</Text>
            </Pressable>
          </View>

          <View style={styles.titleSection}>
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Nova senha</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Crie uma senha forte com letras e números.
            </Text>
          </View>

          {erroGeral ? (
            <View style={styles.banner}>
              <StateBanner variant="danger" title="Não foi possível redefinir" description={erroGeral} />
            </View>
          ) : null}

          <View style={styles.form}>
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.text }]}>Nova senha</Text>
              <View style={[styles.inputContainer, { backgroundColor: theme.surface, borderColor: erroNovaSenha ? theme.error : theme.border }]}>
                <TextInput
                  accessibilityLabel="Nova senha"
                  accessibilityHint={erroNovaSenha ?? 'Mínimo de 8 caracteres, com letras e números'}
                  style={[styles.input, { color: theme.text }]}
                  placeholder="Mínimo 8 caracteres"
                  placeholderTextColor={theme.muted}
                  value={novaSenha}
                  onChangeText={v => { setNovaSenha(v); setError(null); }}
                  secureTextEntry={!mostrarSenha}
                  textContentType="newPassword"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus
                />
                <Pressable
                  onPress={() => setMostrarSenha(!mostrarSenha)}
                  accessibilityRole="button"
                  accessibilityLabel={mostrarSenha ? 'Ocultar senhas' : 'Mostrar senhas'}
                  hitSlop={HitSlop}
                  style={styles.eyeBtn}
                >
                  <Feather name={mostrarSenha ? 'eye-off' : 'eye'} size={20} color={theme.textSecondary} />
                </Pressable>
              </View>

              {novaSenha.length > 0 && (
                <View
                  style={styles.forcaRow}
                  accessibilityLabel={`Força da senha: ${forcaLabel[forca]}`}
                >
                  {[0, 1, 2].map(i => (
                    <View
                      key={i}
                      style={[
                        styles.forcaBarra,
                        { backgroundColor: i <= forca ? forcaCor[forca] : theme.border },
                      ]}
                    />
                  ))}
                  <Text style={[styles.forcaLabel, { color: forcaCor[forca] }]}>
                    {forcaLabel[forca]}
                  </Text>
                </View>
              )}
              {erroNovaSenha ? <Text style={[styles.fieldError, { color: theme.errorText }]}>{erroNovaSenha}</Text> : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.text }]}>Confirmar nova senha</Text>
              <View style={[styles.inputContainer, { backgroundColor: theme.surface, borderColor: erroConfirmacao ? theme.error : theme.border }]}>
                <TextInput
                  accessibilityLabel="Confirmar nova senha"
                  accessibilityHint={erroConfirmacao ?? undefined}
                  style={[styles.input, { color: theme.text }]}
                  placeholder="Repita a nova senha"
                  placeholderTextColor={theme.muted}
                  value={confirmarSenha}
                  onChangeText={v => { setConfirmarSenha(v); setError(null); }}
                  secureTextEntry={!mostrarSenha}
                  textContentType="newPassword"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={handleRedefinir}
                />
              </View>
              {erroConfirmacao ? <Text style={[styles.fieldError, { color: theme.errorText }]}>{erroConfirmacao}</Text> : null}
            </View>

            <Pressable
              style={styles.revokeRow}
              onPress={() => setRevokeOtherSessions(value => !value)}
              accessibilityRole="checkbox"
              accessibilityLabel="Encerrar minhas outras sessões após redefinir a senha"
              accessibilityState={{ checked: revokeOtherSessions }}
            >
              <Feather
                name={revokeOtherSessions ? 'check-square' : 'square'}
                size={22}
                color={theme.primary}
              />
              <Text style={[styles.revokeText, { color: theme.text }]}>
                Encerrar minhas outras sessões após redefinir a senha
              </Text>
            </Pressable>

            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              onPress={handleRedefinir}
              disabled={loading || recoverySessionValid !== true}
            >
              {loading ? 'Alterando senha...' : 'Redefinir senha'}
            </Button>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: Spacing[5], paddingBottom: Spacing[8] },
  navBar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', marginLeft: -Spacing[2] },
  backButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingRight: Spacing[2] },
  backText: { ...TextStyles.body },
  revokeRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing[3] },
  revokeText: { flex: 1, ...TextStyles.subhead },
  centeredContainer: {
    flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing[6], width: '100%', maxWidth: 560, alignSelf: 'center',
  },
  iconWrap: {
    width: 80, height: 80, borderRadius: 40,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing[5],
  },
  successTitle: { ...TextStyles.title1, textAlign: 'center' },
  successText: { ...TextStyles.body, textAlign: 'center', marginTop: Spacing[2] },
  successButton: { marginTop: Spacing[6] },
  titleSection: { marginTop: Spacing[3], marginBottom: Spacing[6], gap: Spacing[2] },
  title: { ...TextStyles.largeTitle },
  subtitle: { ...TextStyles.subhead },
  banner: { marginBottom: Spacing[5] },
  form: { gap: Spacing[5] },
  fieldGroup: { gap: Spacing[2] },
  label: { ...TextStyles.subhead, fontWeight: '600' },
  inputContainer: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: SpacingAlias.radiusMd, borderWidth: 1, minHeight: ComponentSize.input, paddingLeft: SpacingAlias.inputPadding,
  },
  input: { flex: 1, ...TextStyles.body, paddingVertical: Spacing[2] },
  eyeBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  forcaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing[1] },
  forcaBarra: { flex: 1, height: 4, borderRadius: 2 },
  forcaLabel: { ...TextStyles.footnote, fontWeight: '600', minWidth: 44 },
  fieldError: { ...TextStyles.footnote },
});
