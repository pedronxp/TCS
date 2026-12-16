import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useSubscription } from '../../../context/SubscriptionContext';
import { isBillingActive } from '../../../utils/subscription';
import { supabase } from '../../../utils/supabase';
import { COMMERCIAL_PLANS, formatPlanPrice } from '../../../constants/CommercialPlans';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import {
  AppHeader, Badge, EmptyState, FormSheet, IconTile, InsetGroup, InsetRow, LoadingState, MetricCard, Segmented,
} from '../../../components/ui';
import type { TcTileColor } from '../../../constants/tokens';
import { TabularNums, TextStyles } from '../../../constants/Typography';

type RequestStatus = 'pending' | 'contacted' | 'awaiting_account' | 'approved' | 'rejected' | 'canceled';
type ReviewAction = 'contacted' | 'approve' | 'reject';

interface PurchaseRequest {
  id: string;
  requester_id: string | null;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  organization_name: string | null;
  municipality_name: string | null;
  billing_cycle: 'monthly' | 'annual' | 'custom';
  status: RequestStatus;
  customer_message: string | null;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  plans: { code: string; name: string; audience: string } | { code: string; name: string; audience: string }[];
}

const STATUS_CONFIG: Record<RequestStatus, { label: string; badge: 'warning' | 'info' | 'neutral' | 'success' | 'error' }> = {
  pending: { label: 'Pendente', badge: 'warning' },
  contacted: { label: 'Em contato', badge: 'info' },
  awaiting_account: { label: 'Aguardando conta', badge: 'neutral' },
  approved: { label: 'Ativado', badge: 'success' },
  rejected: { label: 'Recusado', badge: 'error' },
  canceled: { label: 'Cancelado', badge: 'neutral' },
};

const ACTION_LABEL: Record<ReviewAction, string> = {
  contacted: 'Registrar contato',
  approve: 'Ativar plano',
  reject: 'Recusar solicitação',
};

/** Só apresentação: (32) 99123-4567. Número fora do padrão aparece como veio. */
function telefone(valor: string) {
  const d = valor.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return valor;
}

