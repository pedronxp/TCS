import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Button, FormField, IconTile, InsetGroup, StateBanner } from '../../components/ui';
import type { IconTileProps } from '../../components/ui';
import { ProductIdentity } from '../../components/brand';
import { useAuth } from '../../context/AuthContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { useTheme } from '../../context/ThemeContext';
import {
  acceptMunicipalCustomerInvite,
  bootstrapIndividualCustomer,
  getCustomerOnboardingContext,
  recordCustomerOnboardingEvent,
  type CustomerOnboardingContext,
} from '../../services/CustomerOnboardingService';
import { TextStyles } from '../../constants/Typography';
import { Spacing } from '../../constants/Spacing';

const TERMS_VERSION = 'customer-terms-2026-08';
type AccountKind = 'individual' | 'municipal';

const inviteReasons: Record<string, string> = {
  invalid: 'Convite inválido. Confira o código recebido.',
  expired: 'Este convite expirou. Solicite outro à prefeitura.',
  already_used: 'Este convite já foi utilizado.',
  membership_conflict: 'Esta conta já pertence a uma organização.',
  subscription_inactive: 'A operação municipal não está ativa.',
  limit_reached: 'A organização atingiu o limite de usuários.',
};

export default function CustomerOnboardingScreen() {
  const { theme } = useTheme();
  const { isConnected } = useConnectivity();
  const { session, refreshProfile, signOut } = useAuth();
  const [context, setContext] = useState<CustomerOnboardingContext | null>(null);
  const [kind, setKind] = useState<AccountKind>('individual');
  const [inviteToken, setInviteToken] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCustomerOnboardingContext()
      .then((next) => {
        setContext(next);
        void recordCustomerOnboardingEvent(next.onboarding ? 'onboarding_resumed' : 'onboarding_viewed');
      })
      .catch(() => setError(isConnected
        ? 'Não foi possível carregar as opções de cadastro.'
        : 'Conecte-se à internet para concluir o cadastro.'))
      .finally(() => setLoading(false));
  }, [isConnected]);

  const finish = async () => {
    await refreshProfile();
    router.replace('/(panel)/dashboard');
  };

  const submit = async () => {
    if (!session || !termsAccepted) {
      setError('Aceite os termos para continuar.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      void recordCustomerOnboardingEvent('bootstrap_submitted');
      if (kind === 'individual') {
        await bootstrapIndividualCustomer(session.user.id, TERMS_VERSION);
      } else {
        const result = await acceptMunicipalCustomerInvite(inviteToken);
        if (!result.accepted) {
          setError(inviteReasons[result.reason || 'invalid'] || 'Não foi possível aceitar este convite.');
          return;
        }
      }
      await finish();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message.toLowerCase() : '';
      setError(message.includes('email_mismatch')
        ? 'O convite foi emitido para outro e-mail. Entre com a conta correta.'
        : 'Não foi possível concluir o cadastro agora. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const individualEnabled = context?.features?.individual_bootstrap !== false;
  const canSubmit = termsAccepted
    && !loading
    && (kind === 'individual' ? individualEnabled : inviteToken.length === 14);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.heading}>
            <ProductIdentity variant="compact" />
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Concluir cadastro</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Sua conta Google já foi verificada. Agora informe apenas o tipo de acesso.</Text>
          </View>

          <InsetGroup header="Tipo de acesso" separatorInset={58} style={styles.group}>
            <ChoiceRow
              title="Conta profissional"
              description="Uso individual, sem token municipal."
              icon="user"
              tile="blue"
              selected={kind === 'individual'}
              onPress={() => { setKind('individual'); setError(null); }}
            />
            <ChoiceRow
              title="Acesso municipal"
              description="Para quem recebeu convite de uma prefeitura."
              icon="briefcase"
              tile="indigo"
              selected={kind === 'municipal'}
              onPress={() => { setKind('municipal'); setError(null); }}
            />
          </InsetGroup>

          {kind === 'municipal' && (
            <FormField
              label="Convite municipal"
              value={inviteToken}
              onChangeText={(value) => {
                const raw = value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
                setInviteToken((raw.match(/.{1,4}/g) || []).join('-'));
                setError(null);
              }}
              placeholder="XXXX-XXXX-XXXX"
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              maxLength={14}
              helperText="Código de 12 caracteres enviado pela prefeitura."
            />
          )}

          {!individualEnabled && kind === 'individual' && (
            <StateBanner variant="warning" title="Cadastro individual indisponível" description="Use um convite municipal ou fale com o suporte." />
          )}
          {error && <StateBanner variant="danger" title="Cadastro não concluído" description={error} />}

          <Pressable
            style={styles.termsRow}
            onPress={() => {
              setTermsAccepted((accepted) => !accepted);
              if (!termsAccepted) void recordCustomerOnboardingEvent('terms_accepted');
            }}
            accessibilityRole="checkbox"
            accessibilityLabel="Li e aceito os termos de uso e privacidade."
            accessibilityState={{ checked: termsAccepted }}
          >
            <Feather name={termsAccepted ? 'check-square' : 'square'} size={22} color={theme.primary} />
            <Text style={[styles.termsText, { color: theme.text }]}>Li e aceito os termos de uso e privacidade.</Text>
          </Pressable>

          <Button variant="primary" size="lg" fullWidth loading={submitting} disabled={!canSubmit || submitting} onPress={submit}>
            {kind === 'individual' ? 'Criar conta profissional' : 'Ativar acesso municipal'}
          </Button>
          <Button variant="ghost" size="lg" fullWidth onPress={signOut}>Usar outra conta</Button>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ChoiceRow(props: {
  title: string;
  description: string;
  icon: IconTileProps['icon'];
  tile: NonNullable<IconTileProps['color']>;
  selected: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [styles.choice, pressed && { backgroundColor: theme.sunken }]}
      onPress={props.onPress}
      accessibilityRole="radio"
      accessibilityLabel={`${props.title}. ${props.description}`}
      accessibilityState={{ selected: props.selected, checked: props.selected }}
    >
      <IconTile icon={props.icon} color={props.tile} />
      <View style={styles.choiceCopy}>
        <Text style={[styles.choiceTitle, { color: theme.text }]}>{props.title}</Text>
        <Text style={[styles.choiceDescription, { color: theme.textSecondary }]}>{props.description}</Text>
      </View>
      {props.selected ? <Feather name="check" size={22} color={theme.primary} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: Spacing[5], paddingVertical: Spacing[6], gap: Spacing[5], width: '100%', maxWidth: 560, alignSelf: 'center' },
  heading: { gap: Spacing[2] },
  title: { ...TextStyles.largeTitle, marginTop: Spacing[3] },
  subtitle: { ...TextStyles.subhead },
  group: { marginHorizontal: 0 },
  choice: { minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  choiceCopy: { flex: 1, minWidth: 0 },
  choiceTitle: { ...TextStyles.body },
  choiceDescription: { ...TextStyles.subhead, marginTop: 1 },
  termsRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing[3] },
  termsText: { flex: 1, ...TextStyles.subhead },
});
