import React from 'react';
import { Alert, Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ownerActionError } from '../../services/OwnerAdministrationService';
import { useTheme } from '../../context/ThemeContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { canCoordinateOrganization, isBillingActive, needsSubscriptionConfirmation, usagePercent } from '../../utils/subscription';
import { supabase } from '../../utils/supabase';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { PortalStateCard, PortalStatusBadge } from '../../components/portal';
import SecaoFaturas from '../../components/billing/SecaoFaturas';
import { TextStyles } from '../../constants/Typography';
import { AppHeader, Card, IconTile, InsetGroup, InsetRow, Button, FormField, SectionHeader, StateBanner } from '../../components/ui';

const RESOURCE_LABELS: Record<string, string> = {
  users: 'Agentes',
  inspections: 'Vistorias',
  invitations: 'Convites',
  storage_bytes: 'Armazenamento',
  sessions: 'Sessões',
};

const FEATURE_LABELS: Record<string, string> = {
  inspection_standard: 'Vistoria padrão',
  inspection_arv: 'Vistoria de Árvores (ARV)',
  training_mode: 'Modo treinamento',
  reports_basic: 'Relatórios básicos',
  reports_advanced: 'Relatórios avançados',
  reports_institutional: 'Relatórios institucionais',
  indicators_essential: 'Indicadores essenciais',
  indicators_complete: 'Indicadores completos',
  indicators_custom: 'Indicadores personalizados',
  municipal_coordination: 'Coordenação municipal',
};

const FEATURE_DESCRIPTIONS: Record<string, string> = {
  inspection_standard: 'Formulários de vistoria e protocolo técnico.',
  inspection_arv: 'Avaliação de risco de árvores.',
  training_mode: 'Registros de treinamento separados da operação oficial.',
  reports_basic: 'Emissão do relatório técnico da vistoria.',
  reports_advanced: 'Relatórios com indicadores e consolidação avançada.',
  reports_institutional: 'Relatórios institucionais da prefeitura.',
  indicators_essential: 'Indicadores essenciais da operação.',
  indicators_complete: 'Painel completo de indicadores.',
  indicators_custom: 'Indicadores configurados pela prefeitura.',
  municipal_coordination: 'Equipe, convites e coordenação municipal.',
};

const formatPrice = (cents?: number | null) => cents == null
  ? 'Personalizado'
  : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

const formatRenewal = (value?: string | null) => {
  if (!value) return 'A definir';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'A definir' : date.toLocaleDateString('pt-BR');
};

