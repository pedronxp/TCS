import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { AppHeader, Badge, EmptyState, FormField, FormSheet, IconTile, InsetGroup, InsetRow, LoadingState, Segmented, StateBanner } from '../../../components/ui';
import { TextStyles } from '../../../constants/Typography';
import { HitSlop } from '../../../constants/Spacing';
import { tcTile, type TcTileColor } from '../../../constants/tokens';
import { CapeloTile } from '../../../components/auth/CapeloTile';
import { useSubscription } from '../../../context/SubscriptionContext';
import { isBillingActive } from '../../../utils/subscription';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { supabase } from '../../../utils/supabase';
import { searchTokenMunicipalities } from '../../../utils/municipalitySearch';
import { generateUUID } from '../../../utils/uuid';
import { checkInviteMunicipality, listOwnerAdminSection, listOwnerCustomers, OWNER_ADMIN_CAPABILITIES, ownerActionError, ownerItems, ownerMutation, ownerRpc, type OwnerRecord } from '../../../services/OwnerAdministrationService';
import { confirmSensitiveAction } from '../../../services/SensitiveActionService';
import { OWNER_CONSOLE_SECTIONS } from '../../../services/OwnerConsoleService';

type PendingAction = { title: string; rpc: string; args: OwnerRecord; operationId: string };
const labels: Record<string, string> = { active: 'Ativo', suspended: 'Suspenso', archived: 'Arquivado', canceled: 'Cancelado', trial: 'Em teste', onboarding: 'Em cadastro', owner: 'Proprietário', developer: 'Desenvolvimento', support: 'Suporte', auditor: 'Auditoria' };
const display = (value: unknown) => typeof value === 'string' ? labels[value] || value : typeof value === 'number' ? String(value) : '—';

export default function OwnerAdministrationScreen() {
  return <OwnerAdministration />;
}

