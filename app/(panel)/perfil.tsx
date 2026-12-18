import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeMode, useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { useNotifications } from '../../context/NotificationContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { resolveMobileOrganizationAccess } from '../../services/MobileAccessService';
import { supabase } from '../../utils/supabase';
import { FormField, FormSheet, IconTile, InsetGroup, InsetRow, LargeTitle, OptionSheet, Segmented, StateBanner, Switch } from '../../components/ui';
import { AppUpdateProfileGroup } from '../../components/update/AppUpdateBanner';
import { DashboardGuide } from '../../components/DashboardGuide';
import { tcTile } from '../../constants/tokens';
import { resolveInstitutionalIdentity } from '../../utils/institutionalIdentity';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { getVistoriasNaoSincronizadas } from '../../utils/database';
import { FontWeight, TabularNums, TextStyles } from '../../constants/Typography';
import {
  linkCustomerGoogleIdentity,
  requestCustomerPasswordRecovery,
  translateCustomerIdentityError,
} from '../../services/CustomerAuthService';
import { GoogleMark } from '../../components/brand';

const ROLE_LABELS: Record<string, string> = {
  agent: 'Agente',
  supervisor: 'Supervisor',
  admin: 'Administrador',
  master_admin: 'Master Admin',
  owner: 'Proprietário TCS',
  developer: 'Desenvolvimento TCS',
  support: 'Suporte TCS',
  auditor: 'Auditoria TCS',
};

/** Os três temas da prancha ficam no segmentado; os outros quatro, que o app já tinha, seguem numa folha. */
const BASE_THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];

const EXTRA_THEMES: {
  value: ThemeMode;
  label: string;
  icon: React.ComponentProps<typeof Feather>['name'];
}[] = [
  { value: 'orca', label: 'Orca', icon: 'activity' },
  { value: 'dracula', label: 'Dracula', icon: 'zap' },
  { value: 'nord', label: 'Nord', icon: 'wind' },
  { value: 'gruvbox', label: 'Gruvbox', icon: 'coffee' },
];

/** Guia do app por perfil (saiu da barra do Início; fica aqui, junto do suporte). */
const GUIDE_ROLE: Record<string, string> = { agent: 'agent', supervisor: 'supervisor', admin: 'admin', master_admin: 'master_admin' };

function iniciais(nome?: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

function formatarTelefone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const local = digits.startsWith('55') ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return phone;
}

function normalizarTelefone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  let local = digits;
  if (digits.startsWith('55') && digits.length > 11) local = digits.slice(2);
  if (local.length < 10 || local.length > 11) return null;
  return `+55${local}`;
}

