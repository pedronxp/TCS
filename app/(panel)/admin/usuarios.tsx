import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView,
  ActivityIndicator, Alert, TextInput
} from 'react-native';
import { validarSenha } from '../../../utils/passwordValidation';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { registrarAuditoria } from '../../../utils/auditLogger';
import { LoadingState } from '../../../components/ui/LoadingState';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { AppHeader, Badge, Button, ConfirmSheet, FormField, FormSheet, IconTile, InsetGroup, InsetRow, Segmented } from '../../../components/ui';
import { HitSlop } from '../../../constants/Spacing';
import { tcTile, type TcTileColor } from '../../../constants/tokens';
import { TextStyles } from '../../../constants/Typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const ROLE_LABELS: Record<string, string> = {
  agent: 'Agente', supervisor: 'Supervisor',
  admin: 'Administrador', master_admin: 'Master',
};

const PAGE_SIZE = 20;
type Filtro = 'todos' | 'ativos' | 'pendentes';

export default function UsuariosScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [busca, setBusca] = useState('');
  const [toggling, setToggling] = useState<string | null>(null);
  const [accessUser, setAccessUser] = useState<any>(null);
  const [sheetUser, setSheetUser] = useState<any>(null);
  
  // States para redefinição de senha
  const [passModalVisible, setPassModalVisible] = useState(false);
  const [passUser, setPassUser] = useState<any>(null);
  const [newPassword, setNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const loadUsers = async (append = false) => {
    if (append) setLoadingMore(true); else setLoading(true);
    try {
      const { data, error } = await supabase.rpc('list_operational_users', {
        p_role: null,
        p_municipio: null,
        p_include_unapproved: true,
        p_offset: append ? users.length : 0,
        p_limit: PAGE_SIZE,
      });
      if (error) throw error;
      const page = data || [];
      setUsers(prev => append ? [...prev, ...page] : page);
      setHasMore(page.length === PAGE_SIZE);
      setErro(null);
    } catch (e: any) {
      logger.error('system', 'Erro ao carregar usuários', { erro: String(e) });
      setErro('Não foi possível carregar a lista de usuários.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useFocusEffect(useCallback(() => { loadUsers(); }, []));

  const toggleAprovacao = (user: any) => {
    // Defesa em profundidade: checar role antes de executar a ação,
    // independente da guarda de navegação em _layout.tsx.
    if (!profile?.role || !['owner', 'admin', 'master_admin'].includes(profile.role)) {
      Alert.alert('Sem permissão', 'Você não tem permissão para alterar o acesso de usuários.');
      return;
    }
    setAccessUser(user);
  };

  const confirmToggleAprovacao = async () => {
    const user = accessUser;
    if (!user) return;
    setAccessUser(null);
    setToggling(user.uid);
    try {
      const { error: updateError } = await supabase.rpc('set_user_approval', {
        p_target_uid: user.uid,
        p_is_approved: !user.isApproved,
      });
      if (updateError) throw updateError;
      setUsers(prev => prev.map(u =>
        u.uid === user.uid ? { ...u, isApproved: !u.isApproved } : u
      ));
      registrarAuditoria({
        acao: user.isApproved ? 'usuario_bloqueado' : 'usuario_aprovado',
        adminUid: profile?.uid ?? '',
        adminNome: profile?.name ?? '',
        municipio: profile?.municipio ?? '',
        organizationId: profile?.organizationId ?? null,
        alvoId: user.uid,
        alvoNome: user.name,
      });
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível atualizar o acesso.');
    } finally {
      setToggling(null);
    }
  };

  const handleOpenPasswordModal = (user: any) => {
    setPassUser(user);
    setNewPassword('');
    setPassModalVisible(true);
  };

  const handleChangePassword = async () => {
    // Defesa em profundidade: checar role antes de executar ação sensível.
    if (!profile?.role || !['owner', 'admin', 'master_admin'].includes(profile.role)) {
      Alert.alert('Sem permissão', 'Você não tem permissão para redefinir senhas.');
      return;
    }
    const validacao = validarSenha(newPassword);
    if (!validacao.valido) {
      Alert.alert('Atenção', validacao.erro ?? 'Senha inválida.');
      return;
    }
    setChangingPass(true);
    try {
      const { error } = await supabase.rpc('admin_reset_password', {
        p_uid: passUser.uid,
        p_new_password: newPassword
      });
      if (error) throw error;
      
      registrarAuditoria({
        acao: 'senha_redefinida',
        adminUid: profile?.uid ?? '',
        adminNome: profile?.name ?? '',
        municipio: profile?.municipio ?? '',
        organizationId: profile?.organizationId ?? null,
        alvoId: passUser.uid,
        alvoNome: passUser.name,
        detalhes: { msg: 'Senha de usuário redefinida pelo Admin' }
      });

      Alert.alert('Sucesso', 'A senha foi alterada com sucesso.');
      setPassModalVisible(false);
    } catch (e: any) {
      logger.error('system', 'Erro resetar senha admin', { erro: String(e) });
      Alert.alert('Erro', 'Houve uma falha ao tentar mudar a senha.');
    } finally {
      setChangingPass(false);
    }
  };

  const papel = (role: string) => ROLE_LABELS[role] || role;
  const filtrados = users.filter(u => {
    const matchFiltro =
      filtro === 'todos' ||
      (filtro === 'ativos' && u.isApproved) ||
      (filtro === 'pendentes' && !u.isApproved);
    const termo = busca.trim().toLowerCase();
    const matchBusca = !termo ||
      u.name?.toLowerCase().includes(termo) ||
      u.email?.toLowerCase().includes(termo) ||
      u.municipio?.toLowerCase().includes(termo) ||
      papel(u.role).toLowerCase().includes(termo);
    return matchFiltro && matchBusca;
  });
  const ativosTotal = users.filter(u => u.isApproved).length;
  const pendentesTotal = users.length - ativosTotal;
  const cidade = profile?.municipio ? profile.municipio.replace(/\s*\([A-Z]{2}\)$/, '') : null;

  // Uma folha de cada vez: a do acesso fecha antes de abrir a confirmação ou a senha (Modal sobre Modal não abre no iPhone).
  const depoisDaFolha = (acao: () => void) => { setSheetUser(null); setTimeout(acao, 350); };
  const convite = () => {
    if (profile?.role === 'owner') router.push('/(panel)/admin/tokens');
    else Alert.alert('Disponível no painel web', 'Convites de acesso abrem no celular só para o proprietário da conta. Use o painel web.');
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState />
      </View>
    );
  }

  if (erro) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
          <ErrorState
            title="Falha ao Carregar"
            message={erro}
            onRetry={() => loadUsers()}
          />
        </View>
      </View>
    );
  }

  const cabecalhoGrupo = filtro === 'ativos' ? 'Pessoas ativas' : filtro === 'pendentes' ? 'Pedidos pendentes' : 'Todas as pessoas';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <AppHeader
          title="Acessos da equipe"
          // Com mais páginas, os totais valeriam só para o carregado: mostra quantas pessoas vieram.
          subtitle={(hasMore
            ? [`${users.length} carregados`, cidade]
            : [`${ativosTotal} ${ativosTotal === 1 ? 'ativo' : 'ativos'}`, `${pendentesTotal} ${pendentesTotal === 1 ? 'pendente' : 'pendentes'}`, cidade]
          ).filter(Boolean).join(' · ')}
          large
          onBack={() => router.back()}
          backLabel="Início"
          actionIcon="plus"
          actionLabel="Convidar pessoa"
          onAction={convite}
        />

        <View style={[styles.padded, styles.controls]}>
          <View style={[styles.searchInput, { backgroundColor: theme.sunken }]}>
            <Feather name="search" size={17} color={theme.textSecondary} />
            <TextInput
              style={[TextStyles.body, styles.searchText, { color: theme.text }]}
              value={busca}
              onChangeText={setBusca}
              placeholder="Nome, e-mail ou perfil"
              placeholderTextColor={theme.textSecondary}
              autoCorrect={false}
              autoCapitalize="none"
              accessibilityLabel="Buscar pessoas"
            />
            {busca.length > 0 && (
              <Pressable onPress={() => setBusca('')} style={styles.clearBtn} hitSlop={HitSlop} accessibilityRole="button" accessibilityLabel="Limpar busca">
                <Feather name="x-circle" size={17} color={theme.textSecondary} />
              </Pressable>
            )}
          </View>

          <Segmented<Filtro>
            accessibilityLabel="Situação do acesso"
            options={[
              { value: 'todos', label: 'Todos' },
              { value: 'ativos', label: 'Ativos' },
              { value: 'pendentes', label: pendentesTotal > 0 && !hasMore ? `Pendentes · ${pendentesTotal}` : 'Pendentes' },
            ]}
            value={filtro}
            onChange={setFiltro}
          />
        </View>

        {pendentesTotal > 0 && filtro !== 'pendentes' ? (
          <InsetGroup>
            <InsetRow
              leading={<IconTile icon="user-plus" color="orange" />}
              title={hasMore ? 'Pedidos de acesso pendentes' : `${pendentesTotal} ${pendentesTotal === 1 ? 'pedido de acesso' : 'pedidos de acesso'}`}
              subtitle="Confirme perfil e município antes de liberar."
              onPress={() => setFiltro('pendentes')}
            />
          </InsetGroup>
        ) : null}

        {filtrados.length === 0 ? (
          users.length === 0 && !busca && filtro === 'todos' ? (
            <EmptyState
              icon="users"
              title="Ainda não há pessoas"
              description="Quem entrar por convite de acesso aparece aqui."
            />
          ) : hasMore ? (
            // A busca e o filtro só olham o que já foi carregado: oferece buscar no restante.
            <EmptyState
              icon="users"
              title="Nenhuma pessoa encontrada"
              description={`Ninguém entre os ${users.length} carregados corresponde à busca ou ao filtro. Carregue mais para procurar no restante.`}
              actionLabel={loadingMore ? 'Carregando…' : 'Carregar mais'}
              onAction={loadingMore ? undefined : () => loadUsers(true)}
            />
          ) : (
            <EmptyState
              icon="users"
              title="Nenhuma pessoa"
              description="Ninguém corresponde à busca ou ao filtro escolhido."
              actionLabel="Mostrar todos"
              onAction={() => { setBusca(''); setFiltro('todos'); }}
            />
          )
        ) : (
          <InsetGroup
            header={hasMore ? `${cabecalhoGrupo} · ${filtrados.length} de ${users.length} carregados` : `${cabecalhoGrupo} · ${filtrados.length}`}
            separatorInset={68}
          >
            {filtrados.map((u, index) => (
              <InsetRow
                key={u.uid}
                leading={<Avatar nome={u.name} cor={AVATAR_CORES[index % AVATAR_CORES.length]} />}
                title={u.name || u.email || 'Pessoa sem nome'}
                subtitle={[papel(u.role), u.isApproved ? u.email : pediuEm(u.createdAt)].filter(Boolean).join(' · ')}
                trailing={toggling === u.uid
                  ? <ActivityIndicator size="small" color={theme.primary} />
                  : !u.isApproved ? <Badge label="Pendente" variant="warning" size="sm" /> : undefined}
                subtitleLines={1}
                onPress={() => setSheetUser(u)}
                accessibilityHint="Abre o acesso desta pessoa"
              />
            ))}
            {hasMore ? (
              <InsetRow title={loadingMore ? 'Carregando…' : 'Carregar mais pessoas'} tone="action" chevron={false} disabled={loadingMore} onPress={() => loadUsers(true)} />
            ) : null}
          </InsetGroup>
        )}
        <Text style={[TextStyles.footnote, styles.rodape, { color: theme.textSecondary }]}>
          {'Novas pessoas entram por '}
          <Text style={{ color: theme.primaryText }} onPress={convite} accessibilityRole="link">convite de acesso</Text>
          {'.'}
        </Text>
      </ScrollView>

      {/* Acesso de uma pessoa: perfil, aprovar ou desativar, e senha (só o Master), como antes. */}
      <FormSheet
        visible={Boolean(sheetUser)}
        title="Acesso"
        onCancel={() => setSheetUser(null)}
        onSubmit={() => setSheetUser(null)}
        submitLabel="OK"
      >
        {sheetUser ? (
          <>
            <View style={styles.heroi}>
              <Avatar nome={sheetUser.name} cor={AVATAR_CORES[Math.max(filtrados.findIndex(u => u.uid === sheetUser.uid), 0) % AVATAR_CORES.length]} grande />
              <Text style={[TextStyles.title2, styles.centro, { color: theme.text }]}>{sheetUser.name || 'Pessoa sem nome'}</Text>
              {sheetUser.email ? <Text style={[TextStyles.subhead, styles.centro, { color: theme.textSecondary }]}>{sheetUser.email}</Text> : null}
              <View style={styles.centroBadge}>
                <Badge label={sheetUser.isApproved ? 'Ativo' : 'Pendente'} variant={sheetUser.isApproved ? 'success' : 'warning'} size="sm" />
              </View>
            </View>
            <InsetGroup header="Perfil">
              <InsetRow title="Perfil" value={papel(sheetUser.role)} chevron={false} />
              {sheetUser.municipio ? <InsetRow title="Município" value={sheetUser.municipio} chevron={false} /> : null}
              {!sheetUser.isApproved && sheetUser.createdAt ? <InsetRow title="Pedido" value={pediuEm(sheetUser.createdAt)?.replace(/^pediu /, '')} chevron={false} /> : null}
            </InsetGroup>
            {sheetUser.isApproved ? (
              <InsetGroup footer="A pessoa deixa de entrar no TCS. As vistorias que ela fez continuam no histórico.">
                <InsetRow title="Desativar acesso" tone="danger" chevron={false} disabled={toggling === sheetUser.uid} onPress={() => { const u = sheetUser; depoisDaFolha(() => toggleAprovacao(u)); }} />
              </InsetGroup>
            ) : (
              <View style={styles.padded}>
                <Button label="Aprovar acesso" onPress={() => { const u = sheetUser; depoisDaFolha(() => toggleAprovacao(u)); }} disabled={toggling === sheetUser.uid} />
              </View>
            )}
            {profile?.role === 'master_admin' ? (
              <InsetGroup>
                <InsetRow title="Redefinir senha" tone="action" chevron={false} trailing={<Feather name="key" size={18} color={theme.primaryText} />} onPress={() => { const u = sheetUser; depoisDaFolha(() => handleOpenPasswordModal(u)); }} />
              </InsetGroup>
            ) : (
              <Text style={[TextStyles.footnote, styles.rodape, { color: theme.textSecondary }]}>A redefinição de senha fica com o Master.</Text>
            )}
          </>
        ) : null}
      </FormSheet>

      {/* Redefinir senha (só o Master), com a mesma validação e o mesmo RPC de antes. */}
      <FormSheet
        visible={passModalVisible}
        title="Redefinir senha"
        onCancel={() => { if (!changingPass) setPassModalVisible(false); }}
        onSubmit={() => void handleChangePassword()}
        submitLabel="Salvar"
        submitDisabled={changingPass || !newPassword}
        submitting={changingPass}
      >
        <View style={styles.heroi}>
          <IconTile icon="key" color="gray" size={56} />
          <Text style={[TextStyles.subhead, styles.centro, { color: theme.textSecondary }]}>
            Defina uma nova senha para o acesso de <Text style={{ fontWeight: '700', color: theme.text }}>{passUser?.name}</Text>
          </Text>
        </View>
        <InsetGroup footer="Use ao menos 8 caracteres, com letras e números.">
          <FormField
            variant="settings"
            label="Nova senha"
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Obrigatória"
            secureTextEntry
            autoCapitalize="none"
            autoFocus
            inputStyle={{ textAlign: 'left' }}
          />
        </InsetGroup>
      </FormSheet>

      <ConfirmSheet
        visible={Boolean(accessUser)}
        title={accessUser?.isApproved ? 'Desativar acesso?' : 'Aprovar acesso?'}
        description={accessUser?.isApproved
          ? `${accessUser?.name} deixará de acessar os módulos do TCS.`
          : `${accessUser?.name} terá acesso como ${ROLE_LABELS[accessUser?.role] ?? accessUser?.role} em ${accessUser?.municipio ?? 'seu município'}.`}
        onDismiss={() => setAccessUser(null)}
        actions={[
          { label: accessUser?.isApproved ? 'Desativar acesso' : 'Aprovar acesso', variant: accessUser?.isApproved ? 'danger' : 'primary', onPress: confirmToggleAprovacao },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setAccessUser(null) },
        ]}
      />
    </View>
  );
}

