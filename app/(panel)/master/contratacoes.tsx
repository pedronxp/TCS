import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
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
  AppHeader, Button, EmptyState, FormField, IconTile, InsetGroup, InsetRow, LoadingState, MetricCard, Segmented,
} from '../../../components/ui';
import type { TcTileColor } from '../../../constants/tokens';
import { SpacingAlias } from '../../../constants/Spacing';
import { FontWeight, TabularNums, TextStyles } from '../../../constants/Typography';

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

const STATUS_CONFIG: Record<RequestStatus, { label: string; tone: 'primary' | 'success' | 'warning' | 'danger' | 'muted'; icon: keyof typeof Feather.glyphMap }> = {
  pending: { label: 'Pendente', tone: 'warning', icon: 'clock' },
  contacted: { label: 'Em contato', tone: 'primary', icon: 'phone-call' },
  awaiting_account: { label: 'Aguardando conta', tone: 'primary', icon: 'user-plus' },
  approved: { label: 'Ativado', tone: 'success', icon: 'check-circle' },
  rejected: { label: 'Recusado', tone: 'danger', icon: 'x-circle' },
  canceled: { label: 'Cancelado', tone: 'muted', icon: 'slash' },
};

const ACTION_LABEL: Record<ReviewAction, string> = {
  contacted: 'Marcar contato iniciado',
  approve: 'Ativar plano',
  reject: 'Recusar solicitação',
};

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
  const statusVisual = (tone: (typeof STATUS_CONFIG)[RequestStatus]['tone']) => {
    if (tone === 'success') return { ink: theme.successText, bg: theme.successLight };
    if (tone === 'warning') return { ink: theme.warningText, bg: theme.warningLight };
    if (tone === 'danger') return { ink: theme.errorText, bg: theme.errorLight };
    if (tone === 'muted') return { ink: theme.textSecondary, bg: theme.sunken };
    return { ink: theme.primaryText, bg: theme.primarySubtle };
  };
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
        <AppHeader title="Contratações" subtitle="Análise e ativação manual de planos" onBack={() => router.back()} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.metricsRow}>
        <MetricCard value={abertas} label="Em aberto" tone="warning" style={styles.metricCard} />
        <MetricCard value={aprovadas} label="Ativadas" tone="success" style={styles.metricCard} />
        <MetricCard value={encerradas} label="Encerradas" tone="danger" style={styles.metricCard} />
      </ScrollView>

      <View style={styles.filters}>
        <Segmented options={filterOptions} value={filter} onChange={setFilter} accessibilityLabel="Situação das solicitações" style={styles.segmented} />
      </View>

      {loading ? (
        <LoadingState message="Carregando solicitações..." />
      ) : (
        <ScrollView
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadRequests(true)} tintColor={theme.primary} />}
          contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        >
          {filtered.length === 0 && (
            <EmptyState icon="inbox" title="Nenhuma solicitação" description="Os pedidos enviados pela vitrine de planos aparecerão aqui." />
          )}

          {filtered.map(request => {
            const planRelation = Array.isArray(request.plans) ? request.plans[0] : request.plans;
            const plan = COMMERCIAL_PLANS.find(item => item.code === planRelation?.code);
            const status = STATUS_CONFIG[request.status];
            const visual = statusVisual(status.tone);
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
                    <Text accessibilityRole="header" style={[styles.planName, { color: theme.text }]}>{planRelation?.name || 'Plano TCS'}</Text>
                    <Text style={[styles.date, TabularNums, { color: theme.textSecondary }]}>{new Date(request.created_at).toLocaleString('pt-BR')}</Text>
                  </View>
                  <View style={[styles.status, { backgroundColor: visual.bg }]} accessible accessibilityLabel={`Situação: ${status.label}`}>
                    <Feather name={status.icon} size={13} color={visual.ink} />
                    <Text style={[styles.statusText, { color: visual.ink }]}>{status.label}</Text>
                  </View>
                </View>

                {billingActive ? (
                  <InsetRow
                    title="Condição"
                    value={request.billing_cycle === 'custom' ? 'Sob contrato' : `${price ? formatPlanPrice(price) : '—'} / ${request.billing_cycle === 'annual' ? 'ano' : 'mês'}`}
                  />
                ) : null}

                <InsetRow
                  title={request.contact_name}
                  subtitle={[request.organization_name, request.municipality_name].filter(Boolean).join(' · ') || undefined}
                />
                <InsetRow
                  leading={<IconTile icon="mail" color="blue" />}
                  title={request.contact_email}
                  onPress={() => Linking.openURL(`mailto:${request.contact_email}`)}
                  accessibilityHint="Abre o aplicativo de e-mail"
                />
                {request.contact_phone ? (
                  <InsetRow
                    leading={<IconTile icon="phone" color="green" />}
                    title={request.contact_phone}
                    onPress={() => Linking.openURL(`tel:${request.contact_phone}`)}
                    accessibilityHint="Liga para o contato"
                  />
                ) : null}

                {request.customer_message ? (
                  <View style={styles.messageBlock}>
                    <Text style={[styles.messageLabel, { color: theme.textSecondary }]}>Mensagem do contato</Text>
                    <Text style={[styles.message, { color: theme.text }]}>{request.customer_message}</Text>
                  </View>
                ) : null}

                {open && request.status === 'pending' ? (
                  <InsetRow title="Marcar contato iniciado" tone="action" onPress={() => beginReview(request, 'contacted')} />
                ) : null}
                {open ? (
                  <InsetRow title="Ativar plano" tone="action" onPress={() => beginReview(request, 'approve')} />
                ) : null}
                {open ? (
                  <InsetRow title="Recusar solicitação" tone="danger" onPress={() => beginReview(request, 'reject')} />
                ) : null}
              </InsetGroup>
            );
          })}
        </ScrollView>
      )}

      <Modal visible={!!reviewTarget} transparent animationType="fade" onRequestClose={closeReview}>
        <View style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.modal, { backgroundColor: theme.surface }]}>
            <IconTile icon={ACTION_TILE[reviewAction].icon} color={ACTION_TILE[reviewAction].color} size={44} />
            <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.text }]}>{ACTION_LABEL[reviewAction]}</Text>
            <Text style={[styles.modalText, { color: theme.textSecondary }]}>
              {reviewAction === 'approve'
                ? 'A assinatura será ativada manualmente. Para uma prefeitura nova, a organização será criada automaticamente.'
                : 'Registre uma observação interna para manter o histórico comercial.'}
            </Text>
            <FormField
              label="Observação interna"
              value={reviewNote}
              onChangeText={value => setReviewNote(value.slice(0, 1000))}
              placeholder="Observação interna (opcional)"
              multiline
              helperText="Opcional · máximo de 1.000 caracteres"
            />
            <View style={styles.modalActions}>
              <Button label="Cancelar" variant="ghost" onPress={closeReview} disabled={reviewing} style={styles.modalButton} />
              <Button label="Confirmar" variant={reviewAction === 'reject' ? 'danger' : 'primary'} onPress={performReview} disabled={reviewing} loading={reviewing} style={styles.modalButton} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  metricsRow: { gap: 10, padding: 16 },
  metricCard: { width: 120 },
  filters: { paddingHorizontal: 16, paddingBottom: 12 },
  segmented: { minHeight: 44 },
  content: { paddingTop: 8, gap: 20 },
  cardTop: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingHorizontal: 16, paddingVertical: 12 },
  planName: { ...TextStyles.headline },
  date: { ...TextStyles.footnote, marginTop: 2 },
  status: { flexDirection: 'row', gap: 5, alignItems: 'center', borderRadius: 999, paddingHorizontal: 10, minHeight: 26 },
  statusText: { ...TextStyles.footnote, fontWeight: FontWeight.semibold },
  messageBlock: { paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  messageLabel: { ...TextStyles.footnote },
  message: { ...TextStyles.subhead },
  modalOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modal: { width: '100%', maxWidth: 500, borderRadius: SpacingAlias.radiusLg, padding: 20 },
  modalTitle: { ...TextStyles.title3, marginTop: 14 },
  modalText: { ...TextStyles.subhead, marginTop: 6, marginBottom: 12 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  modalButton: { flex: 1 },
});