export default function PerfilScreen() {
  const { theme, themeMode, setThemeMode } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const {
    session,
    profile: authProfile,
    loading: authLoading,
    signOut,
    refreshProfile,
  } = useAuth();
  const { isOnlineReal } = useConnectivity();
  const { hasPermission, pushSupported, solicitarPermissao } = useNotifications();
  const { context: subscriptionContext } = useSubscription();
  const access = resolveMobileOrganizationAccess(authProfile, subscriptionContext);

  const [dataSheetVisible, setDataSheetVisible] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [savingData, setSavingData] = useState(false);
  const [dataError, setDataError] = useState<string | undefined>(undefined);
  const [lgpdExpanded, setLgpdExpanded] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [googleLinking, setGoogleLinking] = useState(false);
  const [googleLinkedLocally, setGoogleLinkedLocally] = useState(false);
  const [notificationUpdating, setNotificationUpdating] = useState(false);
  const [themeSheetVisible, setThemeSheetVisible] = useState(false);
  const [naoEnviadasAparelho, setNaoEnviadasAparelho] = useState(0);

  // Vistorias deste aparelho ainda não enviadas, para a linha "Sincronização" e o alerta de sair.
  useEffect(() => {
    const uid = authProfile?.uid;
    if (!uid) { setNaoEnviadasAparelho(0); return; }
    try { setNaoEnviadasAparelho(getVistoriasNaoSincronizadas().filter(v => v.agente_uid === uid).length); } catch { setNaoEnviadasAparelho(0); }
  }, [authProfile?.uid]);

  // Números do perfil (agente e supervisor): vistorias no servidor, média da nota do QE na revisão mais recente
  // de cada vistoria e vistorias deste aparelho ainda não enviadas. Sem dado confiável, o número não aparece.
  const [numeros, setNumeros] = useState<{ vistorias: number | null; nota: number | null; naoEnviadas: number } | null>(null);
  useEffect(() => {
    const uid = authProfile?.uid;
    if (!uid || !['agent', 'supervisor'].includes(authProfile?.role ?? '')) { setNumeros(null); return; }
    let ativo = true;
    let naoEnviadas = 0;
    try { naoEnviadas = getVistoriasNaoSincronizadas().filter(v => v.agente_uid === uid).length; } catch { naoEnviadas = 0; }
    setNumeros({ vistorias: null, nota: null, naoEnviadas });
    if (!isOnlineReal) return () => { ativo = false; };
    Promise.all([
      supabase.from('vistorias').select('id', { count: 'exact', head: true }).eq('agenteUid', uid),
      supabase.from('revisoes_qe').select('vistoria_id, ciclo, status, nota, vistorias!inner("agenteUid")').eq('vistorias.agenteUid', uid),
    ]).then(([total, revisoes]) => {
      if (!ativo) return;
      let nota: number | null = null;
      if (!revisoes.error && Array.isArray(revisoes.data)) {
        const ultima = new Map<string, { ciclo: number; status: string; nota: number | null }>();
        for (const row of revisoes.data as { vistoria_id: string; ciclo: number; status: string; nota: number | null }[]) {
          const atual = ultima.get(row.vistoria_id);
          if (!atual || row.ciclo > atual.ciclo) ultima.set(row.vistoria_id, row);
        }
        const notas = [...ultima.values()].filter(r => r.status !== 'pendente' && typeof r.nota === 'number').map(r => r.nota as number);
        nota = notas.length ? notas.reduce((soma, n) => soma + n, 0) / notas.length : null;
      }
      setNumeros({ vistorias: total.error ? null : total.count ?? null, nota, naoEnviadas });
    }).catch(() => null);
    return () => { ativo = false; };
  }, [authProfile?.uid, authProfile?.role, isOnlineReal]);

  const openPersonalData = () => {
    setNameInput(authProfile?.name || '');
    setPhoneInput(authProfile?.phone ? formatarTelefone(authProfile.phone) : '');
    setDataError(undefined);
    setDataSheetVisible(true);
  };

  // Mesmos RPCs de antes (update_my_display_name e update_my_phone), agora numa folha só.
  const savePersonalData = async () => {
    if (!authProfile) return;
    const name = nameInput.trim();
    if (!name) { setDataError('Informe o seu nome.'); return; }
    const currentPhone = authProfile.phone ? formatarTelefone(authProfile.phone) : '';
    const phoneChanged = phoneInput.trim() !== currentPhone && phoneInput.trim() !== '';
    const normalized = phoneChanged ? normalizarTelefone(phoneInput) : null;
    if (phoneChanged && !normalized) { setDataError('Informe um número brasileiro com DDD.'); return; }
    setSavingData(true);
    setDataError(undefined);
    try {
      if (name !== (authProfile.name || '')) {
        const { error } = await supabase.rpc('update_my_display_name', { p_name: name });
        if (error) throw error;
      }
      if (normalized) {
        const { error } = await supabase.rpc('update_my_phone', { p_phone: normalized });
        if (error) throw error;
      }
      await refreshProfile();
      setDataSheetVisible(false);
    } catch {
      setDataError('Não foi possível salvar. Confira sua conexão e tente novamente.');
    } finally {
      setSavingData(false);
    }
  };

  const resetPassword = async () => {
    if (!authProfile?.email || resetLoading) return;
    setResetLoading(true);
    try {
      await requestCustomerPasswordRecovery(authProfile.email);
      setResetSent(true);
    } catch {
      Alert.alert('E-mail não enviado', 'Não foi possível enviar o link agora. Tente novamente.');
    } finally {
      setResetLoading(false);
    }
  };

  const linkGoogle = async () => {
    if (googleLinking) return;
    setGoogleLinking(true);
    try {
      const result = await linkCustomerGoogleIdentity();
      if (result === 'completed' || result === 'already-linked') {
        setGoogleLinkedLocally(true);
        Alert.alert('Conta Google vinculada', 'Você poderá usar o Google neste mesmo acesso.');
      }
    } catch (cause) {
      Alert.alert('Não foi possível vincular', translateCustomerIdentityError(cause));
    } finally {
      setGoogleLinking(false);
    }
  };

  // Com vistorias não enviadas, o alerta da prancha: elas ficam no aparelho e só são enviadas quando a mesma
  // pessoa entrar de novo (conferido no SyncService). Sem pendências, o alerta de sempre.
  const handleLogout = () => {
    const message = naoEnviadasAparelho > 0
      ? 'Há vistorias não enviadas. Elas ficam neste aparelho até você entrar de novo.'
      : 'Você precisará entrar novamente para acessar o aplicativo.';
    Alert.alert('Sair da conta?', message, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: async () => signOut() },
    ]);
  };

  const ativarNotificacoes = async () => {
    if (notificationUpdating || !pushSupported) return;
    setNotificationUpdating(true);
    try {
      const granted = await solicitarPermissao();
      if (!granted) {
        Alert.alert(
          'Notificações desativadas',
          'Permita as notificações nas configurações do aparelho para receber avisos.',
          [
            { text: 'Agora não', style: 'cancel' },
            { text: 'Abrir configurações', onPress: () => void Linking.openSettings() },
          ],
        );
      }
    } catch {
      Alert.alert('Não foi possível ativar', 'Confira sua conexão e tente novamente em alguns instantes.');
    } finally {
      setNotificationUpdating(false);
    }
  };

  // Desligar depende do sistema: o app não guarda essa preferência, então leva às configurações do aparelho.
  const desligarNotificacoes = () => {
    Alert.alert(
      'Desligar avisos no celular?',
      'Os avisos são desligados nas configurações do aparelho.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Abrir configurações', onPress: () => void Linking.openSettings() },
      ],
    );
  };

  if (authLoading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const roleLabel = ROLE_LABELS[authProfile?.role ?? ''] || authProfile?.role || 'Usuário';
  const organizationName = resolveInstitutionalIdentity(subscriptionContext)?.organizationName || authProfile?.municipio || null;
  const googleLinked = googleLinkedLocally
    || (session?.user.identities?.some(identity => identity.provider === 'google') ?? false);
  const pushOn = pushSupported && hasPermission;
  const isBaseTheme = BASE_THEMES.some(option => option.value === themeMode);
  const extraTheme = EXTRA_THEMES.find(option => option.value === themeMode);
  const guideRole = GUIDE_ROLE[authProfile?.role ?? ''];
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top, paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle title="Perfil" style={styles.largeTitle} />

        {access.requiresOrganizationLink ? (
          <StateBanner
            variant="warning"
            title="Organização não vinculada"
            description="Solicite ao responsável a vinculação da sua conta pelo painel web para liberar os avisos e recursos municipais."
          />
        ) : null}

        <View style={styles.identity}>
          <View style={[styles.avatar, { backgroundColor: tcTile.indigo }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>{iniciais(authProfile?.name)}</Text>
          </View>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={2} accessibilityRole="header">
            {authProfile?.name || 'Nome não definido'}
          </Text>
          <Text style={[TextStyles.subhead, styles.center, { color: theme.textSecondary }]}>
            {[roleLabel, organizationName].filter(Boolean).join(' · ')}
          </Text>
        </View>

        {numeros ? (
          <View style={[styles.numeros, { backgroundColor: theme.surface }]} accessibilityRole="summary">
            <View style={styles.numero}>
              <Text style={[styles.numeroValor, { color: theme.text }]}>{numeros.vistorias ?? '—'}</Text>
              <Text style={[styles.numeroRotulo, { color: theme.textSecondary }]}>Vistorias</Text>
            </View>
            {numeros.nota !== null ? (
              <>
                <View style={[styles.divisor, { backgroundColor: theme.divider }]} />
                <View style={styles.numero}>
                  <Text style={[styles.numeroValor, { color: theme.text }]}>{numeros.nota.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</Text>
                  <Text style={[styles.numeroRotulo, { color: theme.textSecondary }]}>Nota do QE</Text>
                </View>
              </>
            ) : null}
            <View style={[styles.divisor, { backgroundColor: theme.divider }]} />
            <View style={styles.numero}>
              <Text style={[styles.numeroValor, { color: numeros.naoEnviadas ? theme.warningText : theme.text }]}>{numeros.naoEnviadas}</Text>
              <Text style={[styles.numeroRotulo, { color: theme.textSecondary }]}>Não enviadas</Text>
            </View>
          </View>
        ) : null}

        <InsetGroup header="Conta" separatorInset={58} style={styles.group}>
          <InsetRow
            title="Dados pessoais"
            subtitle="Nome, e-mail e WhatsApp"
            leading={<IconTile icon="user" color="blue" />}
            onPress={openPersonalData}
          />
          {authProfile?.role === 'owner' ? (
            <InsetRow
              title="Modo do proprietário"
              subtitle="Escolher entre acompanhar e administrar pelo aplicativo"
              leading={<IconTile icon="sliders" color="gray" />}
              onPress={() => router.push('/(panel)/internal/modo')}
            />
          ) : null}
        </InsetGroup>

        <View style={styles.group}>
          <Text accessibilityRole="header" style={[styles.sectionHeader, { color: theme.textSecondary }]}>Aparência</Text>
          <Segmented<ThemeMode>
            accessibilityLabel="Tema do aplicativo"
            options={BASE_THEMES}
            value={themeMode}
            onChange={setThemeMode}
          />
          <Text style={[styles.sectionFooter, { color: theme.textSecondary }]}>
            Sistema segue o ajuste do aparelho.
          </Text>
        </View>
        <InsetGroup style={styles.group} separatorInset={16}>
          <InsetRow
            title="Outros temas"
            value={extraTheme && !isBaseTheme ? extraTheme.label : undefined}
            onPress={() => setThemeSheetVisible(true)}
          />
        </InsetGroup>

        <InsetGroup
          header="Notificações"
          separatorInset={58}
          style={styles.group}
          footer={pushSupported ? 'Devoluções do QE, agenda e sincronização.' : 'Disponíveis na versão instalada do aplicativo.'}
        >
          <InsetRow
            title="Avisos no celular"
            leading={<IconTile icon="bell" color="red" />}
            trailing={notificationUpdating ? <ActivityIndicator size="small" color={theme.primary} /> : (
              <Switch
                accessibilityLabel="Avisos no celular"
                value={pushOn}
                disabled={!pushSupported}
                onValueChange={(next) => (next ? void ativarNotificacoes() : desligarNotificacoes())}
              />
            )}
          />
        </InsetGroup>

        <InsetGroup header="Segurança e dados" separatorInset={58} style={styles.group}>
          <InsetRow
            title="Alterar senha"
            subtitle={resetSent ? 'Link enviado por e-mail' : 'Enviar link de redefinição'}
            leading={<IconTile icon="lock" color="gray" />}
            trailing={resetLoading ? <ActivityIndicator size="small" color={theme.primary} /> : undefined}
            chevron={!resetSent && !resetLoading}
            disabled={resetLoading || resetSent}
            onPress={resetPassword}
          />
          <InsetRow
            title="Sincronização"
            value={naoEnviadasAparelho ? `${naoEnviadasAparelho} na fila` : 'Em dia'}
            leading={<IconTile icon="refresh-cw" color={naoEnviadasAparelho ? 'orange' : 'green'} />}
          />
          <InsetRow
            title="Conta Google"
            subtitle={googleLinked ? 'Vinculada' : !isOnlineReal ? 'Sem conexão' : 'Vincular a este acesso'}
            leading={googleLinked
              ? <IconTile icon="check-circle" color="green" />
              : <View style={[styles.brandIcon, { backgroundColor: '#FFFFFF', borderColor: theme.border }]}>{googleLinking ? <ActivityIndicator size="small" color={theme.primary} /> : <GoogleMark size={18} />}</View>}
            chevron={!googleLinked}
            disabled={!googleLinked && (googleLinking || !isOnlineReal)}
            onPress={googleLinked ? undefined : linkGoogle}
          />
          <InsetRow
            title="Privacidade e LGPD"
            subtitle="Como seus dados são protegidos"
            leading={<IconTile icon="shield" color="teal" />}
            trailing={<Feather name={lgpdExpanded ? 'chevron-up' : 'chevron-down'} size={20} color={theme.textTertiary} />}
            chevron={false}
            onPress={() => setLgpdExpanded(value => !value)}
          />
        </InsetGroup>

        {resetSent ? (
          <StateBanner variant="success" title="Link enviado" description="Abra o e-mail para criar uma nova senha." />
        ) : null}

        {lgpdExpanded ? (
          <View style={[styles.privacyCard, { backgroundColor: theme.surface }]}>
            <Text style={[TextStyles.headline, { color: theme.text }]}>Seus dados no TCS</Text>
            <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
              Usamos dados de identificação, contato, localização e evidências somente para autenticação,
              vistorias e comunicação operacional da Defesa Civil.
            </Text>
            <View style={[styles.privacyNotice, { backgroundColor: theme.successLight }]}>
              <Feather name="check-circle" size={16} color={theme.successText} />
              <Text style={[TextStyles.footnote, styles.flex, { color: theme.successText }]}>
                Nenhum dado pessoal é vendido. Você pode solicitar correção ou exclusão pelo suporte.
              </Text>
            </View>
          </View>
        ) : null}

        <InsetGroup header="Suporte" separatorInset={58} style={styles.group}>
          <InsetRow
            title="Ajuda e suporte"
            subtitle="Fale com a equipe TCS"
            leading={<IconTile icon="help-circle" color="blue" />}
            onPress={() => router.push('/(panel)/suporte')}
          />
          {guideRole ? (
            <DashboardGuide
              role={guideRole}
              renderTrigger={(open) => (
                <InsetRow
                  title="Guia do app"
                  subtitle="Como usar cada módulo"
                  leading={<IconTile icon="book-open" color="indigo" />}
                  onPress={open}
                />
              )}
            />
          ) : null}
        </InsetGroup>

        <AppUpdateProfileGroup style={styles.group} />

        <InsetGroup style={styles.group}>
          <InsetRow title="Sair da conta" tone="danger" onPress={handleLogout} />
        </InsetGroup>

        <Text style={[TextStyles.footnote, styles.center, styles.version, { color: theme.textSecondary }]}>
          {[`TCS ${version}`, authProfile?.municipio].filter(Boolean).join(' · ')}
        </Text>
      </ScrollView>

      <FormSheet
        visible={dataSheetVisible}
        title="Dados pessoais"
        onCancel={() => setDataSheetVisible(false)}
        onSubmit={() => void savePersonalData()}
        submitLabel="Salvar"
        submitting={savingData}
        submitDisabled={!nameInput.trim()}
        error={dataError}
      >
        <InsetGroup style={styles.sheetGroup}>
          <FormField variant="settings" label="Nome" value={nameInput} onChangeText={setNameInput} autoCapitalize="words" autoComplete="name" />
          <FormField variant="settings" label="E-mail" value={authProfile?.email ?? ''} editable={false} />
          <FormField
            variant="settings"
            label="WhatsApp"
            value={phoneInput}
            onChangeText={setPhoneInput}
            placeholder="(11) 98765-4321"
            keyboardType="phone-pad"
            maxLength={16}
          />
        </InsetGroup>
        <Text style={[TextStyles.footnote, styles.sheetNote, { color: theme.textSecondary }]}>
          O e-mail é a sua credencial de acesso e não é alterado pelo app. O WhatsApp nunca é compartilhado.
        </Text>
      </FormSheet>

      <OptionSheet
        visible={themeSheetVisible}
        title="Outros temas"
        description="Temas extras do aplicativo neste aparelho."
        options={EXTRA_THEMES.map(option => ({
          key: option.value,
          title: option.label,
          icon: option.icon,
          selected: themeMode === option.value,
        }))}
        onSelect={key => {
          setThemeMode(key as ThemeMode);
          setThemeSheetVisible(false);
        }}
        onDismiss={() => setThemeSheetVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingHorizontal: 16, gap: 24 },
  largeTitle: { paddingHorizontal: 4 },
  identity: { alignItems: 'center', gap: 4 },
  avatar: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  avatarText: { fontSize: 32, fontWeight: FontWeight.semibold, color: '#FFFFFF' },
  name: { fontSize: 22, lineHeight: 28, fontWeight: FontWeight.bold, textAlign: 'center' },
  center: { textAlign: 'center' },
  numeros: { flexDirection: 'row', borderRadius: 12, paddingVertical: 12 },
  numero: { flex: 1, alignItems: 'center' },
  divisor: { width: StyleSheet.hairlineWidth, marginVertical: 4 },
  numeroValor: { fontSize: 22, lineHeight: 28, fontWeight: FontWeight.bold, ...TabularNums },
  numeroRotulo: { ...TextStyles.footnote, marginTop: 2 },
  group: { marginHorizontal: 0 },
  sectionHeader: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: 16, marginBottom: 6 },
  sectionFooter: { ...TextStyles.footnote, marginHorizontal: 16, marginTop: 6 },
  brandIcon: { width: 30, height: 30, borderRadius: 7, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  privacyCard: { borderRadius: 12, padding: 16, gap: 8, marginTop: -12 },
  privacyNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 10, padding: 10, marginTop: 4 },
  version: { marginTop: -8 },
  sheetGroup: { marginHorizontal: 0 },
  sheetNote: { marginHorizontal: 16, marginTop: 6 },
});
