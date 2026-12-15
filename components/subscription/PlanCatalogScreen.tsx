import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthScreen } from '../auth/AuthScreen';
import { AppHeader, Button, FormField, FormSheet, IconTile, InsetGroup, Segmented, StateBanner } from '../ui';
import { Spacing } from '../../constants/Spacing';
import { TextStyles } from '../../constants/Typography';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { isBillingActive } from '../../utils/subscription';
import {
  BillingCycle,
  COMMERCIAL_PLANS,
  CommercialPlan,
  formatPlanPrice,
  PlanAudience,
} from '../../constants/CommercialPlans';
import { supabase } from '../../utils/supabase';

type Mode = 'public' | 'panel';

interface PlanCatalogScreenProps {
  mode: Mode;
}

interface LatestRequest {
  id: string;
  status: string;
  billing_cycle: BillingCycle;
  created_at: string;
  plans: { name: string } | { name: string }[] | null;
}

const REQUEST_STATUS: Record<string, { label: string; icon: keyof typeof Feather.glyphMap }> = {
  pending: { label: 'Em análise', icon: 'clock' },
  contacted: { label: 'Contato iniciado', icon: 'phone-call' },
  awaiting_account: { label: 'Aguardando cadastro', icon: 'user-plus' },
  approved: { label: 'Plano ativado', icon: 'check-circle' },
  rejected: { label: 'Solicitação encerrada', icon: 'x-circle' },
  canceled: { label: 'Solicitação cancelada', icon: 'slash' },
};

const normalizePhone = (value: string) => value.replace(/[^0-9+()\-\s]/g, '').slice(0, 30);

