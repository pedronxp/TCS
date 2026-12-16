import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { AuthScreen } from '../../components/auth/AuthScreen';
import { Button, InsetGroup, InsetRow, StateBanner } from '../../components/ui';
import { useTraining } from '../../context/TrainingContext';
import { getPublicPreviewAccess, PublicPreviewAccess } from '../../services/PreviewAccessService';
import { Spacing } from '../../constants/Spacing';
import { TextStyles } from '../../constants/Typography';
import { useTheme } from '../../context/ThemeContext';

export default function PublicPreviewScreen() {
  const { theme } = useTheme();
  const { deviceId, enterPreview } = useTraining();
  const [access, setAccess] = useState<PublicPreviewAccess | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!deviceId) return;
    setLoading(true);
    getPublicPreviewAccess(deviceId)
      .then(setAccess)
      .catch(() => setError('Não foi possível consultar a demonstração agora.'))
      .finally(() => setLoading(false));
  }, [deviceId]);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const result = await enterPreview();
      setAccess(result);
      if (!result.allowed) return;
      router.replace('/(panel)/treinamento');
    } catch {
      setError('A demonstração está temporariamente indisponível. Tente novamente.');
    } finally {
      setStarting(false);
    }
  };

  const remaining = access?.remaining ?? 2;
  const blocked = access?.allowed === false;

  return (
    <AuthScreen
      backLabel="Voltar"
      onBack={() => router.replace('/(auth)')}
      backDisabled={starting}
      tile={{ icon: 'play', color: 'blue' }}
      title="Experimente uma vistoria"
      centered
      subtitle="Conheça o fluxo técnico sem criar conta. Os dados ficam somente neste aparelho e não entram na operação oficial."
      footer={(
        <View style={styles.actions}>
          {blocked ? (
            <Button size="lg" fullWidth onPress={() => router.push('/(auth)/register')}>Criar conta</Button>
          ) : (
            <Button size="lg" fullWidth loading={starting} disabled={loading} onPress={start}>Iniciar demonstração</Button>
          )}
          <Pressable
            onPress={() => router.replace('/(auth)')}
            disabled={starting}
            accessibilityRole="link"
            style={({ pressed }) => [styles.link, (pressed || starting) && styles.pressed]}
          >
            <Text style={[TextStyles.body, styles.linkTexto, { color: theme.primaryText }]}>Agora não</Text>
          </Pressable>
        </View>
      )}
    >
      <View style={styles.corpo}>
        <InsetGroup footer="O limite é contado por rede e aparelho.">
          <InsetRow
            title="Vistorias de demonstração"
            value={loading ? 'Consultando…' : `Restam ${remaining} de 2`}
            accessibilityHint={loading ? undefined : `${remaining} disponível${remaining === 1 ? '' : 'is'}`}
          />
          <InsetRow title="Onde ficam os dados" value="Neste aparelho" />
        </InsetGroup>

        {blocked && (
          <View style={styles.bloco}><StateBanner
            variant="warning"
            title="Demonstração concluída"
            description="O limite de demonstração foi utilizado. Crie uma conta para continuar ou entre em uma turma de treinamento."
          /></View>
        )}
        {error && <View style={styles.bloco}><StateBanner variant="danger" title="Demonstração indisponível" description={error} /></View>}
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  corpo: { gap: Spacing[5] },
  bloco: { marginHorizontal: 16 },
  actions: { gap: Spacing[1] },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkTexto: { fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
