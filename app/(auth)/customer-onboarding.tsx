import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, FormField, FormSheet, InsetGroup, Segmented, StateBanner, Switch } from '../../components/ui';
import { AuthScreen } from '../../components/auth/AuthScreen';
import { PrivacyPolicyCard } from '../../components/auth/PrivacyPolicyCard';
import { tcTile } from '../../constants/tokens';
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
import { HitSlop, Spacing } from '../../constants/Spacing';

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
  const [termsOpen, setTermsOpen] = useState(false);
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

  const user = session?.user;
  const googleName = String(user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? '').trim();
  const googleEmail = user?.email ?? '';
  const inviteError = kind === 'municipal' && error && Object.values(inviteReasons).includes(error) ? error : null;
  const generalError = error && error !== inviteError ? error : null;

  return (
    <AuthScreen
      backLabel="Cancelar"
      onBack={signOut}
      tile={{ icon: 'check-circle', color: 'green' }}
      title="Quase lá"
      subtitle="Sua conta Google foi verificada. Falta só escolher o tipo de acesso."
      footer={(
        <>
          {generalError ? <StateBanner variant="danger" title="Cadastro não concluído" description={generalError} /> : null}
          <Button variant="primary" size="lg" fullWidth loading={submitting} disabled={!canSubmit || submitting} onPress={submit}>
            {kind === 'individual' ? 'Criar conta profissional' : 'Entrar na equipe'}
          </Button>
        </>
      )}
    >
      {user ? (
        <InsetGroup>
          <View style={styles.account}>
            <View style={[styles.avatar, { backgroundColor: tcTile.indigo }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text style={styles.avatarText}>{iniciais(googleName || googleEmail)}</Text>
            </View>
            <View style={styles.accountCopy}>
              {googleName ? <Text style={[TextStyles.body, { color: theme.text }]} numberOfLines={1}>{googleName}</Text> : null}
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={1}>{googleEmail}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Trocar de conta" hitSlop={HitSlop} onPress={signOut} style={styles.swap}>
              <Text style={[TextStyles.subhead, { color: theme.primaryText }]}>Trocar</Text>
            </Pressable>
          </View>
        </InsetGroup>
      ) : null}

      <View>
        <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>Tipo de acesso</Text>
        <View style={styles.inset}>
          <Segmented
            accessibilityLabel="Tipo de acesso"
            value={kind}
            onChange={(next) => { setKind(next); setError(null); }}
            options={[
              { value: 'individual', label: 'Profissional' },
              { value: 'municipal', label: 'Prefeitura' },
            ]}
          />
        </View>
      </View>

      {kind === 'municipal' ? (
        <View>
          <InsetGroup>
            <FormField
              variant="settings"
              label="Convite"
              accessibilityLabel="Convite municipal"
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
              inputStyle={styles.leftInput}
            />
          </InsetGroup>
          <Text style={[styles.note, { color: inviteError ? theme.errorText : theme.textSecondary }]} accessibilityLiveRegion="polite">
            {inviteError ?? 'Código de 12 caracteres enviado pela prefeitura.'}
          </Text>
        </View>
      ) : null}

      {!individualEnabled && kind === 'individual' ? (
        <View style={styles.inset}>
          <StateBanner variant="warning" title="Cadastro individual indisponível" description="Use um convite municipal ou fale com o suporte." />
        </View>
      ) : null}

      <InsetGroup>
        <View style={styles.termsRow}>
          <Text style={[TextStyles.body, styles.termsText, { color: theme.text }]}>
            Aceito os{' '}
            <Text
              accessibilityRole="link"
              onPress={() => setTermsOpen(true)}
              style={{ color: theme.primaryText }}
            >
              termos e a privacidade
            </Text>
          </Text>
          <Switch
            accessibilityLabel="Li e aceito os termos de uso e privacidade."
            value={termsAccepted}
            onValueChange={(accepted) => {
              setTermsAccepted(accepted);
              if (accepted) void recordCustomerOnboardingEvent('terms_accepted');
            }}
          />
        </View>
      </InsetGroup>

      <FormSheet
        visible={termsOpen}
        title="Termos e privacidade"
        onCancel={() => setTermsOpen(false)}
        onSubmit={() => setTermsOpen(false)}
        cancelLabel="Fechar"
        submitLabel="OK"
      >
        <PrivacyPolicyCard />
      </FormSheet>
    </AuthScreen>
  );
}

function iniciais(value: string): string {
  const parts = value.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: Spacing[4] },
  sectionLabel: { ...TextStyles.footnote, paddingHorizontal: Spacing[5], marginBottom: 6 },
  note: { ...TextStyles.footnote, paddingHorizontal: Spacing[5], marginTop: 6 },
  leftInput: { textAlign: 'left' },
  account: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: Spacing[3], paddingLeft: Spacing[4], paddingRight: Spacing[2], paddingVertical: Spacing[2] },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...TextStyles.subhead, color: '#FFFFFF', fontWeight: '700' },
  accountCopy: { flex: 1, minWidth: 0 },
  swap: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing[2] },
  termsRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing[3], paddingLeft: Spacing[4], paddingRight: Spacing[3], paddingVertical: Spacing[2] },
  termsText: { flex: 1 },
});