export function PlanCatalogScreen({ mode }: PlanCatalogScreenProps) {
  const { theme, isDark } = useTheme();
  const { session, profile } = useAuth();
  const { context } = useSubscription();
  // Sem contexto (inclusive visitante sem sessão) a cobrança conta como desligada.
  const billingActive = isBillingActive(context);
  const insets = useSafeAreaInsets();
  const [audience, setAudience] = useState<PlanAudience>('organization');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<CommercialPlan | null>(null);
  const [escolhidoCode, setEscolhidoCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successId, setSuccessId] = useState<string | null>(null);
  const [latestRequest, setLatestRequest] = useState<LatestRequest | null>(null);
  const [contactName, setContactName] = useState(profile?.name || '');
  const [contactEmail, setContactEmail] = useState(profile?.email || session?.user.email || '');
  const [contactPhone, setContactPhone] = useState(profile?.phone || '');
  const [organizationName, setOrganizationName] = useState('');
  const [municipalityName, setMunicipalityName] = useState(profile?.municipio || '');
  const [message, setMessage] = useState('');

  const visiblePlans = useMemo(
    () => COMMERCIAL_PLANS.filter(plan => plan.audience === audience),
    [audience],
  );

  useEffect(() => {
    if (!session) return;
    supabase
      .from('plan_purchase_requests')
      .select('id, status, billing_cycle, created_at, plans(name)')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setLatestRequest((data as LatestRequest | null) || null));
  }, [session, successId]);

  const chooseAudience = (value: PlanAudience) => {
    setAudience(value);
    setBillingCycle('monthly');
    setSuccessId(null);
  };

  const openRequest = (plan: CommercialPlan) => {
    setSelectedPlan(plan);
    setSuccessId(null);
    if (plan.customContract) setBillingCycle('custom');
    else if (billingCycle === 'custom') setBillingCycle('monthly');
  };

  const closeRequest = () => {
    if (submitting) return;
    setSelectedPlan(null);
  };

  const submitRequest = async () => {
    if (!selectedPlan) return;
    const email = contactEmail.trim().toLowerCase();
    if (contactName.trim().length < 2) {
      Alert.alert('Nome necessário', 'Informe o nome da pessoa responsável pela contratação.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      Alert.alert('E-mail inválido', 'Informe um e-mail válido para receber o retorno comercial.');
      return;
    }
    if (contactPhone.trim().length > 0 && contactPhone.trim().length < 8) {
      Alert.alert('Telefone inválido', 'Informe um telefone com DDD ou deixe o campo vazio.');
      return;
    }
    if (selectedPlan.audience === 'organization' && !organizationName.trim() && !municipalityName.trim()) {
      Alert.alert('Órgão necessário', 'Informe o nome da prefeitura, Defesa Civil ou município.');
      return;
    }

    setSubmitting(true);
    const { data, error } = await supabase.rpc('submit_plan_purchase_request', {
      p_plan_code: selectedPlan.code,
      p_billing_cycle: selectedPlan.customContract ? 'custom' : billingCycle,
      p_contact_name: contactName.trim(),
      p_contact_email: email,
      p_contact_phone: contactPhone.trim() || null,
      p_organization_name: organizationName.trim() || null,
      p_municipality_name: municipalityName.trim() || null,
      p_customer_message: message.trim() || null,
    });
    setSubmitting(false);

    if (error || !data?.accepted) {
      Alert.alert(
        'Solicitação não enviada',
        error?.message?.includes('organization_name_required')
          ? 'Informe o órgão ou município responsável.'
          : 'Não foi possível registrar a solicitação agora. Verifique sua conexão e tente novamente.',
      );
      return;
    }

    setSuccessId(data.request_id || 'existing-request');
    setSelectedPlan(null);
  };

  const latestPlanName = latestRequest
    ? Array.isArray(latestRequest.plans) ? latestRequest.plans[0]?.name : latestRequest.plans?.name
    : null;
  const latestStatus = latestRequest ? REQUEST_STATUS[latestRequest.status] || REQUEST_STATUS.pending : null;
  const requestVariant = latestRequest?.status === 'approved'
    ? 'success' as const
    : ['rejected', 'canceled'].includes(latestRequest?.status || '')
      ? 'danger' as const
      : 'warning' as const;

  const escolhido = visiblePlans.find(plan => plan.code === escolhidoCode)
    ?? visiblePlans.find(plan => plan.featured)
    ?? visiblePlans[0];

  const precoDoPlano = (plan: CommercialPlan) => {
    if (plan.customContract) return `a partir de ${formatPlanPrice(plan.monthlyPriceCents)}/mês`;
    return billingCycle === 'annual'
      ? `${formatPlanPrice(plan.annualPriceCents)}/ano`
      : `${formatPlanPrice(plan.monthlyPriceCents)}/mês`;
  };

  const corpo = (
    <View style={styles.corpo}>
      {mode === 'panel' && !billingActive ? (
        <InsetGroup>
          <View style={styles.offCard}>
            <IconTile icon="credit-card" color="gray" size={44} />
            <View style={styles.offCopy}>
              <Text style={[TextStyles.title3, styles.forte, { color: theme.text }]}>Cobrança desativada</Text>
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
                Nenhuma fatura é gerada e nenhum acesso é bloqueado por assinatura. A equipe TCS analisa cada solicitação antes da ativação.
              </Text>
            </View>
          </View>
        </InsetGroup>
      ) : null}

      {(successId || latestRequest) ? (
        <View style={styles.bloco}>
          <StateBanner
            variant={successId ? 'success' : requestVariant}
            title={successId ? 'Solicitação recebida' : latestStatus?.label || 'Em análise'}
            description={successId
              ? 'Nossa equipe fará a análise e entrará em contato pelos dados informados.'
              : `${latestPlanName || 'Plano solicitado'} · acompanhe o retorno pelo seu contato cadastrado.`}
          />
        </View>
      ) : null}

      <View style={styles.bloco}>
        <Segmented<PlanAudience>
          options={[{ value: 'individual', label: 'Individual' }, { value: 'organization', label: 'Defesa Civil' }]}
          value={audience}
          onChange={chooseAudience}
          accessibilityLabel="Tipo de plano"
        />
      </View>

      {billingActive ? (
        <View style={styles.bloco}>
          <Segmented<'monthly' | 'annual'>
            options={[{ value: 'monthly', label: 'Mensal' }, { value: 'annual', label: 'Anual' }]}
            value={billingCycle === 'annual' ? 'annual' : 'monthly'}
            onChange={setBillingCycle}
            accessibilityLabel="Forma de contratação"
          />
        </View>
      ) : null}

      <InsetGroup
        footer={billingActive
          ? 'A equipe TCS analisa a solicitação antes de configurar pagamento e ativação.'
          : 'A cobrança está desativada. Os planos definem só recursos e limites.'}
      >
        {visiblePlans.map(plan => {
          const marcado = escolhido?.code === plan.code;
          return (
            <Pressable
              key={plan.code}
              onPress={() => setEscolhidoCode(plan.code)}
              accessibilityRole="radio"
              accessibilityState={{ checked: marcado }}
              accessibilityLabel={`${plan.name}${plan.featured ? ', mais escolhido' : ''}`}
              style={({ pressed }) => [styles.planoRow, pressed && { backgroundColor: theme.sunken }]}
            >
              <View style={styles.planoCopy}>
                <View style={styles.planoTopo}>
                  <Text style={[TextStyles.headline, { color: theme.text }]}>{plan.name}</Text>
                  {plan.featured ? (
                    <View style={[styles.selo, { backgroundColor: theme.primaryLight }]}>
                      <Text style={[TextStyles.caption, styles.forte, { color: theme.primaryText }]}>Mais escolhido</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{plan.description}</Text>
                {billingActive ? (
                  <Text style={[TextStyles.subhead, styles.forte, { color: theme.text }]}>{precoDoPlano(plan)}</Text>
                ) : null}
                <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>{plan.features.join(' · ')}</Text>
              </View>
              <View
                style={[
                  styles.radio,
                  marcado
                    ? { backgroundColor: theme.primary, borderColor: theme.primary }
                    : { borderColor: theme.border },
                ]}
              >
                {marcado ? <Feather name="check" size={14} color={theme.onPrimary} /> : null}
              </View>
            </Pressable>
          );
        })}
      </InsetGroup>

      {mode === 'public' ? (
        <Pressable style={styles.loginLink} onPress={() => router.push('/(auth)/login')} accessibilityRole="link">
          <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>Já possui acesso? </Text>
          <Text style={[TextStyles.subhead, styles.forte, { color: theme.primaryText }]}>Entrar no sistema</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const ctaLabel = escolhido
    ? `${escolhido.audience === 'organization' ? 'Solicitar proposta' : billingActive ? 'Solicitar contratação' : 'Solicitar acesso'} · ${escolhido.name}`
    : 'Solicitar';
  const rodape = (
    <View style={styles.rodape}>
      <Button label={ctaLabel} onPress={() => { if (escolhido) openRequest(escolhido); }} disabled={!escolhido} fullWidth size="lg" />
      <Text style={[TextStyles.footnote, styles.centro, { color: theme.textSecondary }]}>
        {billingActive ? 'Sem cobrança nesta etapa. A equipe TCS retorna pelo seu contato.' : 'Sem preço nem pagamento. A equipe TCS libera o acesso.'}
      </Text>
    </View>
  );

  const formulario = (
    <FormSheet
      visible={!!selectedPlan}
      title={`Solicitar ${selectedPlan?.name ?? ''}`}
      onCancel={closeRequest}
      onSubmit={() => void submitRequest()}
      submitLabel="Enviar"
      submitting={submitting}
      footer="Ao enviar, você autoriza o contato da equipe TCS exclusivamente sobre esta contratação."
    >
      <FormField label="Responsável" required value={contactName} onChangeText={setContactName} placeholder="Nome completo" />
      <FormField label="E-mail" required value={contactEmail} onChangeText={setContactEmail} placeholder="nome@exemplo.com" keyboardType="email-address" autoCapitalize="none" />
      <FormField label="Telefone / WhatsApp" value={contactPhone} onChangeText={value => setContactPhone(normalizePhone(value))} placeholder="(00) 00000-0000" keyboardType="phone-pad" />
      {selectedPlan?.audience === 'organization' && (
        <>
          <FormField label="Prefeitura ou órgão" required value={organizationName} onChangeText={setOrganizationName} placeholder="Defesa Civil Municipal" />
          <FormField label="Município" value={municipalityName} onChangeText={setMunicipalityName} placeholder="Município / UF" />
        </>
      )}
      <FormField label="Observações" value={message} onChangeText={value => setMessage(value.slice(0, 1000))} placeholder="Conte brevemente sobre sua operação" multiline inputStyle={styles.textArea} />
    </FormSheet>
  );

  if (mode === 'public') {
    return (
      <>
        <AuthScreen
          backLabel="Voltar"
          onBack={() => router.back()}
          tile={{ icon: 'layers', color: 'purple' }}
          title="Planos"
          footer={rodape}
        >
          {corpo}
        </AuthScreen>
        {formulario}
      </>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Planos"
          onBack={() => router.back()}
          backLabel="Plano"
          large
          actionIcon="help-circle"
          actionLabel="Falar com suporte"
          onAction={() => router.push('/(panel)/suporte')}
        />
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Spacing[4] }]} showsVerticalScrollIndicator={false}>
        {corpo}
      </ScrollView>
      <View style={[styles.rodapeFixo, { paddingBottom: Math.max(insets.bottom, 12), borderTopColor: theme.divider, backgroundColor: theme.background }]}>
        {rodape}
      </View>
      {formulario}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingTop: Spacing[2] },
  corpo: { gap: Spacing[5] },
  bloco: { marginHorizontal: 16 },
  forte: { fontWeight: '600' },
  centro: { textAlign: 'center' },
  offCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, padding: 16 },
  offCopy: { flex: 1, gap: 4 },
  planoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, minHeight: 60 },
  planoCopy: { flex: 1, gap: 3 },
  planoTopo: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  selo: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  loginLink: { flexDirection: 'row', justifyContent: 'center', minHeight: 44, alignItems: 'center' },
  rodape: { gap: Spacing[2] },
  rodapeFixo: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  textArea: { minHeight: 92, paddingTop: 12, textAlignVertical: 'top' },
});