const AVATAR_CORES: TcTileColor[] = ['indigo', 'graphite', 'teal', 'purple', 'blue', 'green', 'pink', 'orange', 'brown'];

function iniciais(nome?: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toLocaleUpperCase('pt-BR');
}

/** "pediu há 2 h", "pediu ontem" ou "pediu 09/12", a partir do createdAt da conta. */
function pediuEm(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const agora = Date.now();
  const horas = Math.floor((agora - d.getTime()) / 3600000);
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  if (d.getTime() >= hoje.getTime()) return horas < 1 ? 'pediu agora' : `pediu há ${horas} h`;
  if (d.getTime() >= hoje.getTime() - 86400000) return 'pediu ontem';
  return `pediu ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
}

function Avatar({ nome, cor, grande }: { nome?: string | null; cor: TcTileColor; grande?: boolean }) {
  const tamanho = grande ? 72 : 40;
  return (
    <View style={{ width: tamanho, height: tamanho, borderRadius: tamanho / 2, backgroundColor: tcTile[cor], alignItems: 'center', justifyContent: 'center' }}>
      <Text style={[grande ? TextStyles.title2 : TextStyles.subhead, { fontWeight: '700', color: '#FFFFFF' }]}>{iniciais(nome)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  padded: { marginHorizontal: 16 },
  controls: { gap: 12 },
  searchInput: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingLeft: 10, minHeight: 36 },
  searchText: { flex: 1, paddingVertical: 7 },
  clearBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingBottom: 80, gap: 20 },
  rodape: { marginHorizontal: 36 },
  heroi: { alignItems: 'center', gap: 6, paddingHorizontal: 24, paddingVertical: 8 },
  centro: { textAlign: 'center' },
  centroBadge: { alignItems: 'center', marginTop: 4 },
});
