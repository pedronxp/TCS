import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { Button, InsetGroup, InsetRow, StateBanner, Switch } from '../../components/ui';
import { AuthScreen } from '../../components/auth/AuthScreen';
import { PasswordChecklist, PasswordRow } from '../../components/auth/PasswordRow';
import { validarSenha } from '../../utils/passwordValidation';
import {
  completeCustomerPasswordRecovery,
  hasValidPasswordRecoverySession,
} from '../../services/CustomerAuthService';
import { TextStyles } from '../../constants/Typography';
import { Spacing } from '../../constants/Spacing';

export default function ResetPasswordScreen() {
  const { theme } = useTheme();
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState(false);
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [recoverySessionValid, setRecoverySessionValid] = useState<boolean | null>(null);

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
      <AuthScreen
        tile={{ icon: 'check-circle', color: 'green' }}
        title="Senha redefinida"
        subtitle="Sua senha foi atualizada com sucesso. Entre com a nova senha."
        footer={(
          <Button variant="primary" size="lg" fullWidth onPress={() => router.replace('/(auth)/login')}>
            Ir para o login
          </Button>
        )}
      />
    );
  }

  return (
    <AuthScreen
      backLabel="Cancelar"
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/login'))}
      tile={{ icon: 'key', color: 'teal' }}
      title="Nova senha"
      subtitle="Crie uma senha que você não usa em outros serviços."
      footer={(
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
      )}
    >
      {erroGeral ? (
        <View style={styles.inset}>
          <StateBanner variant="danger" title="Não foi possível redefinir" description={erroGeral} />
        </View>
      ) : null}

      <View style={styles.block}>
        <InsetGroup>
          <PasswordRow
            label="Nova"
            accessibilityLabel="Nova senha"
            accessibilityHint={erroNovaSenha ?? 'Mínimo de 8 caracteres, com letras e números'}
            placeholder="Mínimo 8 caracteres"
            value={novaSenha}
            onChangeText={v => { setNovaSenha(v); setError(null); }}
            textContentType="newPassword"
            autoComplete="new-password"
            autoFocus
          />
          <PasswordRow
            label="Confirmar"
            accessibilityLabel="Confirmar nova senha"
            accessibilityHint={erroConfirmacao ?? undefined}
            placeholder="Repita a nova senha"
            value={confirmarSenha}
            onChangeText={v => { setConfirmarSenha(v); setError(null); }}
            textContentType="newPassword"
            autoComplete="new-password"
            returnKeyType="done"
            onSubmitEditing={handleRedefinir}
          />
        </InsetGroup>
        <PasswordChecklist password={novaSenha} confirm={confirmarSenha} />
        {erroNovaSenha || erroConfirmacao ? (
          <Text style={[styles.fieldError, { color: theme.errorText }]} accessibilityLiveRegion="polite">{erroNovaSenha ?? erroConfirmacao}</Text>
        ) : null}
      </View>

      <InsetGroup footer="Outros celulares e computadores voltam para a tela de entrada.">
        <InsetRow
          title="Sair dos outros aparelhos"
          trailing={(
            <Switch
              accessibilityLabel="Sair dos outros aparelhos depois de redefinir a senha"
              value={revokeOtherSessions}
              onValueChange={setRevokeOtherSessions}
            />
          )}
        />
      </InsetGroup>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: Spacing[4] },
  block: { gap: Spacing[3] },
  fieldError: { ...TextStyles.footnote, paddingHorizontal: Spacing[5] },
});
