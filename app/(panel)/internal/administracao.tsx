import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { AppHeader, Button, EmptyState, IconTile, InsetGroup, InsetRow, LoadingState, SectionHeader, Segmented, StateBanner } from '../../../components/ui';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { SpacingAlias } from '../../../constants/Spacing';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { supabase } from '../../../utils/supabase';
import { searchTokenMunicipalities } from '../../../utils/municipalitySearch';
import { generateUUID } from '../../../utils/uuid';
import { checkInviteMunicipality, listOwnerAdminSection, listOwnerCustomers, OWNER_ADMIN_CAPABILITIES, ownerActionError, ownerItems, ownerMutation, ownerRpc, type OwnerRecord } from '../../../services/OwnerAdministrationService';
import { confirmSensitiveAction } from '../../../services/SensitiveActionService';
import { OWNER_CONSOLE_SECTIONS } from '../../../services/OwnerConsoleService';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';

type PendingAction = { title: string; rpc: string; args: OwnerRecord; operationId: string };
const labels: Record<string, string> = { active: 'Ativo', suspended: 'Suspenso', archived: 'Arquivado', canceled: 'Cancelado', trial: 'Em teste', onboarding: 'Em cadastro', owner: 'Proprietário', developer: 'Desenvolvimento', support: 'Suporte', auditor: 'Auditoria' };
const display = (value: unknown) => typeof value === 'string' ? labels[value] || value : typeof value === 'number' ? String(value) : '—';

export default function OwnerAdministrationScreen() {
  return <OwnerAdministration />;
}