export default function AssinaturaScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { context, loading, error, refresh } = useSubscription();
  const billingActive = isBillingActive(context);
  const needsConfirmation = billingActive && needsSubscriptionConfirmation(context?.subscription);
  const [individualKey, setIndividualKey] = React.useState('');
  const [redeemingKey, setRedeemingKey] = React.useState(false);
  const keyLock = React.useRef(false);
  const [keyError, setKeyError] = React.useState<string | null>(null);
  const redeemKey = async () => {
    if (keyLock.current) return;
    keyLock.current = true; setRedeemingKey(true); setKeyError(null); Keyboard.dismiss();
    try {
      const { data, error } = await supabase.rpc('redeem_individual_access_key', { p_code: individualKey.trim().toUpperCase() });
      if (error || !data?.ok) throw new Error(error?.message || data?.error || 'Falha ao ativar a chave.');
      setIndividualKey(''); await refresh(); Alert.alert('Chave resgatada', data.access_until ? `Acesso liberado até ${new Date(data.access_until).toLocaleDateString('pt-BR')}.` : 'Esta chave já foi resgatada por você.');
    } catch (cause) { setKeyError(ownerActionError(cause)); }
    finally { keyLock.current = false; setRedeemingKey(false); }
  };
  const [inviteToken, setInviteToken] = React.useState('');
  const canCoordinate = canCoordinateOrganization(context?.membership?.role);
  const usage = (context?.usage || []).filter(item => {
    if (item.resource === 'storage_bytes') return false;
    if (context?.plan?.audience === 'individual' && item.resource === 'invitations') return false;
    return item.resource in RESOURCE_LABELS;
  });
  const features = Object.entries(context?.features || {})
    .filter(([code, enabled]) => enabled && code in FEATURE_LABELS);

  const acceptInvite = async () => {
    const token = inviteToken.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (token.length < 12) {
      Alert.alert('Convite inválido', 'Informe o código completo recebido da prefeitura.');
      return;
    }
    const { data, error: inviteError } = await supabase.rpc('accept_organization_invite', { p_token: token });
    if (inviteError || !data?.accepted) {
      const reasons: Record<string, string> = {
        invalid: 'Código inválido.',
        expired: 'Este convite expirou.',
        already_used: 'Este convite já foi utilizado.',
        already_member: 'Sua conta já pertence a uma organização.',
        limit_reached: 'A prefeitura atingiu o limite de agentes.',
      };
      Alert.alert('Convite não aceito', inviteError?.message || reasons[data?.reason] || 'Não foi possível aceitar o convite.');
      return;
    }
    setInviteToken('');
    await refresh();
    Alert.alert('Convite aceito', 'Sua conta agora está vinculada à organização.');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Plano"
          subtitle={billingActive ? 'Plano, consumo e recursos' : undefined}
          onBack={() => router.back()}
          backLabel="Mais"
          large
          actionIcon="refresh-cw"
          actionLabel="Atualizar assinatura"
          onAction={() => void refresh()}
        />
      </View>

      {loading ? (
        <View style={styles.loading}>
          <PortalStateCard kind="loading" title="Carregando assinatura" description="Consultando plano, consumo e permissões." />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {error ? (
            <PortalStateCard
              kind="error"
              title="Não foi possível atualizar a assinatura"
              description={error}
              actionLabel="Tentar novamente"
              onAction={() => void refresh()}
              compact
            />
          ) : null}

          {!context?.organization ? (
            <Card>
              <SectionHeader title="Ativar acesso por chave" subtitle="Recebeu uma chave IND-? Cole aqui para liberar sua conta individual pelo prazo autorizado. Não é um convite de prefeitura nem código de turma." />
              <FormField
                label="Chave de acesso individual"
                value={individualKey}
                onChangeText={setIndividualKey}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={36}
                placeholder="IND-…"
                error={keyError ?? undefined}
              />
              <Button label={redeemingKey ? 'Ativando…' : 'Ativar chave'} disabled={redeemingKey || !/^IND-[A-F0-9]{32}$/i.test(individualKey.trim())} onPress={() => void redeemKey()} fullWidth style={styles.buttonSpacing} />
            </Card>
          ) : null}
          {!billingActive && !error ? (
            <>
              <InsetGroup style={styles.group}>
                <View style={styles.offCard}>
                  <IconTile icon="credit-card" color="gray" size={44} />
                  <View style={styles.offCopy}>
                    <Text style={[styles.offTitle, { color: theme.text }]}>Cobrança desativada</Text>
                    <Text style={[styles.offText, { color: theme.textSecondary }]}>
                      Faturas, comprovantes e checkout estão desligados. Nenhuma fatura é gerada e nenhum acesso é bloqueado por assinatura. Os dados já registrados foram preservados.
                    </Text>
                  </View>
                </View>
              </InsetGroup>
              <InsetGroup
                header="Sua conta"
                footer={`${usage.length ? 'Os limites do plano continuam valendo. ' : ''}Nenhuma função é bloqueada por pagamento.`}
                style={styles.group}
              >
                <InsetRow title="Plano" value={context?.plan?.name || 'Sem plano definido'} />
                <InsetRow title="Organização" value={context?.organization?.display_name || 'Conta individual'} />
                <InsetRow title="Situação" value="Liberado" />
              </InsetGroup>
              {usage.length ? (
                <InsetGroup header="Consumo" style={styles.group}>
                  {usage.map(item => (
                    <InsetRow key={item.resource} title={RESOURCE_LABELS[item.resource] || item.resource} value={`${item.consumed} de ${item.limit ?? '∞'}`} />
                  ))}
                </InsetGroup>
              ) : null}
              {features.length ? (
                <InsetGroup header="Recursos do plano" separatorInset={58} style={styles.group}>
                  {features.map(([code]) => (
                    <InsetRow
                      key={code}
                      title={FEATURE_LABELS[code]}
                      subtitle={FEATURE_DESCRIPTIONS[code] || 'Recurso liberado para este plano.'}
                      leading={<IconTile icon="check" color="green" />}
                    />
                  ))}
                </InsetGroup>
              ) : null}
            </>
          ) : null}
          {billingActive || error ? (<>
          <Card>
            <View style={styles.heroTop}>
              <View style={[styles.planIcon, { backgroundColor: theme.secondary }]}>
                <Feather name="package" size={24} color={theme.primary} />
              </View>
              <PortalStatusBadge
                status={context?.subscription?.status}
                label={error ? 'Dados não atualizados'
                  : needsConfirmation ? 'Renovação a confirmar'
                  : !context?.subscription ? (context?.enforced && billingActive ? 'Não configurada' : 'Migração sem bloqueios')
                  : !billingActive ? 'Cobrança desativada' : undefined}
              />
            </View>
            <Text style={[styles.eyebrow, { color: theme.primary }]}>PLANO ATUAL</Text>
            <Text style={[styles.plan, { color: theme.text }]}>{context?.plan?.name || 'Sem plano definido'}</Text>
            <Text style={[styles.organization, { color: theme.textSecondary }]}>
              {context?.organization?.display_name || 'Conta individual'}
            </Text>
            {billingActive && context?.plan?.commercial ? (
              <View style={[styles.commercialGrid, { borderTopColor: theme.border }]}>
                <CommercialMetric label="Mensalidade" value={formatPrice(context.plan.commercial.monthly_price_cents)} theme={theme} />
                <CommercialMetric label="Teste" value={`${context.plan.commercial.trial_days || 0} dias`} theme={theme} />
                <CommercialMetric label="Carência" value={`${context.plan.commercial.grace_days || 0} dias`} theme={theme} />
                <CommercialMetric label={needsConfirmation ? 'Fim do último ciclo' : 'Renovação'} value={formatRenewal(context.subscription?.period_end)} theme={theme} />
              </View>
            ) : null}
          </Card>
          {needsConfirmation && <StateBanner variant="warning" title="Renovação pendente de confirmação" description="O último ciclo terminou. Atualize a assinatura para consultar o status registrado no servidor." />}

          {billingActive ? <SecaoFaturas /> : null}

          <SectionHeader title="Consumo" subtitle="Uso atual dos limites contratados" />
          {usage.length === 0 ? (
            <PortalStateCard kind="empty" title="Nenhum limite comercial configurado" description="O consumo aparecerá quando os limites do plano forem publicados." compact />
          ) : (
            <View style={styles.usageGrid}>
              {usage.map(item => {
                const percent = usagePercent(item) ?? 0;
                const tone = percent >= 100 ? theme.error : percent >= item.warning_percent ? theme.warning : theme.primary;
                return (
                  <Card key={item.resource} style={styles.usageCard}>
                    <View style={styles.usageHeader}>
                      <Text style={[styles.usageLabel, { color: theme.text }]}>{RESOURCE_LABELS[item.resource] || item.resource}</Text>
                      <Text style={[styles.usageValue, { color: theme.text }]}>{item.consumed} / {item.limit ?? '∞'}</Text>
                    </View>
                    <Text style={[styles.usageDetail, { color: theme.textSecondary }]}>{Math.round(percent)}% utilizado</Text>
                    {item.limit !== null ? (
                      <View style={[styles.track, { backgroundColor: theme.surfaceVariant }]}>
                        <View style={[styles.fill, { width: `${percent}%`, backgroundColor: tone }]} />
                      </View>
                    ) : null}
                  </Card>
                );
              })}
            </View>
          )}

          <SectionHeader title="Recursos do plano" subtitle="Funcionalidades liberadas para esta conta" />
          {features.length === 0 ? (
            <StateBanner title="Modo de compatibilidade" description="Os recursos disponíveis permanecem liberados durante a migração." />
          ) : (
            <InsetGroup separatorInset={58} style={styles.group}>
              {features.map(([code]) => (
                <InsetRow
                  key={code}
                  title={FEATURE_LABELS[code]}
                  subtitle={FEATURE_DESCRIPTIONS[code] || 'Recurso liberado para este plano.'}
                  leading={<IconTile icon="check" color="green" />}
                />
              ))}
            </InsetGroup>
          )}
          </>) : null}

          {!context?.organization ? (
            <Card>
              <IconTile icon="link" size={44} style={styles.inviteIcon} />
              <SectionHeader title="Entrar em uma prefeitura" subtitle="O convite vincula sua conta a uma organização e só pode ser usado uma vez." />
              <FormField
                label="Código do convite"
                value={inviteToken}
                onChangeText={setInviteToken}
                autoCapitalize="characters"
                placeholder="CÓDIGO DO CONVITE"
                helperText="Use o código completo enviado pelo administrador."
              />
              <Button label="Aceitar convite" onPress={() => void acceptInvite()} fullWidth style={styles.buttonSpacing} />
            </Card>
          ) : null}

          {billingActive ? (
            <View style={styles.actions}>
              {canCoordinate ? (
                <Button
                  label="Coordenação municipal"
                  onPress={() => router.push('/(panel)/coordenacao')}
                  variant="secondary"
                  fullWidth
                  iconLeft={<Feather name="users" size={18} color={theme.primary} />}
                />
              ) : null}
              <Button
                label="Conhecer planos"
                onPress={() => router.push('/(panel)/planos')}
                fullWidth
                iconLeft={<Feather name="credit-card" size={18} color={theme.onPrimary} />}
              />
              <Button
                label="Abrir chamado"
                onPress={() => router.push('/(panel)/suporte')}
                variant="secondary"
                fullWidth
                iconLeft={<Feather name="help-circle" size={18} color={theme.primary} />}
              />
            </View>
          ) : (
            // Cobrança desativada: sem catálogo de planos (preço, ciclo); ficam coordenação e suporte.
            <InsetGroup separatorInset={58} style={styles.group}>
              {canCoordinate ? (
                <InsetRow title="Coordenação municipal" leading={<IconTile icon="users" color="indigo" />} onPress={() => router.push('/(panel)/coordenacao')} />
              ) : null}
              <InsetRow title="Abrir chamado" leading={<IconTile icon="help-circle" />} onPress={() => router.push('/(panel)/suporte')} />
            </InsetGroup>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function CommercialMetric({ label, value, theme }: { label: string; value: string; theme: ReturnType<typeof useTheme>['theme'] }) {
  return (
    <View style={styles.commercialMetric}>
      <Text style={[styles.commercialLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.commercialValue, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  usageCard: { flexGrow: 1, flexBasis: '46%', minWidth: 144 },
  group: { marginHorizontal: -4 }, // conteúdo tem padding 20: grupo fica a 16 pt da borda
  offCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, padding: 16 },
  offCopy: { flex: 1, gap: 4 },
  offTitle: { ...TextStyles.title3, fontWeight: '600' },
  offText: { ...TextStyles.subhead },
  inviteIcon: { marginBottom: 12 },
  container: { flex: 1 },
  content: { padding: 20, gap: 20 },
  loading: { padding: 20 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 },
  planIcon: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, letterSpacing: 1.4, fontWeight: '800' },
  plan: { fontSize: 28, fontWeight: '800', marginTop: 5 },
  organization: { marginTop: 4, fontSize: 13 },
  commercialGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, borderTopWidth: 1, marginTop: 18, paddingTop: 16 },
  commercialMetric: { flexGrow: 1, minWidth: 82 },
  commercialLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase' },
  commercialValue: { fontSize: 14, fontWeight: '800', marginTop: 4 },
  usageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  usageHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  usageLabel: { flex: 1, fontSize: 13, fontWeight: '700' },
  usageValue: { fontSize: 13, fontWeight: '800' },
  usageDetail: { fontSize: 11, marginTop: 6 },
  track: { height: 7, borderRadius: 99, marginTop: 12, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 99 },
  buttonSpacing: { marginTop: 16 },
  actions: { gap: 10 },
});
