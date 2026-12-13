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
import { AppHeader, Badge, Button, Card, EmptyState, IconTile, InsetGroup, InsetRow, LoadingState, StateBanner } from '../../../components/ui';
import { Spacing } from '../../../constants/Spacing';

const STATUS_LABELS = {
  pendente: 'Pendente',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
  deletado: 'Deletado',
};

function formatDataExtensa(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Detalhe da tarefa"
        subtitle={formatDataSimples(agendamento.data_agendada)}
        onBack={() => router.back()}
        {...(canAct ? { actionIcon: 'trash-2' as const, actionLabel: 'Excluir agendamento', onAction: excluirAgendamento } : {})}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 72 }}
      />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Título + badge de status */}
        <View style={styles.titleRow}>
          <Text style={[styles.titulo, { color: theme.text }]} selectable>
            {agendamento.titulo}
          </Text>
          <Badge label={STATUS_LABELS[agendamento.status] ?? agendamento.status} variant={statusVariant} showDot />
          {agendamento.origem === 'web' && <Badge label="Feito na web" variant="info" size="sm" />}
        </View>

        <InsetGroup separatorInset={58} style={styles.group}>
          <InsetRow title="Data e hora agendada" subtitle={formatDataExtensa(agendamento.data_agendada)} leading={<IconTile icon="clock" />} />
          <InsetRow title="Localização" subtitle={agendamento.endereco || 'Endereço não informado'} leading={<IconTile icon="map-pin" color="green" />} />
          <InsetRow title="Município" value={agendamento.municipio} leading={<IconTile icon="map" color="teal" />} />
          <InsetRow title="Agente atribuído" subtitle={agendamento.agente_nome || 'Sem agente atribuído'} leading={<IconTile icon="user" color="indigo" />} />
        </InsetGroup>

        {/* Observações */}
        {agendamento.observacoes ? (
          <Card>
            <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>Observações</Text>
            <Text style={[styles.infoValue, { color: theme.text }]} selectable>{agendamento.observacoes}</Text>
          </Card>
        ) : null}

        <InsetGroup separatorInset={58} style={styles.group}>
          <InsetRow
            title="Criado por"
            subtitle={[agendamento.criado_por_nome ?? 'Desconhecido', agendamento.criado_em ? formatDataSimples(agendamento.criado_em) : ''].filter(Boolean).join('\n')}
            leading={<IconTile icon="edit-3" color="gray" />}
          />
        </InsetGroup>

        {/* Indicador offline */}
        {!agendamento.sincronizado && (
          <StateBanner
            variant="warning"
            title="Pendente de sincronização"
            description="As alterações estão salvas neste aparelho e serão enviadas quando houver conexão."
          />
        )}

        {/* Botões de ação — apenas para supervisor/admin/master */}
        {canAct && isPendente && (
          <View style={styles.actionsRow}>
            <Button
              label="Concluir"
              onPress={() => executarAcao('concluido')}
              loading={actionLoading}
              iconLeft={<Feather name="check-circle" size={18} color={theme.onPrimary} />}
              style={styles.actionButton}
            />
            <Button
              label="Cancelar"
              variant="danger"
              onPress={() => executarAcao('cancelado')}
              disabled={actionLoading}
              iconLeft={<Feather name="x-circle" size={18} color={theme.onPrimary} />}
              style={styles.actionButton}
            />
          </View>
        )}

        {/* Iniciar Vistoria — para o agente atribuído */}
        {profile?.role === 'agent' && agendamento.agente_uid === profile.uid && isPendente && (
          <Button
            label="Iniciar vistoria"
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
            iconLeft={<Feather name="clipboard" size={18} color={theme.onPrimary} />}
            fullWidth
          />
        )}

        {/* Status final */}
        {!isPendente && (
          <StateBanner
            variant={agendamento.status === 'concluido' ? 'success' : 'danger'}
            title={`Agendamento ${STATUS_LABELS[agendamento.status]?.toLowerCase()}`}
            description="Este status está registrado no histórico operacional."
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginHorizontal: 0 },
  container: { flex: 1 },
  scrollContent: { padding: Spacing[4], paddingBottom: Spacing[8], gap: Spacing[3] },

  titleRow: { marginBottom: 20, gap: 10 },
  titulo: { fontSize: 22, fontWeight: '800', lineHeight: 30 },

  infoLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  infoValue: { fontSize: 15, fontWeight: '600', lineHeight: 22 },


  actionsRow: { gap: 10, marginTop: 8 },
  actionButton: { width: '100%' },



});
