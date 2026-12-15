import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProductIdentity } from '../../components/brand';
import { Button, IconTile, InsetGroup, InsetRow, StateBanner } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { useTraining } from '../../context/TrainingContext';
import { getPublicPreviewAccess, PublicPreviewAccess } from '../../services/PreviewAccessService';
import { TextStyles } from '../../constants/Typography';
import { HitSlop, Spacing } from '../../constants/Spacing';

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
      .catch(() => setError('Não foi possível consultar o preview agora.'))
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
      setError('O preview está temporariamente indisponível. Tente novamente.');
    } finally {
      setStarting(false);
    }
  };

  const remaining = access?.remaining ?? 2;
  const blocked = access?.allowed === false;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.navBar}>
          <Pressable
            onPress={() => router.replace('/(auth)')}
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            hitSlop={HitSlop}
            style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.6 }]}
          >
            <Feather name="chevron-left" size={28} color={theme.primaryText} />
            <Text style={[styles.backText, { color: theme.primaryText }]}>Voltar</Text>
          </Pressable>
        </View>

        <View style={styles.titleBlock}>
          <ProductIdentity variant="compact" />
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Experimente uma vistoria</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Conheça o fluxo técnico sem criar conta. Os dados ficam somente neste aparelho e não entram na operação oficial.
          </Text>
        </View>

        <InsetGroup separatorInset={58} style={styles.group}>
          <InsetRow
            title="Até 2 vistorias de demonstração"
            subtitle={loading ? 'Consultando disponibilidade...' : `${remaining} tentativa${remaining === 1 ? '' : 's'} disponível${remaining === 1 ? '' : 'is'} nesta rede e aparelho.`}
            leading={<IconTile icon="shield" color="blue" />}
          />
        </InsetGroup>

        {blocked && (
          <StateBanner
            variant="warning"
            title="Preview concluído"
            description="O limite de demonstração foi utilizado. Crie uma conta para continuar ou entre em uma turma de treinamento."
          />
        )}
        {error && <StateBanner variant="danger" title="Preview indisponível" description={error} />}

        <View style={styles.actions}>
          <Button
            size="lg"
            fullWidth
            loading={starting}
            disabled={loading || blocked}
            onPress={start}
          >
            Iniciar preview
          </Button>
          {blocked && (
            <Button variant="secondary" size="lg" fullWidth onPress={() => router.push('/(auth)/register')}>
              Criar conta
            </Button>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: Spacing[5], paddingBottom: Spacing[8], gap: Spacing[5], maxWidth: 560, width: '100%', alignSelf: 'center' },
  navBar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', marginLeft: -Spacing[2] },
  backButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingRight: Spacing[2] },
  backText: { ...TextStyles.body },
  titleBlock: { gap: Spacing[2], marginTop: Spacing[2] },
  title: { ...TextStyles.largeTitle, marginTop: Spacing[3] },
  subtitle: { ...TextStyles.subhead },
  group: { marginHorizontal: 0 },
  actions: { gap: Spacing[3], marginTop: Spacing[2] },
});