export function OwnerAdministration({ initialSection = 'home' }: { initialSection?: 'home' | 'tokens' | 'staff' }) {
  const { profile } = useAuth();
  const { theme } = useTheme();
  const bottom = useBottomTabPadding();
  const [section, setSection] = useState<string>(initialSection);
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<OwnerRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [detail, setDetail] = useState<OwnerRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<PendingAction | null>(null);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const mutationLock = useRef(false);
  const request = useRef(0);
  const [password, setPassword] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [staffDraft, setStaffDraft] = useState<OwnerRecord | null>(null);
  const [staffSheet, setStaffSheet] = useState(false);
  const [inviteSheet, setInviteSheet] = useState(false);
  const { context: subscriptionContext } = useSubscription();
  const billingActive = isBillingActive(subscriptionContext);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticeCity, setNoticeCity] = useState('');
  const [staffRole, setStaffRole] = useState('support');
  const [permissionCode, setPermissionCode] = useState('mobile.inspection.manage');
  const [permissionEffect, setPermissionEffect] = useState('grant');
  const [checkingInvite, setCheckingInvite] = useState(false);
  const inviteCheckLock = useRef(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteKind, setInviteKind] = useState<'municipal' | 'individual'>('municipal');
  const [accessDays, setAccessDays] = useState('30');
  const [individualKeys, setIndividualKeys] = useState<OwnerRecord[]>([]);
  const [tokenRole, setTokenRole] = useState('agent');
  const [tokenCity, setTokenCity] = useState<{ nome: string; uf: string } | null>(null);
  const [showCities, setShowCities] = useState(false);
  const [citySearch, setCitySearch] = useState('');
  const openCities = () => {
    Keyboard.dismiss();
    setCitySearch('');
    setShowCities(true);
  };
  const [tokenHours, setTokenHours] = useState('24');
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const tokenMinutes = Number(tokenHours.replace(',', '.')) * 60;

  const load = useCallback(async () => {
    const token = ++request.current;
    if (profile?.role !== 'owner' || ['home', 'security'].includes(section)) return;
    setLoading(true); setError(null);
    try {
      if (section === 'customers') {
        const data = await listOwnerCustomers(search, offset);
        if (token === request.current) { setRows(ownerItems(data)); setTotal(data?.total ?? 0); }
      } else if (section === 'customer' && customerId) {
        const data = await ownerRpc('get_internal_customer_detail', { p_customer_id: customerId });
        if (token === request.current) setDetail(data);
      } else {
        const data = await listOwnerAdminSection(section);
        if (section === 'tokens') { const keys = await ownerRpc('list_individual_access_keys'); if (token === request.current) setIndividualKeys(ownerItems(keys)); }
        if (token === request.current) setRows(data);
      }
    } catch (cause) { if (token === request.current) setError(ownerActionError(cause)); }
    finally { if (token === request.current) setLoading(false); }
  }, [customerId, offset, profile?.role, search, section]);
  useEffect(() => { void load(); return () => { request.current++; }; }, [load]);

  const begin = (title: string, rpc: string, args: OwnerRecord) => {
    Keyboard.dismiss();
    setReason(''); setActionError(null); setPassword(''); setPasswordMessage(null);
    setAction({ title, rpc, args, operationId: generateUUID() });
  };
  // A folha do membro fecha antes de abrir a confirmação: duas janelas sobrepostas não abrem no iPhone.
  const beginFromSheet = (title: string, rpc: string, args: OwnerRecord) => {
    setStaffSheet(false);
    setTimeout(() => begin(title, rpc, args), 350);
  };
  const tokenOperation = useRef<{ signature: string; id: string } | null>(null);
  const mutateTokenDirectly = async (title: string, rpc: string, args: OwnerRecord) => {
    if (mutationLock.current) return;
    mutationLock.current = true; setSaving(true); setInviteError(null); Keyboard.dismiss();
    const signature = JSON.stringify({ rpc, args });
    if (tokenOperation.current?.signature !== signature) tokenOperation.current = { signature, id: generateUUID() };
    try {
      const result = await ownerMutation(rpc, args, `Solicitado pelo proprietário no aplicativo: ${title}.`, tokenOperation.current.id);
      if (rpc === 'create_console_invite_token' || rpc === 'create_individual_access_key') {
        if (!result?.token) throw new Error('A operação já pode ter sido concluída. Confira a lista; se perdeu o código, revogue e crie outro.');
        setCreatedToken(result.token);
      } else setCreatedToken(null);
      tokenOperation.current = null;
      await load();
    } catch (cause) {
      const message = ownerActionError(cause);
      setInviteError(message);
      Alert.alert('Não foi possível concluir', message);
    } finally { mutationLock.current = false; setSaving(false); }
  };
  const prepareInvite = async () => {
    if (!tokenCity || inviteCheckLock.current) return;
    inviteCheckLock.current = true;
    Keyboard.dismiss(); setCheckingInvite(true); setInviteError(null);
    try {
      if (inviteKind === 'individual') {
        await mutateTokenDirectly('Criar chave individual', 'create_individual_access_key', { p_municipio: tokenCity.nome.trim(), p_uf: tokenCity.uf, p_access_days: Number(accessDays), p_expires_in_minutes: Math.round(tokenMinutes) });
        return;
      }
      await checkInviteMunicipality(tokenCity.nome, tokenCity.uf);
      await mutateTokenDirectly('Criar convite de conta', 'create_console_invite_token', { p_role: tokenRole, p_municipio: tokenCity.nome.trim(), p_uf: tokenCity.uf, p_expires_in_minutes: Math.round(tokenMinutes) });
    } catch (cause) { setInviteError(ownerActionError(cause)); }
    finally { inviteCheckLock.current = false; setCheckingInvite(false); }
  };
  const execute = async () => {
    if (!action || mutationLock.current || reason.trim().length < 8 || !password) return;
    Keyboard.dismiss();
    mutationLock.current = true; setSaving(true); setActionError(null);
    try {
      await confirmSensitiveAction(password);
      const result = await ownerMutation(action.rpc, action.args, reason, action.operationId);
      if (action.rpc === 'create_notification_campaign') {
        setNoticeTitle('');
        setNoticeBody('');
        setNoticeCity('');
      }
      if (['create_console_invite_token', 'create_individual_access_key'].includes(action.rpc)) {
        if (typeof result?.token !== 'string' || !result.token) throw new Error(result?.already_created ? 'Esta chave já foi criada. Confira a lista; se perdeu o código, revogue a chave e crie outra.' : 'O servidor não retornou o código do convite.');
        setCreatedToken(result.token);
      }
      setAction(null); setStaffDraft(null); await load();
      Alert.alert('Atualizado', 'A ação foi registrada no histórico administrativo.');
    } catch (cause) { setActionError(ownerActionError(cause)); }
    finally { setPassword(''); mutationLock.current = false; setSaving(false); }
  };
  const confirmPassword = async () => {
    if (confirming || !password) return;
    setConfirming(true); setPasswordMessage(null);
    try {
      await confirmSensitiveAction(password);
      setActionError(null); setPasswordMessage('Senha confirmada. Nos próximos 5 minutos você pode executar as ações administrativas.');
    } catch (cause) { setPasswordMessage(ownerActionError(cause)); }
    finally { setPassword(''); setConfirming(false); }
  };
  const textStyle = [TextStyles.body, { color: theme.text }];
  const muted = [TextStyles.subhead, { color: theme.textSecondary }];
  const campo = [TextStyles.body, styles.campo, { color: theme.text }];
  const busca = [styles.busca, { backgroundColor: theme.sunken }];
  const acao = (title: string, onPress: () => void, tone: 'action' | 'danger' = 'action') =>
    <InsetRow key={title} title={title} tone={tone} chevron={false} onPress={onPress} />;
  const linha = (label: string, value: unknown) => <InsetRow key={label} title={label} value={display(value)} chevron={false} />;
  const choice = <T extends string>(label: string, options: [T, string][], value: T, onChange: (next: T) => void) =>
    <Segmented accessibilityLabel={label} options={options.map(([key, text]) => ({ value: key, label: text }))} value={value} onChange={onChange} />;
  const iniciais = (nome?: string | null) => {
    const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return '?';
    return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
  };
  const avatar = (nome?: string | null) => (
    <View style={[styles.avatar, { backgroundColor: tcTile.indigo }]}><Text style={styles.avatarTexto}>{iniciais(nome)}</Text></View>
  );
  const dataHora = (iso?: string | null) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  };
  const abrirSecao = (key: string) => {
    if (key === 'quality') router.push('/(panel)/qe');
    else if (key === 'inspections') router.push('/(panel)/inspecoes');
    else if (key === 'tokens') router.push('/(panel)/internal/tokens');
    else if (key === 'staff') router.push('/(panel)/internal/equipe');
    else { setRows([]); setOffset(0); setSection(key); }
  };
  const cap = (key: string) => OWNER_ADMIN_CAPABILITIES.find(item => item.key === key);
  const TILE: Record<string, { icon: React.ComponentProps<typeof Feather>['name']; color: TcTileColor }> = {
    customers: { icon: 'users', color: 'blue' },
    inspections: { icon: 'file-text', color: 'teal' },
    archived: { icon: 'archive', color: 'gray' },
    quality: { icon: 'check-square', color: 'green' },
    staff: { icon: 'user', color: 'orange' },
    tokens: { icon: 'key', color: 'indigo' },
    security: { icon: 'lock', color: 'graphite' },
    campaigns: { icon: 'message-square', color: 'red' },
    versions: { icon: 'download', color: 'blue' },
    plans: { icon: 'layers', color: 'purple' },
    forms: { icon: 'file', color: 'orange' },
    support: { icon: 'help-circle', color: 'teal' },
    audit: { icon: 'shield', color: 'graphite' },
  };
  const GRUPOS: { header: string; keys: string[]; footer?: string }[] = [
    { header: 'Clientes e vistorias', keys: ['customers', 'inspections', 'archived', 'quality'], footer: 'Organizações, profissionais, assinaturas, laudos, evidências e ciências.' },
    { header: 'Equipe e acesso', keys: ['staff', 'tokens', 'security'], footer: 'Ações protegidas pedem a sua senha.' },
    { header: 'Produto', keys: ['campaigns', 'versions', 'plans', 'forms'] },
    { header: 'Atendimento e controle', keys: ['support', 'audit'], footer: 'Auditoria lista ações, responsáveis, motivos e resultados.' },
  ];
  // Cobrança desligada: a seção de faturas do console não aparece na lista.
  const ferramentasConsole = OWNER_CONSOLE_SECTIONS.filter(item => item.key !== 'home' && (billingActive || item.key !== 'billing'));
  const STAFF_PAPEIS: { role: string; titulo: string; nota?: string }[] = [
    { role: 'owner', titulo: 'Proprietário', nota: 'Acesso total.' },
    { role: 'developer', titulo: 'Desenvolvimento' },
    { role: 'support', titulo: 'Suporte' },
    { role: 'auditor', titulo: 'Auditoria', nota: 'Somente leitura.' },
  ];
  const situacaoToken = (status: string) => ({ active: 'Disponível', used: 'Usado', expired: 'Vencido', revoked: 'Revogado' } as Record<string, string>)[status] || status;
  const seloToken = (status: string): 'neutral' | 'warning' | 'error' => status === 'expired' ? 'warning' : status === 'revoked' ? 'error' : 'neutral';
  const situacaoChave = (key: OwnerRecord) => key.revoked_at ? 'revoked' : key.used_at ? 'used' : new Date(key.expires_at).getTime() <= Date.now() ? 'expired' : 'active';
  const tokensDisponiveis = rows.filter(t => t.status === 'active').length + individualKeys.filter(k => situacaoChave(k) === 'active').length;
  const tokensTotal = rows.length + individualKeys.length;
  const validadeInvalida = !Number.isFinite(tokenMinutes) || tokenMinutes < 15 || tokenMinutes > 10080;
  const diasInvalidos = inviteKind === 'individual' && (!Number.isInteger(Number(accessDays)) || Number(accessDays) < 1 || Number(accessDays) > 365);
  const staffSuspensos = rows.filter(m => m.status === 'suspended').length;

  const titulo = section === 'home' ? 'Administração'
    : section === 'console' ? 'Console completo'
    : section === 'staff' ? 'Equipe interna'
    : section === 'customer' ? (detail?.customer?.display_name || 'Cliente')
    : cap(section)?.title || 'Cliente e operação';
  const voltar = () => {
    if (section === initialSection) router.back();
    else if (section === 'customer') { setSection('customers'); setDetail(null); }
    else { setSection('home'); setDetail(null); setRows([]); }
  };
  const voltarRotulo = section === initialSection ? (initialSection === 'home' ? 'Início' : 'Voltar') : section === 'customer' ? 'Clientes' : 'Administração';

  if (profile?.role !== 'owner') return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}><View style={styles.padded}><StateBanner variant="warning" title="Acesso restrito" description="Esta área é exclusiva do proprietário TCS." /></View></SafeAreaView>;
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
    <AppHeader
      title={titulo}
      large={section === 'home'}
      subtitle={section === 'home' ? 'Escopo global · proprietário' : undefined}
      onBack={voltar}
      backLabel={voltarRotulo}
      {...(section === 'tokens' ? { actionIcon: 'plus' as const, actionLabel: 'Novo convite', onAction: () => { setInviteError(null); setInviteSheet(true); } } : {})}
    />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 20 }]} keyboardShouldPersistTaps="handled">
      {section === 'home' ? <>
        {GRUPOS.map(grupo => (
          <InsetGroup key={grupo.header} header={grupo.header} footer={grupo.footer} separatorInset={58}>
            {grupo.keys.map(key => cap(key)).filter(Boolean).map(item => (
              <InsetRow key={item!.key} title={item!.title} leading={<IconTile icon={TILE[item!.key].icon} color={TILE[item!.key].color} size={30} />} onPress={() => abrirSecao(item!.key)} />
            ))}
          </InsetGroup>
        ))}
        <InsetGroup header="Console web" footer="Recursos avançados dentro do app, com o login protegido do painel." separatorInset={58}>
          <InsetRow title="Console completo" leading={<IconTile icon="terminal" color="graphite" size={30} />} onPress={() => router.push({ pathname: '/(panel)/internal/console', params: { section: 'home' } })} />
          <InsetRow title="Todas as ferramentas do console" value={String(ferramentasConsole.length)} leading={<IconTile icon="grid" color="gray" size={30} />} onPress={() => setSection('console')} />
        </InsetGroup>
      </> : null}

      {section === 'console' ? <InsetGroup footer="Abrem no console completo, dentro do app, com sessão isolada.">
        {ferramentasConsole.map(item => <InsetRow key={`console-${item.key}`} title={item.title} trailing={<Badge label="Web" variant="neutral" size="sm" />} onPress={() => router.push({ pathname: '/(panel)/internal/console', params: { section: item.key } })} />)}
      </InsetGroup> : null}

      {section === 'customers' ? <View style={styles.padded}>
        <View style={busca}>
          <Feather name="search" size={17} color={theme.textSecondary} />
          <TextInput style={[TextStyles.body, styles.flex, styles.buscaCampo, { color: theme.text }]} placeholder="Buscar cliente ou município" placeholderTextColor={theme.textSecondary} value={search} onChangeText={value => { setOffset(0); setSearch(value); }} accessibilityLabel="Buscar clientes" />
        </View>
        <Text style={[muted, styles.contagem]}>{total} {total === 1 ? 'cliente' : 'clientes'} · todos os estados de conta</Text>
      </View> : null}

      {loading ? <LoadingState mode="inline" message="Carregando..." /> : null}
      {error ? <View style={styles.padded}><StateBanner variant="warning" title="Não foi possível atualizar" description={error} actionLabel="Tentar novamente" onAction={() => void load()} /></View> : null}
      {!loading && !error && !['home', 'customer', 'security', 'console', 'tokens'].includes(section) && rows.length === 0 ? <EmptyState icon="inbox" title={section === 'customers' ? 'Nenhum cliente' : 'Nenhum registro encontrado'} description={section === 'customers' ? 'Nenhum registro encontrado para a busca.' : undefined} /> : null}

      {!loading && !error && section === 'customers' && rows.length ? <InsetGroup footer={`Página ${Math.floor(offset / 25) + 1} de ${Math.max(1, Math.ceil(total / 25))} · 25 por página`}>
        {rows.map(item => <InsetRow
          key={item.customer_id}
          title={item.display_name}
          subtitle={[item.kind === 'organization' ? 'Organização' : 'Profissional', [item.municipality_name, item.state_code].filter(Boolean).join(' '), item.plan_name].filter(Boolean).join(' · ')}
          trailing={<Badge label={display(item.status)} variant={item.status === 'active' ? 'success' : item.status === 'suspended' ? 'error' : item.status === 'trial' ? 'warning' : 'neutral'} size="sm" />}
          onPress={() => { setDetail(null); setCustomerId(item.customer_id); setSection('customer'); }}
        />)}
        {offset > 0 ? acao('Página anterior', () => setOffset(Math.max(0, offset - 25))) : null}
        {offset + 25 < total ? acao('Próxima página', () => setOffset(offset + 25)) : null}
      </InsetGroup> : null}

      {!loading && !error && section === 'customer' && detail ? <>
        <InsetGroup>
          {linha('Situação', detail.customer?.status)}{linha('Município', detail.customer?.municipality_name)}{linha('Contato', detail.customer?.contact_email)}
          {detail.customer?.kind === 'organization' ? acao(detail.customer?.status === 'suspended' ? 'Reativar organização' : 'Suspender organização', () => begin('Alterar situação da organização', 'mutate_internal_organization', { p_organization_id: detail.customer.subject_id, p_action: 'update', p_payload: { status: detail.customer.status === 'suspended' ? 'active' : 'suspended' } }), detail.customer?.status === 'suspended' ? 'action' : 'danger') : null}
        </InsetGroup>
        <InsetGroup header="Assinatura" footer="Situação comercial do cliente.">
          {detail.subscription ? <>
            {linha('Plano', detail.subscription.plan_name)}{linha('Situação', detail.subscription.status)}
            {acao(detail.subscription.status === 'suspended' ? 'Reativar assinatura' : 'Suspender assinatura', () => begin('Alterar situação da assinatura', 'mutate_internal_subscription', { p_customer_id: customerId, p_subscription_id: detail.subscription.id, p_action: 'update', p_payload: { status: detail.subscription.status === 'suspended' ? 'active' : 'suspended' } }), detail.subscription.status === 'suspended' ? 'action' : 'danger')}
          </> : <InsetRow title="Sem assinatura cadastrada" chevron={false} />}
        </InsetGroup>
        <InsetGroup header={`Equipe e acesso · ${(detail.users || []).length}`} footer="Bloqueio reversível. Fica registrado com o motivo." separatorInset={60}>
          {(detail.users || []).length ? (detail.users || []).map((member: OwnerRecord) => <React.Fragment key={member.user_id}>
            <InsetRow leading={avatar(member.name || member.email)} title={member.name || member.email || 'Profissional'} subtitle={[display(member.role), member.email].filter(Boolean).join(' · ')} trailing={<Badge label={display(member.status)} variant={member.status === 'active' ? 'success' : 'neutral'} size="sm" />} chevron={false} />
            {acao('Bloquear acesso', () => begin('Bloquear acesso do profissional', 'set_account_lock_state', { p_target_uid: member.user_id, p_locked: true }), 'danger')}
            {acao('Desbloquear acesso', () => begin('Desbloquear acesso do profissional', 'set_account_lock_state', { p_target_uid: member.user_id, p_locked: false }))}
            {acao('Aprovar cadastro', () => begin('Aprovar cadastro do profissional', 'set_user_approval', { p_target_uid: member.user_id, p_is_approved: true }))}
          </React.Fragment>) : <InsetRow title="Nenhum profissional vinculado." chevron={false} />}
        </InsetGroup>
        <InsetGroup header={`Vistorias · ${(detail.inspections || []).length}`} footer="Arquivar é uma exclusão reversível: a vistoria pode ser restaurada.">
          {(detail.inspections || []).length ? (detail.inspections || []).map((inspection: OwnerRecord) => <React.Fragment key={inspection.id}>
            <InsetRow title={inspection.protocol || 'Vistoria sem protocolo'} subtitle={[inspection.agent_name, inspection.address].filter(Boolean).join(' · ')} onPress={() => router.push({ pathname: '/(panel)/inspecoes/[id]', params: { id: inspection.id } })} />
            {acao('Excluir por arquivamento', () => begin('Arquivar vistoria (exclusão reversível)', 'set_owner_inspection_archived', { p_inspection_id: inspection.id, p_archived: true }), 'danger')}
          </React.Fragment>) : <InsetRow title="Nenhuma vistoria registrada." chevron={false} />}
        </InsetGroup>
        {(detail.audit || []).length ? <InsetGroup header="Histórico do cliente">
          {(detail.audit || []).map((event: OwnerRecord, index: number) => <InsetRow key={event.id || index} title={event.summary || event.event_type} subtitle={dataHora(event.created_at)} chevron={false} />)}
        </InsetGroup> : null}
      </> : null}

      {section === 'tokens' ? <Text style={[muted, styles.intro]}>Convites para entrar no app com perfil e município.</Text> : null}
      {section === 'tokens' && createdToken ? <InsetGroup header="Código do convite" footer="Envie o código só para a pessoa convidada.">
        <View style={styles.codigo}>
          <Text selectable style={[TextStyles.title3, TextStyles.mono, { color: theme.text }]}>{createdToken}</Text>
          <Text style={muted}>{createdToken.startsWith('IND-') ? 'Envie à pessoa: abra Criar conta → Individual com token e cole esta chave. Quem já tem conta pode usar Minha assinatura → Ativar acesso por chave.' : 'Envie à pessoa para usar no cadastro de equipe municipal.'}</Text>
        </View>
        {acao('Copiar código', () => { void Clipboard.setStringAsync(createdToken).then(() => Alert.alert('Copiado', 'Código copiado para compartilhar.'), () => Alert.alert('Não foi possível copiar', 'Toque e segure o código para copiar.')); })}
        {acao('Fechar código', () => setCreatedToken(null))}
      </InsetGroup> : null}
      {!loading && !error && section === 'tokens' ? <View>
        <View style={styles.secaoTopo}>
          <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>Convites</Text>
          <Text style={muted}>{`${tokensDisponiveis} ${tokensDisponiveis === 1 ? 'disponível' : 'disponíveis'} de ${tokensTotal}`}</Text>
        </View>
        <InsetGroup separatorInset={58} style={styles.colado} footer="Revogar impede o uso do convite e fica registrado no histórico.">
          {tokensTotal === 0 ? <InsetRow title="Nenhum convite criado." chevron={false} /> : null}
          {rows.map(token => <InsetRow
            key={token.management_id}
            leading={<IconTile icon="key" color="indigo" size={30} />}
            title={[({ agent: 'Agente', supervisor: 'Supervisor', admin: 'Administrador' } as Record<string, string>)[token.role] || token.role, token.municipio].filter(Boolean).join(' · ')}
            subtitle={`Validade ${token.expires_at ? dataHora(token.expires_at) : 'sem data informada'}`}
            chevron={false}
            trailing={token.status === 'active'
              ? <Pressable accessibilityRole="button" accessibilityLabel="Revogar convite" hitSlop={HitSlop} onPress={() => void mutateTokenDirectly('Revogar token de acesso', 'revoke_console_invite_token', { p_management_id: token.management_id })} style={styles.textoAcao}><Text style={[TextStyles.body, { color: theme.errorText }]}>Revogar</Text></Pressable>
              : <Badge label={situacaoToken(token.status)} variant={seloToken(token.status)} size="sm" />}
          />)}
          {individualKeys.map(key => {
            const st = situacaoChave(key);
            return <InsetRow
              key={key.id}
              leading={<IconTile icon="key" color="purple" size={30} />}
              title={`Chave individual · ${key.municipality} – ${key.uf}`}
              subtitle={`Validade ${dataHora(key.expires_at)} · ${key.access_days} dias de acesso`}
              chevron={false}
              trailing={st === 'active'
                ? <Pressable accessibilityRole="button" accessibilityLabel="Revogar chave" hitSlop={HitSlop} onPress={() => void mutateTokenDirectly('Revogar chave individual', 'revoke_individual_access_key', { p_id: key.id })} style={styles.textoAcao}><Text style={[TextStyles.body, { color: theme.errorText }]}>Revogar</Text></Pressable>
                : <Badge label={situacaoToken(st)} variant={seloToken(st)} size="sm" />}
            />;
          })}
        </InsetGroup>
        <InsetGroup style={styles.espaco}>
          <InsetRow title="Criar código de treinamento" subtitle="Para várias pessoas, com vagas e prazo da turma" leading={<CapeloTile size={30} />} onPress={() => router.push('/(panel)/master/treinamentos')} />
        </InsetGroup>
      </View> : null}

      {section === 'campaigns' ? <InsetGroup header="Novo aviso" footer={`${noticeCity.trim() ? `Público: ${noticeCity.trim()}` : 'Público: todos os municípios'} · Android e iPhone`}>
        <TextInput style={campo} accessibilityLabel="Título do aviso" placeholder="Título" placeholderTextColor={theme.textSecondary} value={noticeTitle} onChangeText={setNoticeTitle} maxLength={120} />
        <View style={[styles.sep, { backgroundColor: theme.divider }]} />
        <TextInput style={[campo, styles.multiline]} accessibilityLabel="Mensagem do aviso" placeholder="Mensagem" placeholderTextColor={theme.textSecondary} value={noticeBody} onChangeText={setNoticeBody} maxLength={1000} multiline />
        <View style={[styles.sep, { backgroundColor: theme.divider }]} />
        <TextInput style={campo} accessibilityLabel="Município do aviso" placeholder="Município (opcional)" placeholderTextColor={theme.textSecondary} value={noticeCity} onChangeText={setNoticeCity} />
        <InsetRow title="Revisar envio" tone="action" chevron={false} disabled={!noticeTitle.trim() || !noticeBody.trim()} onPress={() => begin('Enviar aviso · ' + (noticeCity.trim() || 'Todos os municípios'), 'create_notification_campaign', {
          p_title: noticeTitle.trim(), p_body: noticeBody.trim(), p_municipio: noticeCity.trim() || null,
          p_category: 'operational', p_priority: 'normal', p_platforms: ['android', 'ios'], p_roles: [], p_payload: {}, p_scheduled_at: null,
        })} />
      </InsetGroup> : null}
      {!loading && !error && section === 'campaigns' ? rows.map(campaign => <InsetGroup key={campaign.id} header={campaign.title}>
        {campaign.body ? <View style={styles.codigo}><Text style={muted}>{campaign.body}</Text></View> : null}
        {linha('Público', campaign.municipio || 'Todos os municípios')}
        {linha('Enviados', Number(campaign.sent_count ?? 0))}
        {linha('Falhas', Number(campaign.failed_count ?? 0))}
        {linha('Situação', ({ queued: 'Na fila', processing: 'Enviando', completed: 'Concluída', failed: 'Falha no envio', scheduled: 'Agendada' } as Record<string, string>)[campaign.status] ?? campaign.status)}
      </InsetGroup>) : null}

      {!loading && !error && section === 'versions' ? rows.map(release => <InsetGroup key={release.version} footer={typeof release.changelog === 'string' && release.changelog.trim() ? release.changelog : undefined}>
        {linha('Versão disponível', release.version)}
        {release.minimumVersion ? linha('Versão mínima', release.minimumVersion) : null}
      </InsetGroup>) : null}

      {!loading && !error && section === 'staff' ? <>
        <View style={[styles.heroi, styles.heroiTopo]}>
          <IconTile icon="user" color="orange" size={56} />
          <Text accessibilityRole="header" style={[TextStyles.title2, { color: theme.text }]}>Equipe TCS</Text>
          <Text style={muted}>{`${rows.length} ${rows.length === 1 ? 'membro' : 'membros'}${staffSuspensos ? ` · ${staffSuspensos} ${staffSuspensos === 1 ? 'suspenso' : 'suspensos'}` : ''}`}</Text>
        </View>
        {STAFF_PAPEIS.map(grupo => {
          const membros = rows.filter(m => m.role === grupo.role);
          if (!membros.length) return null;
          return <InsetGroup key={grupo.role} header={`${grupo.titulo} · ${membros.length}`} footer={grupo.nota} separatorInset={60}>
            {membros.map(member => {
              const proprio = member.user_id === profile.uid;
              return <InsetRow
                key={member.user_id}
                leading={avatar(member.display_name)}
                title={`${member.display_name || 'Membro sem nome'}${proprio ? ' (você)' : ''}`}
                subtitle={proprio ? 'Sua própria conta não pode ser suspensa por esta tela.' : undefined}
                trailing={<Badge label={display(member.status)} variant={member.status === 'active' ? 'success' : 'error'} size="sm" />}
                chevron={!proprio}
                onPress={proprio ? undefined : () => { setStaffDraft(member); setStaffRole(member.role); setStaffSheet(true); }}
              />;
            })}
          </InsetGroup>;
        })}
      </> : null}

      {!loading && !error && section === 'plans' ? rows.map(plan => <InsetGroup key={plan.id} header={plan.name} footer={plan.description || undefined}>
        {linha('Situação', plan.status)}{linha('Público', plan.audience)}
        {(plan.plan_features || []).map((feature: OwnerRecord) => linha(feature.feature_code, feature.enabled ? 'Liberado' : 'Desativado'))}
        {(plan.plan_limits || []).map((limit: OwnerRecord) => linha(limit.resource_code, limit.hard_limit == null ? 'Sem limite' : limit.hard_limit))}
      </InsetGroup>) : null}
      {!loading && !error && section === 'forms' ? <InsetGroup>
        {rows.map((form, index) => <React.Fragment key={form.id || index}>
          <InsetRow title={form.title || form.nome || form.name || 'Formulário'} subtitle={[form.version || form.versao ? `Versão ${form.version || form.versao}` : null, display(form.status || (form.active ? 'Ativo' : 'Inativo'))].filter(Boolean).join(' · ')} chevron={false} />
          {acao(form.active ? 'Desativar formulário' : 'Ativar formulário', () => begin('Alterar disponibilidade do formulário', 'mutate_internal_form', { p_form_id: form.id, p_action: 'set_status', p_payload: { status: form.active ? 'inactive' : 'active' } }), form.active ? 'danger' : 'action')}
        </React.Fragment>)}
      </InsetGroup> : null}
      {!loading && !error && section === 'support' ? <InsetGroup>
        {rows.map((ticket, index) => <InsetRow key={ticket.id || index} title={ticket.subject || ticket.public_code || 'Chamado'} subtitle={[ticket.public_code, display(ticket.status), ticket.priority ? `Prioridade ${display(ticket.priority)}` : null].filter(Boolean).join(' · ')} chevron={false} />)}
      </InsetGroup> : null}
      {!loading && !error && section === 'audit' ? <InsetGroup>
        {rows.map((event, index) => <InsetRow key={event.id || index} title={event.summary || event.action || event.event_type} subtitle={[event.actor_name, event.reason, dataHora(event.occurred_at || event.created_at)].filter(Boolean).join(' · ')} value={event.result ? display(event.result) : undefined} chevron={false} />)}
      </InsetGroup> : null}
      {!loading && !error && section === 'archived' ? <InsetGroup footer="Arquivar é uma exclusão reversível: a vistoria pode ser restaurada.">
        {rows.map(inspection => <React.Fragment key={inspection.id}>
          <InsetRow title={inspection.protocolo || 'Vistoria sem protocolo'} subtitle={[inspection.agenteNome, inspection.endereco, `Arquivada em ${dataHora(inspection.owner_archived_at)}`].filter(Boolean).join(' · ')} trailing={<Badge label="Arquivada" variant="neutral" size="sm" />} onPress={() => router.push({ pathname: '/(panel)/inspecoes/[id]', params: { id: inspection.id } })} />
          {acao('Restaurar vistoria', () => begin('Restaurar vistoria arquivada', 'set_owner_inspection_archived', { p_inspection_id: inspection.id, p_archived: false }))}
        </React.Fragment>)}
      </InsetGroup> : null}
      {section === 'security' ? <InsetGroup header="Confirmar com senha" footer={passwordMessage || 'Digite a senha da sua conta. A confirmação vale por 5 minutos e só nesta sessão.'}>
        <TextInput style={campo} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Senha" placeholderTextColor={theme.textSecondary} accessibilityLabel="Sua senha" />
        <InsetRow title={confirming ? 'Confirmando…' : 'Confirmar senha'} tone="action" chevron={false} disabled={confirming || !password} onPress={() => void confirmPassword()} />
      </InsetGroup> : null}
    </ScrollView>

    {/* Novo convite: tudo na mesma folha (inclusive a busca de município), sem abrir outra janela por cima. */}
    <FormSheet
      visible={inviteSheet}
      title={showCities ? 'Município' : 'Novo convite'}
      onCancel={() => { if (showCities) setShowCities(false); else setInviteSheet(false); }}
      onSubmit={() => { if (showCities) setShowCities(false); else void prepareInvite().then(() => setInviteSheet(false)); }}
      submitLabel={showCities ? 'OK' : 'Criar'}
      submitDisabled={!showCities && (saving || checkingInvite || diasInvalidos || !tokenCity || validadeInvalida)}
      submitting={!showCities && (saving || checkingInvite)}
    >
      {showCities ? <>
        <View style={styles.padded}>
          <View style={busca}>
            <Feather name="search" size={17} color={theme.textSecondary} />
            <TextInput style={[TextStyles.body, styles.flex, styles.buscaCampo, { color: theme.text }]} value={citySearch} onChangeText={setCitySearch} placeholder="Pesquisar: BH, São Paulo ou UF" placeholderTextColor={theme.textSecondary} accessibilityLabel="Buscar município ou UF" autoCorrect={false} autoFocus />
          </View>
        </View>
        <InsetGroup footer="Todos os municípios do Brasil. Busque pelo nome ou UF.">
          {(() => {
            const cidades = searchTokenMunicipalities(citySearch).slice(0, 60);
            if (!cidades.length) return <InsetRow title="Nenhum município encontrado." chevron={false} />;
            return cidades.map(city => {
              const sel = tokenCity?.nome === city.nome && tokenCity?.uf === city.uf;
              return <InsetRow key={`${city.nome}-${city.uf}`} title={`${city.nome} – ${city.uf}`} chevron={false} trailing={sel ? <Feather name="check" size={20} color={theme.primaryText} /> : undefined} onPress={() => { setTokenCity(city); setInviteError(null); Keyboard.dismiss(); setShowCities(false); }} />;
            });
          })()}
        </InsetGroup>
      </> : <>
        <View style={styles.padded}>{choice('Tipo de acesso', [['municipal', 'Equipe municipal'], ['individual', 'Individual por chave']], inviteKind, kind => { setInviteKind(kind); setInviteError(null); })}</View>
        {inviteKind === 'municipal' ? <InsetGroup header="Perfil">
          <View style={styles.dentro}>{choice('Perfil do convite', [['agent', 'Agente'], ['supervisor', 'Supervisor'], ['admin', 'Admin']], tokenRole, setTokenRole)}</View>
        </InsetGroup> : <InsetGroup header="Acesso individual" footer="Libera o plano Individual Profissional para uma conta individual, sem prefeitura. Sem cobrança automática por esta chave. O município abaixo é só a localização do convite.">
          <FormField variant="settings" label="Dias" value={accessDays} onChangeText={setAccessDays} keyboardType="number-pad" maxLength={3} accessibilityLabel="Dias de acesso individual" placeholder="1 a 365" inputStyle={styles.esq} />
        </InsetGroup>}
        <InsetGroup header="Município">
          <InsetRow title="Município" value={tokenCity ? `${tokenCity.nome} – ${tokenCity.uf}` : 'Selecionar'} onPress={openCities} />
        </InsetGroup>
        <InsetGroup header="Validade" footer={validadeInvalida ? 'Informe entre 0,25 e 168 horas.' : `Prazo para usar o código: ${Math.round(tokenMinutes)} minutos a partir da criação. Não altera a duração da assinatura.`}>
          <View style={styles.dentro}>{choice('Validade do convite', [['1', '1 hora'], ['24', '1 dia'], ['72', '3 dias'], ['168', '7 dias']], tokenHours, hours => { Keyboard.dismiss(); setTokenHours(hours); })}</View>
          <FormField variant="settings" label="Horas" value={tokenHours} onChangeText={setTokenHours} keyboardType="decimal-pad" maxLength={8} accessibilityLabel="Validade em horas" placeholder="Ex.: 24" inputStyle={styles.esq} />
        </InsetGroup>
        {inviteError ? <View style={styles.padded}><StateBanner variant="warning" title="Convite ainda não disponível" description={inviteError} actionLabel="Ver clientes e contas" onAction={() => { setInviteSheet(false); setSearch(tokenCity?.nome || ''); setRows([]); setOffset(0); setSection('customers'); }} /></View> : null}
        <Text style={[muted, styles.nota]}>Acesso por convite (chave): uma conta por convite. Equipe municipal exige organização e assinatura habilitadas. O código só aparece uma vez, depois de criar.</Text>
      </>}
    </FormSheet>

    {/* Membro da equipe: papel, situação e permissões. A gravação pede motivo e senha, como antes. */}
    <FormSheet
      visible={staffSheet && !!staffDraft}
      title="Membro da equipe"
      onCancel={() => { setStaffSheet(false); setStaffDraft(null); }}
      onSubmit={() => { setStaffSheet(false); setStaffDraft(null); }}
      submitLabel="OK"
    >
      {staffDraft ? <>
        <View style={styles.heroi}>
          {avatar(staffDraft.display_name)}
          <Text style={[TextStyles.headline, { color: theme.text }]}>{staffDraft.display_name || 'Membro sem nome'}</Text>
        </View>
        <InsetGroup header="Papel interno" footer="Trocar o papel pede motivo e fica no histórico.">
          <View style={styles.dentro}>{choice('Papel interno', [['owner', 'Proprietário'], ['developer', 'Desenv.'], ['support', 'Suporte'], ['auditor', 'Auditoria']], staffRole, setStaffRole)}</View>
          {acao('Salvar papel', () => beginFromSheet('Alterar papel interno', 'manage_internal_staff', { p_user_id: staffDraft.user_id, p_role: staffRole, p_status: staffDraft.status }))}
        </InsetGroup>
        <InsetGroup header="Situação">
          <InsetRow title="Acesso" value={display(staffDraft.status)} chevron={false} />
          {acao(staffDraft.status === 'active' ? 'Suspender membro' : 'Reativar membro', () => beginFromSheet('Alterar acesso da equipe interna', 'manage_internal_staff', { p_user_id: staffDraft.user_id, p_role: staffDraft.role, p_status: staffDraft.status === 'active' ? 'suspended' : 'active' }), staffDraft.status === 'active' ? 'danger' : 'action')}
        </InsetGroup>
        <InsetGroup header="Nova permissão">
          <FormField variant="settings" label="Código" value={permissionCode} onChangeText={setPermissionCode} autoCapitalize="none" accessibilityLabel="Código da permissão" inputStyle={styles.esq} />
          <View style={styles.dentro}>{choice('Efeito da permissão', [['grant', 'Conceder'], ['revoke', 'Revogar']], permissionEffect, setPermissionEffect)}</View>
          {acao('Salvar permissão', () => { void (async () => {
            try {
              const current = ownerItems(await ownerRpc('list_internal_staff_permission_overrides'));
              const overrides = new Map<string, string>(current.filter(item => item.staff_user_id === staffDraft.user_id).map(item => [item.permission, item.effect]));
              overrides.set(permissionCode.trim(), permissionEffect);
              beginFromSheet('Alterar permissão interna', 'manage_internal_staff_permissions', { p_user_id: staffDraft.user_id, p_grants: [...overrides].filter(([, effect]) => effect === 'grant').map(([code]) => code), p_revokes: [...overrides].filter(([, effect]) => effect === 'revoke').map(([code]) => code) });
            } catch (cause) { Alert.alert('Permissões não carregadas', ownerActionError(cause)); }
          })(); })}
        </InsetGroup>
      </> : null}
    </FormSheet>

    {/* Ação protegida: motivo e senha, como hoje. */}
    <FormSheet
      visible={!!action}
      title="Confirmar ação"
      onCancel={() => { if (!saving) { Keyboard.dismiss(); setAction(null); } }}
      onSubmit={() => void execute()}
      submitLabel="Confirmar"
      submitDisabled={saving || reason.trim().length < 8 || !password}
      submitting={saving}
    >
      <View style={styles.heroi}>
        <Text accessibilityRole="header" style={[TextStyles.title3, styles.centro, { color: theme.text }]}>{action?.title}</Text>
        {action?.rpc === 'create_notification_campaign' ? <Text style={[textStyle, styles.centro]}>{action.args.p_title}{'\n'}{action.args.p_body}</Text> : null}
        <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Ação protegida · registrada no histórico</Text>
      </View>
      {action && ['create_console_invite_token', 'create_individual_access_key'].includes(action.rpc) ? <InsetGroup>
        {linha('Município', `${action.args.p_municipio} – ${action.args.p_uf}`)}{linha('Validade após criar', `${action.args.p_expires_in_minutes} minutos`)}{linha('Limite de uso', 'Uma conta')}{action.args.p_access_days ? linha('Dias de acesso', action.args.p_access_days) : null}
      </InsetGroup> : null}
      <InsetGroup header="Motivo" footer={`${reason.trim().length < 8 ? 'Mínimo de 8 caracteres. ' : ''}${reason.length}/500`}>
        <TextInput accessibilityLabel="Motivo da ação" multiline value={reason} onChangeText={setReason} maxLength={500} placeholder="Informe o motivo para confirmar" placeholderTextColor={theme.textSecondary} style={[campo, styles.multiline]} />
      </InsetGroup>
      <InsetGroup header="Senha" footer="As ações protegidas pedem a senha da sua conta antes de gravar.">
        <TextInput style={campo} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Sua senha" placeholderTextColor={theme.textSecondary} accessibilityLabel="Sua senha" />
      </InsetGroup>
      {actionError ? <Text accessibilityRole="alert" style={[TextStyles.subhead, styles.nota, { color: theme.errorText }]}>{actionError}</Text> : null}
      {actionError && action?.rpc === 'create_console_invite_token' ? <InsetGroup>{acao('Voltar e ajustar convite', () => { Keyboard.dismiss(); setAction(null); setInviteError(actionError); setTimeout(() => setInviteSheet(true), 350); })}</InsetGroup> : null}
    </FormSheet>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { paddingTop: 8, gap: 20 },
  padded: { paddingHorizontal: 16 },
  flex: { flex: 1 },
  intro: { marginHorizontal: 20 },
  contagem: { marginTop: 10, marginLeft: 4 },
  busca: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 10, minHeight: 36 },
  buscaCampo: { paddingVertical: 7 },
  campo: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 11 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  secaoTopo: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingHorizontal: 20 },
  colado: { marginTop: 8 },
  espaco: { marginTop: 20 },
  codigo: { paddingHorizontal: 16, paddingVertical: 12, gap: 6 },
  textoAcao: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  heroi: { alignItems: 'center', gap: 6, paddingHorizontal: 24, paddingVertical: 8 },
  heroiTopo: { paddingTop: 0 },
  centro: { textAlign: 'center' },
  dentro: { paddingHorizontal: 12, paddingVertical: 10 },
  esq: { textAlign: 'left' },
  nota: { marginHorizontal: 20 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarTexto: { ...TextStyles.footnote, fontWeight: '700', color: '#FFFFFF' },
});