export function OwnerAdministration({ initialSection = 'home' }: { initialSection?: 'home' | 'tokens' | 'staff' }) {
  const { profile } = useAuth();
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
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
  const card = { backgroundColor: theme.surface };
  const textStyle = [styles.body, { color: theme.text }];
  const muted = [styles.subhead, { color: theme.textSecondary }];
  const strong = [styles.strong, { color: theme.text }];
  const inputStyle = [styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }];
  const link = (title: string, onPress: () => void) => <Pressable key={title} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.link, { borderTopColor: theme.divider }, pressed && { opacity: 0.6 }]}><Text style={[styles.body, { color: theme.primaryText }]}>{title}</Text></Pressable>;
  const line = (label: string, value: unknown) => <View key={label} style={styles.line}><Text style={muted}>{label}</Text><Text selectable style={[textStyle, TabularNums, styles.lineValue]}>{display(value)}</Text></View>;
  const choice = <T extends string>(label: string, options: [T, string][], value: T, onChange: (next: T) => void) =>
    <Segmented accessibilityLabel={label} options={options.map(([key, text]) => ({ value: key, label: text }))} value={value} onChange={onChange} style={styles.segmented} />;

  if (profile?.role !== 'owner') return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}><StateBanner variant="warning" title="Acesso restrito" description="Esta área é exclusiva do proprietário TCS." /></SafeAreaView>;
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
    <AppHeader title={section === 'home' ? 'Administração TCS' : OWNER_ADMIN_CAPABILITIES.find(item => item.key === section)?.title || 'Cliente e operação'} subtitle="Escopo global · proprietário" onBack={() => section === initialSection ? router.back() : (setSection('home'), setDetail(null), setRows([]))} />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 20 }]} keyboardShouldPersistTaps="handled">
      {section === 'home' ? <InsetGroup separatorInset={58} style={styles.group}>
        {OWNER_ADMIN_CAPABILITIES.map(item => <InsetRow key={item.key} title={item.title} subtitle={item.detail} leading={<IconTile icon={item.icon} color={item.key === 'security' ? 'gray' : 'blue'} />} onPress={() => {
          if (item.key === 'quality') router.push('/(panel)/qe');
          else if (item.key === 'inspections') router.push('/(panel)/inspecoes');
          else if (item.key === 'tokens') router.push('/(panel)/internal/tokens');
          else if (item.key === 'staff') router.push('/(panel)/internal/equipe');
          else { setRows([]); setOffset(0); setSection(item.key); }
        }} />)}
      </InsetGroup> : null}
      {section === 'home' ? <InsetGroup header="Ferramentas do console" footer="Recursos avançados dentro do app, com o login protegido do painel." separatorInset={58} style={styles.group}>
        {OWNER_CONSOLE_SECTIONS.map(item => <InsetRow key={`console-${item.key}`} title={item.title} subtitle={item.key === 'home' ? 'Acessar o painel completo sem sair do aplicativo' : 'Abrir no console integrado'} leading={<IconTile icon="monitor" color="graphite" />} onPress={() => router.push({ pathname: '/(panel)/internal/console', params: { section: item.key } })} />)}
      </InsetGroup> : null}
      {section === 'customers' ? <>
        <TextInput style={inputStyle} placeholder="Buscar cliente ou município" placeholderTextColor={theme.textSecondary} value={search} onChangeText={value => { setOffset(0); setSearch(value); }} accessibilityLabel="Buscar clientes" />
        <Text style={muted}>{total} clientes · todos os estados de conta</Text>
      </> : null}
      {loading ? <LoadingState mode="inline" message="Carregando..." /> : null}
      {error ? <StateBanner variant="warning" title="Não foi possível atualizar" description={error} actionLabel="Tentar novamente" onAction={() => void load()} /> : null}
      {!loading && !error && !['home', 'customer', 'security'].includes(section) && rows.length === 0 ? <EmptyState icon="inbox" title="Nenhum registro encontrado" /> : null}
      {!loading && !error && section === 'customers' ? <>
        {rows.map(item => <Pressable key={item.customer_id} style={({ pressed }) => [styles.card, card, pressed && { backgroundColor: theme.sunken }]} accessibilityRole="button" onPress={() => { setDetail(null); setCustomerId(item.customer_id); setSection('customer'); }}>
          <Text style={[styles.title, { color: theme.text }]}>{item.display_name}</Text><Text style={muted}>{item.kind === 'organization' ? 'Organização' : 'Profissional individual'} · {display(item.status)}</Text>
          <Text style={muted}>{item.municipality_name || ''} {item.state_code || ''} · {item.plan_name || 'Sem plano'}</Text>
        </Pressable>)}
        <View style={styles.line}>{offset > 0 ? link('Anterior', () => setOffset(Math.max(0, offset - 25))) : null}{offset + 25 < total ? link('Próxima página', () => setOffset(offset + 25)) : null}</View>
      </> : null}
      {!loading && !error && section === 'customer' && detail ? <>
        <View style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>{detail.customer?.display_name}</Text>
          {line('Situação', detail.customer?.status)}{line('Município', detail.customer?.municipality_name)}{line('Contato', detail.customer?.contact_email)}
          {detail.customer?.kind === 'organization' ? link(detail.customer?.status === 'suspended' ? 'Reativar organização' : 'Suspender organização', () => begin('Alterar situação da organização', 'mutate_internal_organization', { p_organization_id: detail.customer.subject_id, p_action: 'update', p_payload: { status: detail.customer.status === 'suspended' ? 'active' : 'suspended' } })) : null}
        </View>
        <SectionHeader title="Assinatura" subtitle="Situação comercial da conta" />
        {detail.subscription ? <View style={[styles.card, card]}>{line('Plano', detail.subscription.plan_name)}{line('Situação', detail.subscription.status)}{line('Fim do período', detail.subscription.current_period_end)}
          {link(detail.subscription.status === 'suspended' ? 'Reativar assinatura' : 'Suspender assinatura', () => begin('Alterar situação da assinatura', 'mutate_internal_subscription', { p_customer_id: customerId, p_subscription_id: detail.subscription.id, p_action: 'update', p_payload: { status: detail.subscription.status === 'suspended' ? 'active' : 'suspended' } }))}
        </View> : <Text style={muted}>Sem assinatura cadastrada.</Text>}
        <SectionHeader title="Equipe e acesso" subtitle="O bloqueio é reversível e fica registrado" />
        {(detail.users || []).map((member: OwnerRecord) => <View key={member.user_id} style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>{member.name || member.email || 'Profissional'}</Text>{line('Papel', member.role)}{line('Situação', member.status)}
          {link('Bloquear acesso', () => begin('Bloquear acesso do profissional', 'set_account_lock_state', { p_target_uid: member.user_id, p_locked: true }))}
          {link('Desbloquear acesso', () => begin('Desbloquear acesso do profissional', 'set_account_lock_state', { p_target_uid: member.user_id, p_locked: false }))}
          {link('Aprovar cadastro', () => begin('Aprovar cadastro do profissional', 'set_user_approval', { p_target_uid: member.user_id, p_is_approved: true }))}
        </View>)}
        <SectionHeader title="Vistorias" subtitle="Abrir a coleta, documentos e evidências" />
        {(detail.inspections || []).map((inspection: OwnerRecord) => <View key={inspection.id} style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>{inspection.protocol || 'Vistoria sem protocolo'}</Text><Text style={muted}>{inspection.agent_name} · {inspection.address}</Text>{link('Abrir vistoria', () => router.push({ pathname: '/(panel)/inspecoes/[id]', params: { id: inspection.id } }))}{link('Excluir por arquivamento', () => begin('Arquivar vistoria (exclusão reversível)', 'set_owner_inspection_archived', { p_inspection_id: inspection.id, p_archived: true }))}</View>)}
        <SectionHeader title="Histórico do cliente" />
        {(detail.audit || []).map((event: OwnerRecord, index: number) => <View style={[styles.card, card]} key={event.id || index}><Text style={textStyle}>{event.summary || event.event_type}</Text><Text style={muted}>{event.created_at}</Text></View>)}
      </> : null}
      {section === 'tokens' && createdToken ? <View style={[styles.card, card]}>
        <Text style={[styles.title, { color: theme.text }]}>Código do convite</Text>
        <Text selectable style={textStyle}>{createdToken}</Text>
        <Text style={muted}>{createdToken.startsWith('IND-') ? 'Envie à pessoa: abra Criar conta → Individual com token e cole esta chave. Quem já tem conta pode usar Minha assinatura → Ativar acesso por chave.' : 'Envie à pessoa para usar no cadastro de equipe municipal.'}</Text>
        <Button label="Copiar código" onPress={() => { void Clipboard.setStringAsync(createdToken).then(() => Alert.alert('Copiado', 'Código copiado para compartilhar.'), () => Alert.alert('Não foi possível copiar', 'Toque e segure o código para copiar.')); }} />
        <Button label="Fechar código" variant="secondary" onPress={() => setCreatedToken(null)} />
      </View> : null}
      {!loading && !error && section === 'tokens' ? <View style={[styles.card, card]}>
        <Text style={[styles.title, { color: theme.text }]}>Códigos de treinamento e convites</Text>
        <Button label="Criar código de treinamento" onPress={() => router.push('/(panel)/master/treinamentos')} />
        <Text style={strong}>Tipo de acesso</Text>
        {choice('Tipo de acesso', [['individual', 'Individual por chave'], ['municipal', 'Equipe municipal']], inviteKind, kind => { setInviteKind(kind); setInviteError(null); })}
        {inviteKind === 'individual' ? <><Text style={muted}>Libera o plano Individual Profissional para uma conta individual, sem prefeitura. A pessoa seleciona Individual com token no cadastro e informa esta chave. Sem cobrança automática por esta chave.</Text><Text style={textStyle}>Dias de acesso após resgatar (1 a 365)</Text><TextInput style={inputStyle} accessibilityLabel="Dias de acesso individual" keyboardType="number-pad" maxLength={3} value={accessDays} onChangeText={setAccessDays} /><Text style={muted}>O município abaixo é somente a localização deste convite; não vincula a conta à prefeitura.</Text></> : null}
        {inviteKind === 'municipal' ? choice('Perfil do convite', [['agent', 'Agente'], ['supervisor', 'Supervisor'], ['admin', 'Admin']], tokenRole, setTokenRole) : null}
        <Text style={muted}>Acesso por convite (chave)</Text>
        <Text style={strong}>Município vinculado</Text>
        {link(tokenCity ? `${tokenCity.nome} – ${tokenCity.uf} · Alterar` : 'Pesquisar e selecionar município', () => void openCities())}
        <Text style={strong}>Validade do convite</Text>
        <Text style={muted}>Prazo para usar o código após a criação. De 15 minutos a 7 dias. Isso não altera a duração da assinatura.</Text>
        {choice('Validade do convite', [['1', '1 hora'], ['24', '1 dia'], ['72', '3 dias'], ['168', '7 dias']], tokenHours, hours => { Keyboard.dismiss(); setTokenHours(hours); })}
        <Text style={textStyle}>Personalizar prazo (em horas)</Text>
        <TextInput style={inputStyle} accessibilityLabel="Validade em horas" placeholder="Ex.: 24" placeholderTextColor={theme.textSecondary} keyboardType="decimal-pad" value={tokenHours} onChangeText={setTokenHours} maxLength={8} />
        {!Number.isFinite(tokenMinutes) || tokenMinutes < 15 || tokenMinutes > 10080 ? <Text accessibilityRole="alert" style={[styles.subhead, { color: theme.errorText }]}>Informe entre 0,25 e 168 horas.</Text> : <Text style={muted}>Válido por {Math.round(tokenMinutes)} minutos a partir da criação.</Text>}
        <Text style={strong}>Ciclo de uso: uma conta por convite</Text>
        <Text style={muted}>Disponível → usado no cadastro. Se o prazo terminar, fica vencido. Você também pode revogar um convite disponível. Para várias pessoas em treinamento, use “Criar código de treinamento” e defina as vagas da turma.</Text>
        {inviteError ? <StateBanner variant="warning" title="Convite ainda não disponível" description={inviteError} actionLabel="Ver clientes e contas" onAction={() => { setSearch(tokenCity?.nome || ''); setRows([]); setOffset(0); setSection('customers'); }} /> : null}
        <Text style={muted}>Equipe municipal exige organização e assinatura habilitadas. Individual por chave não exige organização. Treinamento tem vagas e prazo próprios.</Text>
        <Button label={saving ? 'Criando código…' : checkingInvite ? 'Verificando município…' : inviteKind === 'individual' ? 'Gerar chave individual' : 'Gerar convite municipal'} disabled={saving || checkingInvite || (inviteKind === 'individual' && (!Number.isInteger(Number(accessDays)) || Number(accessDays) < 1 || Number(accessDays) > 365)) || !tokenCity || !Number.isFinite(tokenMinutes) || tokenMinutes < 15 || tokenMinutes > 10080} onPress={() => void prepareInvite()} />
      </View> : null}
      {section === 'tokens' ? individualKeys.map(key => <View key={key.id} style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>Chave individual</Text>{line('Localização', `${key.municipality} – ${key.uf}`)}{line('Dias de acesso', key.access_days)}{line('Usar até', new Date(key.expires_at).toLocaleString('pt-BR'))}{line('Situação', key.revoked_at ? 'Revogada' : key.used_at ? 'Usada' : new Date(key.expires_at).getTime() <= Date.now() ? 'Vencida' : 'Disponível')}{!key.revoked_at && !key.used_at ? link('Revogar chave', () => void mutateTokenDirectly('Revogar chave individual', 'revoke_individual_access_key', { p_id: key.id })) : null}</View>) : null}
      {!loading && !error && section === 'tokens' ? rows.map(token => <View key={token.management_id} style={[styles.card, card]}>
        {line('Perfil', ({ agent: 'Agente', supervisor: 'Supervisor', admin: 'Administrador' } as Record<string, string>)[token.role] || token.role)}{line('Município', token.municipio)}{line('Situação', ({ active: 'Disponível', used: 'Usado', expired: 'Vencido', revoked: 'Revogado' } as Record<string, string>)[token.status])}{line('Validade', token.expires_at ? new Date(token.expires_at).toLocaleString('pt-BR') : 'Sem data informada')}
        {token.status === 'active' ? link('Revogar token', () => void mutateTokenDirectly('Revogar token de acesso', 'revoke_console_invite_token', { p_management_id: token.management_id })) : null}
      </View>) : null}
      {section === 'campaigns' ? <View style={[styles.card, card]}>
        <Text style={[styles.title, { color: theme.text }]}>Criar aviso</Text>
        <TextInput style={inputStyle} accessibilityLabel="Título do aviso" placeholder="Título" placeholderTextColor={theme.textSecondary} value={noticeTitle} onChangeText={setNoticeTitle} maxLength={120} />
        <TextInput style={[inputStyle, styles.multiline]} accessibilityLabel="Mensagem do aviso" placeholder="Mensagem" placeholderTextColor={theme.textSecondary} value={noticeBody} onChangeText={setNoticeBody} maxLength={1000} multiline />
        <TextInput style={inputStyle} accessibilityLabel="Município do aviso" placeholder="Município (opcional)" placeholderTextColor={theme.textSecondary} value={noticeCity} onChangeText={setNoticeCity} />
        <Text style={muted}>{noticeCity.trim() ? `Público: ${noticeCity.trim()}` : 'Público: todos os municípios'} · Android e iPhone</Text>
        <Button label="Revisar envio" disabled={!noticeTitle.trim() || !noticeBody.trim()} onPress={() => begin('Enviar aviso · ' + (noticeCity.trim() || 'Todos os municípios'), 'create_notification_campaign', {
          p_title: noticeTitle.trim(), p_body: noticeBody.trim(), p_municipio: noticeCity.trim() || null,
          p_category: 'operational', p_priority: 'normal', p_platforms: ['android', 'ios'], p_roles: [], p_payload: {}, p_scheduled_at: null,
        })} />
      </View> : null}
      {!loading && !error && section === 'campaigns' ? rows.map(campaign => <View key={campaign.id} style={[styles.card, card]}>
        <Text style={[styles.title, { color: theme.text }]}>{campaign.title}</Text>
        {campaign.body ? <Text style={muted}>{campaign.body}</Text> : null}
        {line('Público', campaign.municipio || 'Todos os municípios')}
        {line('Enviados', Number(campaign.sent_count ?? 0))}
        {line('Falhas', Number(campaign.failed_count ?? 0))}
        {line('Situação', ({ queued: 'Na fila', processing: 'Enviando', completed: 'Concluída', failed: 'Falha no envio', scheduled: 'Agendada' } as Record<string, string>)[campaign.status] ?? campaign.status)}
      </View>) : null}
      {!loading && !error && section === 'versions' ? rows.map(release => <View key={release.version} style={[styles.card, card]}>
        {line('Versão disponível', release.version)}
        {release.minimumVersion ? line('Versão mínima para usar o app', release.minimumVersion) : null}
        {typeof release.changelog === 'string' && release.changelog.trim() ? <><Text style={[styles.title, { color: theme.text }]}>O que mudou</Text><Text style={muted}>{release.changelog}</Text></> : null}
      </View>) : null}
            {!loading && !error && section === 'staff' ? rows.map(member => <View key={member.user_id} style={[styles.card, card]}>
        <Text style={[styles.title, { color: theme.text }]}>{member.display_name || member.user_id}</Text>{line('Papel', member.role)}{line('Situação', member.status)}
        {member.user_id !== profile.uid ? <>
          {link(member.status === 'active' ? 'Suspender membro' : 'Reativar membro', () => begin('Alterar acesso da equipe interna', 'manage_internal_staff', { p_user_id: member.user_id, p_role: member.role, p_status: member.status === 'active' ? 'suspended' : 'active' }))}
          {link('Alterar papel e permissões', () => { setStaffDraft(member); setStaffRole(member.role); })}
        </> : <Text style={muted}>Sua própria conta não pode ser suspensa por esta tela.</Text>}
      </View>) : null}
      {section === 'staff' && staffDraft ? <View style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>Permissões · {staffDraft.display_name}</Text>
        <Text style={muted}>Papel interno</Text>{choice('Papel interno', [['owner', 'Proprietário'], ['developer', 'Desenv.'], ['support', 'Suporte'], ['auditor', 'Auditoria']], staffRole, setStaffRole)}
        {link('Salvar papel', () => begin('Alterar papel interno', 'manage_internal_staff', { p_user_id: staffDraft.user_id, p_role: staffRole, p_status: staffDraft.status }))}
        <Text style={muted}>Permissão específica</Text><TextInput style={inputStyle} value={permissionCode} onChangeText={setPermissionCode} autoCapitalize="none" accessibilityLabel="Código da permissão" />
        {choice('Efeito da permissão', [['grant', 'Conceder'], ['revoke', 'Revogar']], permissionEffect, setPermissionEffect)}
        {link('Salvar permissão', () => { void (async () => {
          try {
            const current = ownerItems(await ownerRpc('list_internal_staff_permission_overrides'));
            const overrides = new Map<string, string>(current.filter(item => item.staff_user_id === staffDraft.user_id).map(item => [item.permission, item.effect]));
            overrides.set(permissionCode.trim(), permissionEffect);
            begin('Alterar permissão interna', 'manage_internal_staff_permissions', { p_user_id: staffDraft.user_id, p_grants: [...overrides].filter(([, effect]) => effect === 'grant').map(([code]) => code), p_revokes: [...overrides].filter(([, effect]) => effect === 'revoke').map(([code]) => code) });
          } catch (cause) { Alert.alert('Permissões não carregadas', ownerActionError(cause)); }
        })(); })}
        {link('Fechar edição', () => setStaffDraft(null))}
      </View> : null}
      {!loading && !error && section === 'plans' ? rows.map(plan => <View key={plan.id} style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>{plan.name}</Text><Text style={muted}>{plan.description}</Text>{line('Situação', plan.status)}{line('Público', plan.audience)}
        <Text style={strong}>Módulos</Text>{(plan.plan_features || []).map((feature: OwnerRecord) => line(feature.feature_code, feature.enabled ? 'Liberado' : 'Desativado'))}
        <Text style={strong}>Limites</Text>{(plan.plan_limits || []).map((limit: OwnerRecord) => line(limit.resource_code, limit.hard_limit == null ? 'Sem limite' : limit.hard_limit))}
      </View>) : null}
      {!loading && !error && section === 'forms' ? rows.map((form, index) => <View key={form.id || index} style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>{form.title || form.nome || form.name || 'Formulário'}</Text>{line('Versão', form.version || form.versao)}{line('Situação', form.status || (form.active ? 'Ativo' : 'Inativo'))}{link(form.active ? 'Desativar formulário' : 'Ativar formulário', () => begin('Alterar disponibilidade do formulário', 'mutate_internal_form', { p_form_id: form.id, p_action: 'set_status', p_payload: { status: form.active ? 'inactive' : 'active' } }))}</View>) : null}
      {!loading && !error && section === 'support' ? rows.map((ticket, index) => <View key={ticket.id || index} style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>{ticket.subject || ticket.public_code || 'Chamado'}</Text>{line('Situação', ticket.status)}{line('Prioridade', ticket.priority)}{line('Responsável', ticket.assigned_to)}</View>) : null}
      {!loading && !error && section === 'audit' ? rows.map((event, index) => <View key={event.id || index} style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>{event.summary || event.action || event.event_type}</Text>{line('Responsável', event.actor_name || event.actor_id)}{line('Resultado', event.result)}{line('Motivo', event.reason)}{line('Data', event.occurred_at || event.created_at)}</View>) : null}
      {!loading && !error && section === 'archived' ? rows.map(inspection => <View key={inspection.id} style={[styles.card, card]}><Text style={[styles.title, { color: theme.text }]}>{inspection.protocolo}</Text><Text style={muted}>{inspection.agenteNome} · {inspection.endereco}</Text>{line('Arquivada em', inspection.owner_archived_at)}{link('Consultar vistoria', () => router.push({ pathname: '/(panel)/inspecoes/[id]', params: { id: inspection.id } }))}{link('Restaurar vistoria', () => begin('Restaurar vistoria arquivada', 'set_owner_inspection_archived', { p_inspection_id: inspection.id, p_archived: false }))}</View>) : null}
      {section === 'security' ? <View style={[styles.card, card]}><Text style={muted}>Informe a senha da sua conta. A confirmação vale por 5 minutos e só nesta sessão.</Text><TextInput style={inputStyle} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} accessibilityLabel="Sua senha" />{passwordMessage ? <Text style={textStyle}>{passwordMessage}</Text> : null}<Button label={confirming ? 'Confirmando…' : 'Confirmar senha'} disabled={confirming || !password} onPress={() => void confirmPassword()} /></View> : null}
    </ScrollView>
    <Modal visible={showCities} animationType={reduzirMovimento ? 'fade' : 'slide'} onRequestClose={() => setShowCities(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
        <AppHeader title="Selecionar município" onBack={() => setShowCities(false)} />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.content}>
            <TextInput style={inputStyle} value={citySearch} onChangeText={setCitySearch} placeholder="Pesquisar: BH, São Paulo ou UF" placeholderTextColor={theme.textSecondary} accessibilityLabel="Buscar município ou UF" autoCorrect={false} />
            <Text style={muted}>Todos os municípios do Brasil. Busque pelo nome ou UF.</Text>
          </View>
          <FlatList
            style={{ flex: 1 }}
            data={searchTokenMunicipalities(citySearch)}
            keyExtractor={city => `${city.nome}-${city.uf}`}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.content}
            ListEmptyComponent={<Text style={muted}>Nenhum município encontrado. Tente outro nome ou UF.</Text>}
            renderItem={({ item: city }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: tokenCity?.nome === city.nome && tokenCity?.uf === city.uf }} style={({ pressed }) => [styles.cityRow, card, pressed && { backgroundColor: theme.sunken }]} onPress={() => { setTokenCity(city); setInviteError(null); Keyboard.dismiss(); setShowCities(false); }}><Text style={[textStyle, styles.flex]}>{city.nome} – {city.uf}</Text>{tokenCity?.nome === city.nome && tokenCity?.uf === city.uf ? <Feather name="check" size={20} color={theme.primaryText} /> : null}</Pressable>}
          />
          <View style={styles.content}><Button label="Cancelar" variant="secondary" onPress={() => setShowCities(false)} /></View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
    <Modal visible={!!action} animationType={reduzirMovimento ? 'fade' : 'slide'} onRequestClose={() => { if (!saving) setAction(null); }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
        <AppHeader title="Confirmar convite ou ação" onBack={() => { if (!saving) { Keyboard.dismiss(); setAction(null); } }} />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"><Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>{action?.title}</Text>
        {action?.rpc === 'create_notification_campaign' ? <Text style={textStyle}>{action.args.p_title}{'\n'}{action.args.p_body}</Text> : null}
        {action && ['create_console_invite_token', 'create_individual_access_key'].includes(action.rpc) ? <View style={[styles.card, card]}>{line('Município', `${action.args.p_municipio} – ${action.args.p_uf}`)}{line('Validade após criar', `${action.args.p_expires_in_minutes} minutos`)}{line('Limite de uso', 'Uma conta')}{action.args.p_access_days ? line('Dias de acesso', action.args.p_access_days) : null}</View> : null}
        <Text style={muted}>Informe o motivo para confirmar.</Text><TextInput accessibilityLabel="Motivo da ação" multiline value={reason} onChangeText={setReason} maxLength={500} placeholder="Motivo (mínimo de 8 caracteres)" placeholderTextColor={theme.textSecondary} style={[inputStyle, { minHeight: 110, textAlignVertical: 'top' }]} />
        {actionError ? <Text accessibilityRole="alert" style={[styles.subhead, { color: theme.errorText }]}>{actionError}</Text> : null}
        {actionError && action?.rpc === 'create_console_invite_token' ? <Button label="Voltar e ajustar convite" variant="secondary" onPress={() => { Keyboard.dismiss(); setAction(null); setInviteError(actionError); }} /> : null}
        <TextInput style={inputStyle} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Sua senha" placeholderTextColor={theme.textSecondary} accessibilityLabel="Sua senha" />
        <Button label={saving ? 'Salvando…' : 'Confirmar ação'} disabled={saving || reason.trim().length < 8 || !password} onPress={() => void execute()} />
        <Button label="Cancelar" variant="secondary" disabled={saving} onPress={() => setAction(null)} />
      </ScrollView></KeyboardAvoidingView></SafeAreaView>
    </Modal>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  group: { marginHorizontal: 0 },
  flex: { flex: 1 },
  card: { padding: 16, borderRadius: SpacingAlias.radiusLg, gap: 10 },
  cityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderRadius: SpacingAlias.radiusLg, minHeight: 52 },
  body: { ...TextStyles.body },
  subhead: { ...TextStyles.subhead },
  strong: { ...TextStyles.headline },
  title: { ...TextStyles.headline },
  heading: { ...TextStyles.title2 },
  input: { ...TextStyles.body, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 52 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 14, alignItems: 'center' },
  lineValue: { flex: 1, textAlign: 'right' },
  link: { justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, minHeight: 44 },
  segmented: { minHeight: 44 },
});
