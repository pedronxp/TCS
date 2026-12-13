import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Modal, TextInput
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
import { AppHeader, Badge, Button, ConfirmSheet, FormField, IconTile, InsetGroup, InsetRow, MetricCard, Segmented, StateBanner } from '../../../components/ui';
import { TextStyles } from '../../../constants/Typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const ROLE_LABELS: Record<string, string> = {
  agent: 'Agente', supervisor: 'Supervisor',
  admin: 'Admin', master_admin: 'Master',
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

  const filtrados = users.filter(u => {
    const matchFiltro =
      filtro === 'todos' ||
      (filtro === 'ativos' && u.isApproved) ||
      (filtro === 'pendentes' && !u.isApproved);
    const matchBusca = !busca ||
      u.name?.toLowerCase().includes(busca.toLowerCase()) ||
      u.email?.toLowerCase().includes(busca.toLowerCase()) ||
      u.municipio?.toLowerCase().includes(busca.toLowerCase());
    return matchFiltro && matchBusca;
  });
  const ativosTotal = users.filter(u => u.isApproved).length;
  const pendentesTotal = users.length - ativosTotal;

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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Acessos da equipe"
          subtitle={`${filtrados.length} de ${users.length} pessoas`}
          onBack={() => router.back()}
        />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={[styles.padded, styles.metricsRow]}>
          <MetricCard value={ativosTotal} label="Acessos ativos" tone="success" style={styles.metric} />
          <MetricCard value={pendentesTotal} label="Aguardando análise" tone="warning" style={styles.metric} />
        </View>

        {pendentesTotal > 0 ? (
          <View style={styles.padded}>
            <StateBanner
              title={`${pendentesTotal} ${pendentesTotal === 1 ? 'acesso pendente' : 'acessos pendentes'}`}
              description="Confirme o perfil e o município antes de liberar cada conta."
              variant="warning"
              actionLabel="Ver"
              onAction={() => setFiltro('pendentes')}
            />
          </View>
        ) : null}

        <View style={[styles.padded, styles.controls]}>
          <View style={[styles.searchInput, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Feather name="search" size={18} color={theme.textSecondary} />
            <TextInput
              style={[styles.searchText, { color: theme.text }]}
              value={busca}
              onChangeText={setBusca}
              placeholder="Buscar por nome, email ou cidade..."
              placeholderTextColor={theme.textSecondary}
              autoCorrect={false}
              autoCapitalize="none"
            />
            {busca.length > 0 && (
              <TouchableOpacity
                onPress={() => setBusca('')}
                style={styles.clearBtn}
                accessibilityRole="button"
                accessibilityLabel="Limpar busca"
              >
                <Feather name="x-circle" size={18} color={theme.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          <Segmented<Filtro>
            accessibilityLabel="Situação do acesso"
            options={[
              { value: 'todos', label: 'Todos' },
              { value: 'ativos', label: 'Ativos' },
              { value: 'pendentes', label: 'Pendentes' },
            ]}
            value={filtro}
            onChange={setFiltro}
            style={styles.segmented}
          />
        </View>
        {filtrados.length === 0 ? (
          <EmptyState
            icon="users"
            title="Nenhum usuário"
            description="Não foram encontrados usuários com os filtros selecionados."
          />
        ) : (
          <>
            {filtrados.map(u => {
              const roleVariant = u.role === 'agent' ? 'agente' : u.role;
              return (
                <InsetGroup key={u.uid}>
                  <InsetRow
                    title={u.name ?? ''}
                    subtitle={u.email}
                    leading={<IconTile icon={u.isApproved ? 'user-check' : 'user-plus'} color={u.isApproved ? 'blue' : 'orange'} size={44} />}
                  />
                  <View style={styles.badgeRow}>
                    <Badge label={ROLE_LABELS[u.role] || u.role} variant={roleVariant} size="sm" />
                    {u.municipio ? (
                      <Badge label={u.municipio} variant="neutral" size="sm" />
                    ) : null}
                    <Badge
                      label={u.isApproved ? 'Acesso liberado' : 'Aguardando aprovação'}
                      variant={u.isApproved ? 'success' : 'warning'}
                      size="sm"
                    />
                  </View>
                  <InsetRow
                    title={u.isApproved ? 'Bloquear acesso' : 'Aprovar acesso'}
                    tone={u.isApproved ? 'danger' : 'action'}
                    disabled={toggling === u.uid}
                    onPress={() => toggleAprovacao(u)}
                    trailing={toggling === u.uid ? <ActivityIndicator size="small" color={theme.primary} /> : null}
                  />
                  {profile?.role === 'master_admin' && (
                    <InsetRow
                      title="Redefinir Senha"
                      tone="action"
                      onPress={() => handleOpenPasswordModal(u)}
                      trailing={<Feather name="key" size={18} color={theme.primary} />}
                    />
                  )}
                </InsetGroup>
              );
            })}
            {hasMore && (
              <Button
                label="Carregar mais usuários"
                variant="secondary"
                loading={loadingMore}
                disabled={loadingMore}
                onPress={() => loadUsers(true)}
                style={styles.padded}
              />
            )}
          </>
        )}
      </ScrollView>

      {/* Modal Redefinir Senha */}
      <Modal
        visible={passModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPassModalVisible(false)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <View style={styles.modalHeader}>
              <IconTile icon="key" color="gray" size={64} style={styles.modalIcon} />
              <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.text }]}>Redefinir Senha</Text>
              <Text style={[styles.modalDesc, { color: theme.textSecondary }]}>
                Defina uma nova senha para o acesso de <Text style={{fontWeight: '700'}}>{passUser?.name}</Text>
              </Text>
            </View>

            <FormField
              label="Nova senha"
              required
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Digite a nova senha"
              helperText="Use ao menos 8 caracteres, com letras e números."
              secureTextEntry
              autoCapitalize="none"
              autoFocus
            />

            <View style={styles.modalActions}>
              <Button
                label="Cancelar"
                variant="ghost"
                onPress={() => setPassModalVisible(false)}
                disabled={changingPass}
                style={styles.modalBtn}
              />
              <Button
                label="Salvar senha"
                variant="primary"
                onPress={handleChangePassword}
                disabled={changingPass}
                loading={changingPass}
                style={styles.modalBtn}
              />
            </View>
          </View>
        </View>
      </Modal>
      <ConfirmSheet
        visible={Boolean(accessUser)}
        title={accessUser?.isApproved ? 'Bloquear acesso?' : 'Aprovar acesso?'}
        description={accessUser?.isApproved
          ? `${accessUser?.name} deixará de acessar os módulos do TCS.`
          : `${accessUser?.name} terá acesso como ${ROLE_LABELS[accessUser?.role] ?? accessUser?.role} em ${accessUser?.municipio ?? 'seu município'}.`}
        onDismiss={() => setAccessUser(null)}
        actions={[
          { label: accessUser?.isApproved ? 'Bloquear acesso' : 'Aprovar acesso', variant: accessUser?.isApproved ? 'danger' : 'primary', onPress: confirmToggleAprovacao },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setAccessUser(null) },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  padded: { marginHorizontal: 16 },
  metricsRow: { flexDirection: 'row', gap: 12 },
  metric: { flex: 1 },
  controls: { gap: 12 },
  searchInput: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 12, borderWidth: 1, paddingLeft: 14, minHeight: 48,
  },
  searchText: { flex: 1, fontSize: 17 },
  clearBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  segmented: { minHeight: 48 },
  scrollContent: { paddingTop: 16, paddingBottom: 80, gap: 18 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },

  // Modal
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  modalContent: { width: '85%', maxWidth: 400, borderRadius: 24, borderWidth: 1, padding: 24, elevation: 4 },
  modalHeader: { alignItems: 'center', marginBottom: 20 },
  modalIcon: { marginBottom: 16 },
  modalTitle: { ...TextStyles.title3, marginBottom: 6 },
  modalDesc: { ...TextStyles.subhead, textAlign: 'center', paddingHorizontal: 10 },
  modalActions: { flexDirection: 'row', gap: 12, marginTop: 24 },
  modalBtn: { flex: 1 },
});
