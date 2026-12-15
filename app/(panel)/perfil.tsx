import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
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
import { AppHeader, Card, IconTile, InsetGroup, InsetRow, Badge, OptionSheet, StateBanner } from '../../components/ui';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { getVistoriasNaoSincronizadas } from '../../utils/database';
import { TabularNums, TextStyles } from '../../constants/Typography';
import {
  linkCustomerGoogleIdentity,
  requestCustomerPasswordRecovery,
  translateCustomerIdentityError,
} from '../../services/CustomerAuthService';
import { GoogleMark } from '../../components/brand';

const ROLE_LABELS: Record<string, string> = {
  agent: 'Agente de Campo',
  supervisor: 'Supervisor',
  admin: 'Administrador',
  master_admin: 'Master Admin',
  owner: 'Proprietário TCS',
  developer: 'Desenvolvimento TCS',
  support: 'Suporte TCS',
  auditor: 'Auditoria TCS',
};

const THEME_OPTIONS: {
  value: ThemeMode;
  label: string;
  icon: React.ComponentProps<typeof Feather>['name'];
}[] = [
  { value: 'system', label: 'Sistema', icon: 'smartphone' },
  { value: 'light', label: 'Claro', icon: 'sun' },
  { value: 'dark', label: 'Escuro', icon: 'moon' },
  { value: 'orca', label: 'Orca', icon: 'activity' },
  { value: 'dracula', label: 'Dracula', icon: 'zap' },
  { value: 'nord', label: 'Nord', icon: 'wind' },
  { value: 'gruvbox', label: 'Gruvbox', icon: 'coffee' },
];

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

  const [saving, setSaving] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState(authProfile?.name || '');
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [lgpdExpanded, setLgpdExpanded] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [googleLinking, setGoogleLinking] = useState(false);
  const [googleLinkedLocally, setGoogleLinkedLocally] = useState(false);
  const [notificationUpdating, setNotificationUpdating] = useState(false);
  const [themeSheetVisible, setThemeSheetVisible] = useState(false);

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

  useEffect(() => {
    setNewName(authProfile?.name || '');
  }, [authProfile?.name]);

  const saveName = async () => {
    if (!newName.trim() || !authProfile) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('update_my_display_name', {
        p_name: newName.trim(),
      });
      if (error) throw error;
      await refreshProfile();
      setEditingName(false);
    } catch {
      Alert.alert('Não foi possível salvar', 'Confira sua conexão e tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const savePhone = async () => {
    if (!authProfile) return;
    const normalized = normalizarTelefone(phoneInput);
    if (!normalized) {
      Alert.alert('Número inválido', 'Informe um número brasileiro com DDD.');
      return;
    }
    setSavingPhone(true);
    try {
      const { error } = await supabase.rpc('update_my_phone', {
        p_phone: normalized,
      });
      if (error) throw error;
      await refreshProfile();
      setEditingPhone(false);
      setPhoneInput('');
    } catch {
      Alert.alert('Não foi possível salvar', 'Confira sua conexão e tente novamente.');
    } finally {
      setSavingPhone(false);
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

  const handleLogout = () => {
    Alert.alert('Sair da conta?', 'Você precisará entrar novamente para acessar o aplicativo.', [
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

  if (authLoading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const initial = authProfile?.name?.[0]?.toUpperCase() || '?';
  const roleLabel = ROLE_LABELS[authProfile?.role ?? ''] || authProfile?.role || 'Usuário';
  const roleBadgeVariant = authProfile?.role === 'admin'
    ? 'error'
    : authProfile?.role === 'agent'
      ? 'success'
      : 'warning';
  const hasPhone = Boolean(authProfile?.phone);
  const phoneDisplay = hasPhone ? formatarTelefone(authProfile!.phone!) : null;
  const googleLinked = googleLinkedLocally
    || (session?.user.identities?.some(identity => identity.provider === 'google') ?? false);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Perfil"
          onBack={() => router.back()}
          actionIcon="help-circle"
          actionLabel="Abrir suporte"
          onAction={() => router.push('/(panel)/suporte')}
        />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
      >
        {access.requiresOrganizationLink ? (
          <StateBanner
            variant="warning"
            title="Organização não vinculada"
            description="Solicite ao responsável a vinculação da sua conta pelo painel web para liberar os avisos e recursos municipais."
          />
        ) : null}
        <Card style={styles.profileCard}>
          <View style={[styles.avatar, { backgroundColor: theme.primary }]}>
            <Text style={[styles.avatarText, { color: theme.onPrimary }]}>{initial}</Text>
          </View>

          <View style={styles.profileContent}>
            {editingName ? (
              <View style={styles.editRow}>
                <TextInput
                  style={[
                    styles.nameInput,
                    { color: theme.text, borderColor: theme.primary, backgroundColor: theme.background },
                  ]}
                  value={newName}
                  onChangeText={setNewName}
                  placeholder="Seu nome"
                  placeholderTextColor={theme.textSecondary}
                  autoFocus
                />
                <TouchableOpacity
                  accessibilityLabel="Salvar nome"
                  style={[styles.smallButton, { backgroundColor: theme.primary }]}
                  onPress={saveName}
                  disabled={saving}
                >
                  {saving
                    ? <ActivityIndicator size="small" color={theme.onPrimary} />
                    : <Feather name="check" size={18} color={theme.onPrimary} />}
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityLabel="Cancelar edição"
                  style={[styles.smallButton, { borderColor: theme.border, borderWidth: 1 }]}
                  onPress={() => {
                    setEditingName(false);
                    setNewName(authProfile?.name || '');
                  }}
                >
                  <Feather name="x" size={18} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Editar nome"
                style={styles.nameRow}
                onPress={() => setEditingName(true)}
              >
                <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                  {authProfile?.name || 'Nome não definido'}
                </Text>
                <Feather name="edit-2" size={14} color={theme.textSecondary} />
              </TouchableOpacity>
            )}

            <Text style={[styles.email, { color: theme.textSecondary }]} numberOfLines={1}>
              {authProfile?.email || 'E-mail não informado'}
            </Text>

            <View style={styles.profileMeta}>
              <Badge variant={roleBadgeVariant} label={roleLabel} />
              {authProfile?.municipio ? (
                <Text style={[styles.municipality, { color: theme.textSecondary }]} numberOfLines={1}>
                  {authProfile.municipio}
                </Text>
              ) : null}
            </View>
          </View>

          <View
            accessibilityLabel={authProfile?.isApproved ? 'Conta ativa' : 'Conta pendente'}
            style={[
              styles.statusDot,
              { backgroundColor: authProfile?.isApproved ? theme.success : theme.warning },
            ]}
          />
        </Card>

        {numeros ? (
          <View style={styles.numeros} accessibilityRole="summary">
            <View style={[styles.numero, { backgroundColor: theme.surface }]}>
              <Text style={[styles.numeroValor, { color: theme.text }]}>{numeros.vistorias ?? '—'}</Text>
              <Text style={[styles.numeroRotulo, { color: theme.textSecondary }]}>Vistorias</Text>
            </View>
            {numeros.nota !== null ? (
              <View style={[styles.numero, { backgroundColor: theme.surface }]}>
                <Text style={[styles.numeroValor, { color: theme.text }]}>{numeros.nota.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</Text>
                <Text style={[styles.numeroRotulo, { color: theme.textSecondary }]}>Nota do QE</Text>
              </View>
            ) : null}
            <View style={[styles.numero, { backgroundColor: theme.surface }]}>
              <Text style={[styles.numeroValor, { color: numeros.naoEnviadas ? theme.warningText : theme.text }]}>{numeros.naoEnviadas}</Text>
              <Text style={[styles.numeroRotulo, { color: theme.textSecondary }]}>Não enviadas</Text>
            </View>
          </View>
        ) : null}

        <InsetGroup header="Conta" separatorInset={58} style={styles.group}>
          {editingPhone ? (
            <View style={styles.phoneEditor}>
              <Text style={[styles.editorLabel, { color: theme.text }]}>WhatsApp</Text>
              <View style={styles.editRow}>
                <TextInput
                  style={[
                    styles.nameInput,
                    { color: theme.text, borderColor: theme.primary, backgroundColor: theme.background },
                  ]}
                  value={phoneInput}
                  onChangeText={setPhoneInput}
                  placeholder="(11) 98765-4321"
                  placeholderTextColor={theme.textSecondary}
                  keyboardType="phone-pad"
                  maxLength={16}
                  autoFocus
                />
                <TouchableOpacity
                  accessibilityLabel="Salvar WhatsApp"
                  style={[styles.smallButton, { backgroundColor: theme.primary }]}
                  onPress={savePhone}
                  disabled={savingPhone}
                >
                  {savingPhone
                    ? <ActivityIndicator size="small" color={theme.onPrimary} />
                    : <Feather name="check" size={18} color={theme.onPrimary} />}
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityLabel="Cancelar edição"
                  style={[styles.smallButton, { borderColor: theme.border, borderWidth: 1 }]}
                  onPress={() => {
                    setEditingPhone(false);
                    setPhoneInput('');
                  }}
                >
                  <Feather name="x" size={18} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <SettingsRow
              icon="message-circle"
              title="WhatsApp"
              description={phoneDisplay || 'Adicionar número'}
              onPress={() => {
                setPhoneInput(phoneDisplay || '');
                setEditingPhone(true);
              }}
              theme={theme}
            />
          )}
          {authProfile?.role === 'owner' ? (
            <SettingsRow
              icon="sliders"
              title="Modo do proprietário"
              description="Escolher entre acompanhar e administrar pelo aplicativo"
              onPress={() => router.push('/(panel)/internal/modo')}
              theme={theme}
            />
          ) : null}
        </InsetGroup>

        <InsetGroup header="Aparência" separatorInset={58} style={styles.group}>
          <SettingsRow
            icon="sun"
            title="Aparência"
            description={`Tema atual: ${THEME_OPTIONS.find(o => o.value === themeMode)?.label ?? 'Sistema'}`}
            onPress={() => setThemeSheetVisible(true)}
            trailingIcon="chevron-down"
            theme={theme}
          />
        </InsetGroup>

        <InsetGroup header="Notificações" separatorInset={58} style={styles.group}>
          <SettingsRow
            icon="bell"
            title="Notificações do aplicativo"
            description={
              !pushSupported
                ? 'Disponíveis na versão instalada do aplicativo'
                : hasPermission
                  ? 'Ativadas neste aparelho'
                  : 'Toque para ativar os avisos'
            }
            onPress={ativarNotificacoes}
            loading={notificationUpdating}
            disabled={!pushSupported || hasPermission || notificationUpdating}
            success={hasPermission && pushSupported}
            theme={theme}
          />
        </InsetGroup>

        <InsetGroup header="Segurança e dados" separatorInset={58} style={styles.group}>
          <SettingsRow
            icon="lock"
            title="Senha"
            description={resetSent ? 'Link enviado por e-mail' : 'Enviar link de redefinição'}
            onPress={resetPassword}
            loading={resetLoading}
            disabled={resetLoading || resetSent}
            theme={theme}
          />
          <SettingsRow
            icon={googleLinked ? 'check-circle' : 'link-2'}
            iconElement={googleLinked ? undefined : <GoogleMark size={20} />}
            title="Conta Google"
            description={
              googleLinked
                ? 'Vinculada'
                : !isOnlineReal
                  ? 'Sem conexão'
                  : 'Vincular a este acesso'
            }
            onPress={linkGoogle}
            loading={googleLinking}
            disabled={googleLinked || googleLinking || !isOnlineReal}
            success={googleLinked}
            theme={theme}
          />
          <SettingsRow
            icon="shield"
            title="Privacidade e LGPD"
            description="Como seus dados são protegidos"
            onPress={() => setLgpdExpanded(value => !value)}
            trailingIcon={lgpdExpanded ? 'chevron-up' : 'chevron-down'}
            theme={theme}
          />
        </InsetGroup>

        <InsetGroup header="Suporte" separatorInset={58} style={styles.group}>
          <SettingsRow
            icon="help-circle"
            title="Ajuda e suporte"
            description="Fale com a equipe TCS"
            onPress={() => router.push('/(panel)/suporte')}
            theme={theme}
          />
        </InsetGroup>


        {resetSent ? (
          <StateBanner
            variant="success"
            title="Link enviado"
            description="Abra o e-mail para criar uma nova senha."
          />
        ) : null}


        {lgpdExpanded ? (
          <Card style={styles.privacyCard}>
            <Text style={[styles.privacyTitle, { color: theme.text }]}>Seus dados no TCS</Text>
            <Text style={[styles.privacyText, { color: theme.textSecondary }]}>
              Usamos dados de identificação, contato, localização e evidências somente para autenticação,
              vistorias e comunicação operacional da Defesa Civil.
            </Text>
            <View style={[styles.privacyNotice, { backgroundColor: theme.successLight }]}>
              <Feather name="check-circle" size={16} color={theme.success} />
              <Text style={[styles.privacyNoticeText, { color: theme.success }]}>
                Nenhum dado pessoal é vendido. Você pode solicitar correção ou exclusão pelo suporte.
              </Text>
            </View>
          </Card>
        ) : null}

        <InsetGroup style={styles.group}>
          <InsetRow title="Sair da conta" tone="danger" onPress={handleLogout} />
        </InsetGroup>
      </ScrollView>

      <OptionSheet
        visible={themeSheetVisible}
        title="Aparência"
        description="Escolha o tema do aplicativo neste aparelho."
        options={THEME_OPTIONS.map(option => ({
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

function SettingsRow({
  icon,
  title,
  description,
  onPress,
  theme,
  disabled = false,
  loading = false,
  success = false,
  trailingIcon = 'chevron-right',
  iconElement,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  title: string;
  description: string;
  onPress: () => void;
  theme: any;
  disabled?: boolean;
  loading?: boolean;
  success?: boolean;
  trailingIcon?: React.ComponentProps<typeof Feather>['name'];
  iconElement?: React.ReactNode;
}) {
  const color = success ? 'green' : 'blue';
  return (
    <InsetRow
      title={title}
      subtitle={description}
      leading={iconElement
        ? <View style={[styles.rowIcon, styles.brandIcon]}>{loading ? <ActivityIndicator size="small" color={theme.primary} /> : iconElement}</View>
        : <IconTile icon={icon} color={color} />}
      trailing={loading && !iconElement
        ? <ActivityIndicator size="small" color={theme.primary} />
        : !success && !loading ? <Feather name={trailingIcon} size={20} color={theme.textTertiary} /> : undefined}
      chevron={false}
      disabled={disabled}
      // Vinculado/ativado não é ação: vira linha informativa, sem o esmaecido de desabilitado.
      onPress={success ? undefined : onPress}
    />
  );
}

const styles = StyleSheet.create({
  numeros: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  numero: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  numeroValor: { ...TextStyles.title2, ...TabularNums },
  numeroRotulo: { ...TextStyles.footnote, marginTop: 2 },
  profileCard: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  group: { marginHorizontal: 0, marginBottom: 20 },
  rowIcon: { width: 30, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  brandIcon: { backgroundColor: '#FFFFFF', borderColor: '#E5E7EB', borderWidth: 1 },
  privacyCard: { marginTop: -8, marginBottom: 20 },
  container: { flex: 1 },
  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 100 },

  avatar: {
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatarText: { fontSize: 24, fontWeight: '800' },
  profileContent: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  name: { flexShrink: 1, fontSize: 19, lineHeight: 24, fontWeight: '700' },
  email: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  profileMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  municipality: { flexShrink: 1, fontSize: 11, fontWeight: '600' },
  statusDot: { width: 9, height: 9, borderRadius: 5, marginLeft: 10, alignSelf: 'flex-start' },


  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameInput: {
    flex: 1,
    minWidth: 0,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  smallButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneEditor: { padding: 15 },
  editorLabel: { fontSize: 13, fontWeight: '700', marginBottom: 9 },

  privacyTitle: { fontSize: 15, fontWeight: '700', marginBottom: 6 },
  privacyText: { fontSize: 12, lineHeight: 19 },
  privacyNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    padding: 11,
    marginTop: 13,
  },
  privacyNoticeText: { flex: 1, fontSize: 11, lineHeight: 17, fontWeight: '600' },

});
