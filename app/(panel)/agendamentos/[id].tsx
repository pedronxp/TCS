import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Alert
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { supabase } from '../../../utils/supabase';
import {
  getAgendamentoById,
  updateAgendamentoStatus,
  markAgendamentoSincronizado,
  deleteAgendamentoWithTombstone,
} from '../../../utils/database';
import { AgendamentoLocal } from '../../../types/agendamento';
import { ActionMenu, AppHeader, Badge, Button, EmptyState, IconTile, InsetGroup, InsetRow, LoadingState, StateBanner } from '../../../components/ui';
import { Spacing } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';
import { tcTile } from '../../../constants/tokens';

const STATUS_LABELS = {
  pendente: 'Pendente',
  concluido: 'Concluída',
  cancelado: 'Cancelada',
  deletado: 'Deletado',
};

function formatDataSimples(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function AgendamentoDetalheScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const { isOnlineReal: isConnected } = useConnectivity();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [agendamento, setAgendamento] = useState<AgendamentoLocal | null>(null);
  const [loading, setLoading] = useState(true);
  const [menuAberto, setMenuAberto] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const canAct = profile?.role === 'supervisor' || profile?.role === 'admin' || ['master_admin', 'owner'].includes(profile?.role || '');

  const carregar = useCallback(() => {
    if (!id) return;
    setLoading(true);
    try {
      // Tenta buscar do SQLite local
      const local = getAgendamentoById(id);
      if (local) {
        setAgendamento(local);
        setLoading(false);
        return;
      }
      // Se não tem localmente e está online, busca do Supabase
      if (isConnected) {
        supabase
          .from('agendamentos')
          .select('*')
          .eq('id', id)
          .single()
          .then(({ data, error }) => {
            if (!error && data) {
              const mapped: AgendamentoLocal = {
                id: data.id,
                titulo: data.titulo,
                endereco: data.endereco,
                municipio: data.municipio,
                data_agendada: data.data_agendada,
                criado_por_uid: data.criado_por_uid,
                criado_por_nome: data.criado_por_nome,
                agente_uid: data.agente_uid,
                agente_nome: data.agente_nome,
                lat: data.lat,
                lng: data.lng,
                observacoes: data.observacoes,
                status: data.status,
                origem: data.origem === 'web' ? 'web' : 'app',
                criado_em: data.criado_em,
                sincronizado: 1,
              };
              setAgendamento(mapped);
            }
            setLoading(false);
          });
      } else {
        setLoading(false);
      }
    } catch {
      setLoading(false);
    }
  }, [id, isConnected]);

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  const executarAcao = async (novoStatus: 'concluido' | 'cancelado') => {
    if (!agendamento || !id) return;

    const label = novoStatus === 'concluido' ? 'concluído' : 'cancelado';
    Alert.alert(
      `Confirmar ação`,
      `Deseja marcar este agendamento como ${label}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Confirmar',
          style: novoStatus === 'cancelado' ? 'destructive' : 'default',
          onPress: async () => {
            setActionLoading(true);
            try {
              // 1. Atualiza localmente
              updateAgendamentoStatus(id, novoStatus);

              // 2. Sincroniza com Supabase se online
              if (isConnected) {
                const { error } = await supabase.rpc('transition_operational_appointment', {
                  p_id: id,
                  p_status: novoStatus,
                  p_inspection_id: null,
                });
                if (!error) {
                  markAgendamentoSincronizado(id);
                }
              }

              // 3. Atualiza estado local
              setAgendamento(prev => prev ? { ...prev, status: novoStatus } : null);
            } catch {
              Alert.alert('Erro', 'Não foi possível atualizar o status. Tente novamente.');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  const excluirAgendamento = () => {
    Alert.alert(
      'Excluir agendamento?',
      'Esta ação não pode ser desfeita. O agendamento será removido permanentemente.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            setActionLoading(true);
            try {
              if (isConnected) {
                // Online: deletar diretamente no Supabase e remover local
                const { error } = await supabase.rpc('delete_operational_appointment', { p_id: id });
                if (error) throw error;
                // Remover registro local após confirmação remota
                const { deleteAgendamento } = require('../../../utils/database');
                deleteAgendamento(id as string);
              } else {
                // Offline: tombstone — SyncService fará o delete remoto ao reconectar
                deleteAgendamentoWithTombstone(id as string);
              }
              router.back();
            } catch {
              Alert.alert('Erro', 'Não foi possível excluir o agendamento.');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando agendamento..." />
      </View>
    );
  }

  if (!agendamento) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <AppHeader title="Agendamento" onBack={() => router.back()} style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 72 }} />
        <EmptyState
          icon="calendar"
          title="Agendamento não encontrado"
          description="A tarefa pode ter sido removida ou ainda não estar disponível offline."
          actionLabel="Voltar"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const statusVariant = agendamento.status === 'concluido' ? 'success' : agendamento.status === 'cancelado' ? 'error' : agendamento.status === 'pendente' ? 'warning' : 'neutral';
  const isPendente = agendamento.status === 'pendente';
  const quando = new Date(agendamento.data_agendada);
  const hora = quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const temGps = agendamento.lat != null && agendamento.lng != null;
  const criadoEm = agendamento.criado_em ? new Date(agendamento.criado_em) : null;
  const podeIniciar = profile?.role === 'agent' && agendamento.agente_uid === profile.uid && isPendente;

  const avatar = (nome: string | undefined, cor: string) => (
    <View style={[styles.avatar, { backgroundColor: cor }]}>
      <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>{iniciais(nome)}</Text>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Tarefa"
        subtitle={`${quando.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} · ${hora}`}
        onBack={() => router.back()}
        backLabel="Agenda"
        {...(canAct ? { actionIcon: 'more-horizontal' as const, actionLabel: 'Mais ações da tarefa', onAction: () => setMenuAberto(true) } : {})}
        style={{ paddingTop: insets.top }}
      />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.head}>
          <View style={styles.badges}>
            <Badge label={STATUS_LABELS[agendamento.status] ?? agendamento.status} variant={statusVariant} size="sm" />
            {agendamento.origem === 'web' ? <Badge label="Feito na web" variant="neutral" size="sm" /> : null}
          </View>
          <Text style={[TextStyles.title2, styles.titulo, { color: theme.text }]} selectable accessibilityRole="header">
            {agendamento.titulo}
          </Text>
          <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
            {`${capitalizar(quando.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))} · ${hora}`}
          </Text>
        </View>

        {!agendamento.sincronizado && (
          <View style={styles.banner}><StateBanner
            variant="warning"
            title="Pendente de sincronização"
            description="As alterações estão salvas neste aparelho e serão enviadas quando houver conexão."
          /></View>
        )}

        <InsetGroup header="Quando" separatorInset={58} style={styles.group}>
          <InsetRow
            title="Data"
            value={capitalizar(quando.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }))}
            leading={<IconTile icon="calendar" color="red" />}
          />
          <InsetRow title="Hora" value={hora} leading={<IconTile icon="clock" />} />
        </InsetGroup>

        <InsetGroup header="Local" separatorInset={58} style={styles.group}>
          <InsetRow
            title={agendamento.endereco || 'Endereço não informado'}
            subtitle={agendamento.municipio || undefined}
            leading={<IconTile icon="map-pin" color="green" />}
          />
          {temGps ? (
            <InsetRow
              title="GPS"
              value={`${Number(agendamento.lat).toFixed(5)}, ${Number(agendamento.lng).toFixed(5)}`}
              leading={<IconTile icon="navigation" color="teal" />}
            />
          ) : null}
        </InsetGroup>

        <InsetGroup header="Pessoas" separatorInset={64} style={styles.group}>
          {agendamento.agente_nome ? (
            <InsetRow title={agendamento.agente_nome} subtitle="Agente atribuído" leading={avatar(agendamento.agente_nome, tcTile.indigo)} />
          ) : (
            <InsetRow title="Sem agente atribuído" subtitle="A tarefa ainda não tem agente" leading={<IconTile icon="user-x" color="orange" />} />
          )}
          <InsetRow
            title={agendamento.criado_por_nome ?? 'Autor não informado'}
            subtitle={criadoEm
              ? `Criou em ${criadoEm.toLocaleDateString('pt-BR')} às ${criadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
              : 'Criou a tarefa'}
            leading={avatar(agendamento.criado_por_nome, tcTile.teal)}
          />
        </InsetGroup>

        {agendamento.observacoes ? (
          <InsetGroup header="Observações" style={styles.group}>
            <View style={styles.notes}>
              <Text style={[TextStyles.body, { color: theme.text }]} selectable>{agendamento.observacoes}</Text>
            </View>
          </InsetGroup>
        ) : null}

        {/* Status final */}
        {!isPendente && (
          <View style={styles.banner}><StateBanner
            variant={agendamento.status === 'concluido' ? 'success' : 'danger'}
            title={`Tarefa ${STATUS_LABELS[agendamento.status]?.toLowerCase()}`}
            description="Este status está registrado no histórico operacional."
          /></View>
        )}
      </ScrollView>

      {/* Ação principal fixa no rodapé, como na prancha. Quem pode agir não muda. */}
      {(canAct && isPendente) || podeIniciar ? (
        <View style={[styles.rodape, { paddingBottom: Math.max(insets.bottom, 12), borderTopColor: theme.divider, backgroundColor: theme.background }]}>
          {canAct && isPendente ? (
            <Button label="Concluir tarefa" onPress={() => executarAcao('concluido')} loading={actionLoading} fullWidth size="lg" />
          ) : null}
          {podeIniciar ? (
            <Button
              label="Iniciar vistoria"
              variant={canAct && isPendente ? 'secondary' : 'primary'}
              onPress={() => router.push({
                pathname: '/(panel)/inspecoes/dados-iniciais',
                params: {
                  agendamentoId: agendamento.id,
                  ruaPreenchida: agendamento.endereco ?? '',
                  latPreenchida: agendamento.lat?.toString() ?? '',
                  lngPreenchida: agendamento.lng?.toString() ?? '',
                  municipioPreenchido: agendamento.municipio ?? '',
                },
              })}
              iconLeft={<Feather name="clipboard" size={18} color={canAct && isPendente ? theme.primary : theme.onPrimary} />}
              fullWidth
              size="lg"
            />
          ) : null}
        </View>
      ) : null}

      <ActionMenu
        visible={menuAberto}
        title={agendamento.titulo}
        onDismiss={() => setMenuAberto(false)}
        actions={[
          ...(isPendente ? [{ key: 'cancelar', label: 'Cancelar tarefa', icon: 'x-circle' as const, destructive: true, disabled: actionLoading, onPress: () => { setMenuAberto(false); executarAcao('cancelado'); } }] : []),
          { key: 'excluir', label: 'Excluir agendamento', icon: 'trash-2' as const, destructive: true, disabled: actionLoading, onPress: () => { setMenuAberto(false); excluirAgendamento(); } },
        ]}
      />
    </View>
  );
}

function iniciais(nome?: string): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

function capitalizar(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const styles = StyleSheet.create({
  group: {},
  container: { flex: 1 },
  scrollContent: { paddingTop: Spacing[3], paddingBottom: Spacing[8], gap: Spacing[5] },
  head: { paddingHorizontal: 20, gap: 6 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  titulo: { fontWeight: '700' },
  banner: { marginHorizontal: 16 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...TextStyles.subhead, fontWeight: '600', color: '#FFFFFF' },
  notes: { paddingHorizontal: 16, paddingVertical: 12 },
  rodape: { paddingHorizontal: 16, paddingTop: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
});
