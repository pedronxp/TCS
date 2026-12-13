import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Alert,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import {
  GrupoLocal, GrupoMembro,
  getMembrosGrupo, addMembroGrupo, removeMembroGrupo, getGruposByMunicipio,
} from '../../../utils/database';
import { AppHeader, EmptyState, InsetGroup, InsetRow, LoadingState, OptionSheet } from '../../../components/ui';
import { Spacing } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';

interface AgentUser { uid: string; name: string; }

export default function GrupoDetalheScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();

  const [grupo, setGrupo] = useState<GrupoLocal | null>(null);
  const [membros, setMembros] = useState<GrupoMembro[]>([]);
  const [agentesDisponiveis, setAgentesDisponiveis] = useState<AgentUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingAgentes, setLoadingAgentes] = useState(false);
  const [showPicker, setShowPicker] = useState(false);

  const carregar = useCallback(() => {
    setLoading(true);
    try {
      const grupos = getGruposByMunicipio(profile?.municipio ?? '');
      const g = grupos.find(x => x.id === id);
      if (g) setGrupo(g);
      setMembros(getMembrosGrupo(id as string));
    } finally {
      setLoading(false);
    }
  }, [id, profile]);

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  const carregarAgentesDisponiveis = async () => {
    setLoadingAgentes(true);
    try {
      const { data } = await supabase.rpc('list_operational_users', {
        p_role: 'agent', p_municipio: null, p_include_unapproved: false, p_offset: 0, p_limit: 500,
      });
      if (data) {
        const uidsJaMembros = new Set(membros.map(m => m.agente_uid));
        setAgentesDisponiveis((data as AgentUser[]).filter(a => !uidsJaMembros.has(a.uid)));
      }
    } finally {
      setLoadingAgentes(false);
    }
  };

  const adicionarMembro = (agente: AgentUser) => {
    addMembroGrupo({ grupo_id: id as string, agente_uid: agente.uid, agente_nome: agente.name });
    setShowPicker(false);
    carregar();
  };

  const confirmarRemover = (m: GrupoMembro) => {
    Alert.alert(
      'Remover membro',
      `Remover ${m.agente_nome} do grupo?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover', style: 'destructive',
          onPress: () => { removeMembroGrupo(id as string, m.agente_uid); carregar(); },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando integrantes do grupo..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title={grupo?.nome ?? 'Grupo de campo'}
        subtitle={`${membros.length} membro${membros.length !== 1 ? 's' : ''}`}
        onBack={() => router.back()}
        actionIcon="user-plus"
        actionLabel="Adicionar agente"
        onAction={() => { setShowPicker(true); carregarAgentesDisponiveis(); }}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 72 }}
      />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {membros.length === 0 ? (
          <EmptyState
            icon="user-plus"
            title="Nenhum integrante"
            description="Adicione agentes para começar a organizar esta equipe de campo."
            actionLabel="Adicionar agente"
            onAction={() => { setShowPicker(true); carregarAgentesDisponiveis(); }}
          />
        ) : (
          <InsetGroup
            header="Integrantes"
            footer="Agentes vinculados a este grupo operacional. Remover do grupo não remove o agente da equipe."
            separatorInset={68}
          >
            {membros.map(m => (
              <View key={m.agente_uid} style={styles.membroRow}>
                <View style={[styles.avatar, { backgroundColor: theme.primarySubtle }]}>
                  <Text style={[styles.avatarText, { color: theme.primaryText }]}>
                    {m.agente_nome[0]?.toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.membroNome, { color: theme.text }]}>{m.agente_nome}</Text>
                <TouchableOpacity
                  onPress={() => confirmarRemover(m)}
                  style={styles.removeBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Remover ${m.agente_nome}`}
                >
                  <Feather name="x" size={18} color={theme.error} />
                </TouchableOpacity>
              </View>
            ))}
            <InsetRow
              title="Adicionar agente"
              tone="action"
              onPress={() => { setShowPicker(true); carregarAgentesDisponiveis(); }}
            />
          </InsetGroup>
        )}
      </ScrollView>

      {/* Picker de agentes */}
      <OptionSheet
        visible={showPicker}
        title="Adicionar Agente"
        description={
          loadingAgentes ? 'Buscando agentes disponíveis...'
            : agentesDisponiveis.length === 0 ? 'Todos os agentes já são membros.'
            : undefined
        }
        options={loadingAgentes ? [] : agentesDisponiveis.map(a => ({ key: a.uid, title: a.name, icon: 'user-plus' as const }))}
        onSelect={uid => {
          const agente = agentesDisponiveis.find(a => a.uid === uid);
          if (agente) adicionarMembro(agente);
        }}
        onDismiss={() => setShowPicker(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingTop: Spacing[4], paddingBottom: 100 },
  membroRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 8, minHeight: 60 },
  avatar: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  avatarText: { ...TextStyles.headline },
  membroNome: { flex: 1, ...TextStyles.body },
  removeBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
});