export default function ContractRequestsScreen() {
  const { theme } = useTheme();
  const { profile } = useAuth();
  const { context } = useSubscription();
  const billingActive = isBillingActive(context);
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'open' | 'approved' | 'rejected' | 'all'>('open');
  const [reviewTarget, setReviewTarget] = useState<PurchaseRequest | null>(null);
  const [reviewAction, setReviewAction] = useState<ReviewAction>('contacted');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const loadRequests = useCallback(async (asRefresh = false) => {
    if (profile?.role !== 'master_admin') {
      // Sem acesso a lista: só encerra o estado de carregamento, para não ficar em "Carregando…" para sempre.
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (asRefresh) setRefreshing(true);
    else setLoading(true);

    const { data, error } = await supabase
      .from('plan_purchase_requests')
      .select('id, requester_id, contact_name, contact_email, contact_phone, organization_name, municipality_name, billing_cycle, status, customer_message, review_note, created_at, reviewed_at, plans(code, name, audience)')
      .order('created_at', { ascending: false });

    if (error) {
      Alert.alert('Contratações indisponíveis', 'Não foi possível carregar as solicitações. Confirme se a migration foi aplicada.');
    } else {
      setRequests((data as unknown as PurchaseRequest[]) || []);
    }
    setLoading(false);
    setRefreshing(false);
  }, [profile?.role]);

  useFocusEffect(useCallback(() => {
    loadRequests();
  }, [loadRequests]));

  const filtered = useMemo(() => requests.filter(request => {
    if (filter === 'open') return ['pending', 'contacted', 'awaiting_account'].includes(request.status);
    if (filter === 'approved') return request.status === 'approved';
    if (filter === 'rejected') return ['rejected', 'canceled'].includes(request.status);
    return true;
  }), [filter, requests]);

  const beginReview = (request: PurchaseRequest, action: ReviewAction) => {
    setReviewTarget(request);
    setReviewAction(action);
    setReviewNote(request.review_note || '');
  };

  const closeReview = () => {
    if (reviewing) return;
    setReviewTarget(null);
    setReviewNote('');
  };

  const performReview = async () => {
    if (!reviewTarget) return;
    setReviewing(true);
    const { data, error } = await supabase.rpc('review_plan_purchase_request', {
      p_request_id: reviewTarget.id,
      p_action: reviewAction,
      p_review_note: reviewNote.trim() || null,
    });
    setReviewing(false);

    if (error) {
      Alert.alert('Ação não concluída', 'Não foi possível atualizar esta contratação. Verifique sua permissão e tente novamente.');
      return;
    }

    closeReview();
    await loadRequests(true);

    if (data?.reason === 'account_required') {
      Alert.alert('Aguardando cadastro', 'O contato ainda não possui uma conta aprovada. Envie um token de acesso e tente ativar novamente após o cadastro.');
    } else if (data?.reason === 'organization_member_requires_municipal_plan') {
      Alert.alert('Plano incompatível', 'Este usuário já pertence a uma organização. Selecione um plano municipal para essa conta.');
    } else if (data?.approved) {
      Alert.alert('Plano ativado', 'A assinatura foi criada e já aparece na conta do contratante.');
    }
  };

  const filterOptions: { value: typeof filter; label: string }[] = [
    { value: 'open', label: 'Em aberto' },
    { value: 'approved', label: 'Ativadas' },
    { value: 'rejected', label: 'Encerradas' },
    { value: 'all', label: 'Todas' },
  ];
  const ACTION_TILE: Record<ReviewAction, { icon: keyof typeof Feather.glyphMap; color: TcTileColor }> = {
    contacted: { icon: 'phone-call', color: 'blue' },
    approve: { icon: 'check-circle', color: 'green' },
    reject: { icon: 'x-circle', color: 'red' },
  };
  const abertas = requests.filter(request => ['pending', 'contacted', 'awaiting_account'].includes(request.status)).length;
  const aprovadas = requests.filter(request => request.status === 'approved').length;
  const encerradas = requests.filter(request => ['rejected', 'canceled'].includes(request.status)).length;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader title="Contratações" onBack={() => router.back()} backLabel="Início" />
      </View>

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadRequests(true)} tintColor={theme.primary} />}
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
      >
        <Text style={[TextStyles.subhead, styles.intro, { color: theme.textSecondary }]}>Análise e ativação manual de planos.</Text>

        <View style={styles.metricsRow}>
          <MetricCard value={abertas} label="Em aberto" tone="warning" style={styles.metricCard} />
          <MetricCard value={aprovadas} label="Ativadas" tone="neutral" style={styles.metricCard} />
          <MetricCard value={encerradas} label="Encerradas" tone="neutral" style={styles.metricCard} />
        </View>

        <View style={styles.filters}>
          <Segmented options={filterOptions} value={filter} onChange={setFilter} accessibilityLabel="Situação das solicitações" />
        </View>

        {loading ? (
          <LoadingState mode="inline" message="Carregando solicitações..." />
        ) : filtered.length === 0 ? (
          <EmptyState icon="inbox" title="Nenhuma solicitação" description="Os pedidos enviados pela vitrine de planos aparecem aqui." />
        ) : (
          filtered.map(request => {
            const planRelation = Array.isArray(request.plans) ? request.plans[0] : request.plans;
            const plan = COMMERCIAL_PLANS.find(item => item.code === planRelation?.code);
            const status = STATUS_CONFIG[request.status];
            const price = plan
              ? request.billing_cycle === 'annual' ? plan.annualPriceCents : plan.monthlyPriceCents
              : null;
            const open = ['pending', 'contacted', 'awaiting_account'].includes(request.status);
            return (
              <InsetGroup
                key={request.id}
                separatorInset={16}
                footer={request.review_note ? `Nota interna: ${request.review_note}` : undefined}
              >
                <View style={styles.cardTop}>
                  <View style={styles.flex}>
                    <Text accessibilityRole="header" style={[TextStyles.headline, { color: theme.text }]}>{planRelation?.name || 'Plano TCS'}</Text>
                    <Text style={[TextStyles.subhead, TabularNums, { color: theme.textSecondary }]}>{dataHora(request.created_at)}</Text>
                  </View>
                  <Badge label={status.label} variant={status.badge} size="sm" />
                </View>

                {/* Cobrança desligada: sem preço nem ciclo, só a condição. */}
                <InsetRow
                  title="Condição"
                  value={billingActive
                    ? request.billing_cycle === 'custom' ? 'Sob contrato' : `${price ? formatPlanPrice(price) : '—'} / ${request.billing_cycle === 'annual' ? 'ano' : 'mês'}`
                    : 'Sem cobrança'}
                />

                <InsetRow
                  leading={<IconTile icon="user" color="gray" size={30} />}
                  title={request.contact_name}
                  subtitle={[request.organization_name, request.municipality_name].filter(Boolean).join(' · ') || undefined}
                />
                <InsetRow
                  leading={<IconTile icon="mail" color="blue" size={30} />}
                  title={request.contact_email}
                  onPress={() => Linking.openURL(`mailto:${request.contact_email}`)}
                  chevron={false}
                  accessibilityHint="Abre o aplicativo de e-mail"
                />
                {request.contact_phone ? (
                  <InsetRow
                    leading={<IconTile icon="phone" color="green" size={30} />}
                    title={telefone(request.contact_phone)}
                    onPress={() => Linking.openURL(`tel:${request.contact_phone}`)}
                    chevron={false}
                    accessibilityHint="Liga para o contato"
                  />
                ) : null}

                {request.customer_message ? (
                  <View style={styles.messageBlock} accessible accessibilityLabel={`Mensagem do contato: ${request.customer_message}`}>
                    <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`“${request.customer_message}”`}</Text>
                  </View>
                ) : null}

                {open && request.status === 'pending' ? (
                  <InsetRow title="Registrar contato" tone="action" chevron={false} onPress={() => beginReview(request, 'contacted')} />
                ) : null}
                {open ? (
                  <InsetRow title="Ativar plano" tone="action" chevron={false} onPress={() => beginReview(request, 'approve')} />
                ) : null}
                {open ? (
                  <InsetRow title="Recusar solicitação" tone="danger" chevron={false} onPress={() => beginReview(request, 'reject')} />
                ) : null}
              </InsetGroup>
            );
          })
        )}
      </ScrollView>

      <FormSheet
        visible={!!reviewTarget}
        title="Revisar contratação"
        onCancel={closeReview}
        onSubmit={() => void performReview()}
        submitLabel="Confirmar"
        submitDisabled={reviewing}
        submitting={reviewing}
      >
        <View style={styles.revisao}>
          <IconTile icon={ACTION_TILE[reviewAction].icon} color={ACTION_TILE[reviewAction].color} size={44} />
          <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>{ACTION_LABEL[reviewAction]}</Text>
          {reviewTarget ? (
            <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
              {[reviewTarget.contact_name, (Array.isArray(reviewTarget.plans) ? reviewTarget.plans[0] : reviewTarget.plans)?.name].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
            {reviewAction === 'approve'
              ? 'A assinatura será ativada manualmente. Para uma prefeitura nova, a organização será criada automaticamente.'
              : 'Registre uma observação interna para manter o histórico comercial.'}
          </Text>
        </View>
        <InsetGroup header="Observação interna" footer="Opcional · máximo de 1.000 caracteres">
          <TextInput
            value={reviewNote}
            onChangeText={value => setReviewNote(value.slice(0, 1000))}
            placeholder="Observação interna (opcional)"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Observação interna"
            multiline
            style={[TextStyles.body, styles.nota, { color: theme.text }]}
          />
        </InsetGroup>
      </FormSheet>
    </View>
  );
}

function dataHora(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  intro: { marginHorizontal: 20 },
  metricsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  metricCard: { flex: 1 },
  filters: { paddingHorizontal: 16 },
  content: { paddingTop: 4, gap: 16 },
  cardTop: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingHorizontal: 16, paddingVertical: 12 },
  messageBlock: { paddingHorizontal: 16, paddingVertical: 12 },
  revisao: { alignItems: 'center', gap: 6, paddingHorizontal: 24, paddingVertical: 8 },
  nota: { minHeight: 96, paddingHorizontal: 16, paddingVertical: 12, textAlignVertical: 'top' },
});
