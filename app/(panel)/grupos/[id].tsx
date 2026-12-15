import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Alert } from 'react-native';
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
import { AppHeader, EmptyState, IconTile, InsetGroup, InsetRow, LoadingState, OptionSheet } from '../../../components/ui';
import { tcTile } from '../../../constants/tokens';
import { Spacing } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';

interface AgentUser { uid: string; name: string; }

const CORES_AVATAR = [tcTile.indigo, tcTile.teal, tcTile.green, tcTile.purple, tcTile.gray];

function iniciais(nome?: string): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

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
  const [editando, setEditando] = useState(false);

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

  const abrirPicker = () => { setShowPicker(true); carregarAgentesDisponiveis(); };
  const n = membros.length;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title={grupo?.nome ?? 'Grupo de campo'}
        onBack={() => router.back()}
        backLabel="Grupos"
        {...(n > 0 ? {
          actionIcon: editando ? 'check' as const : 'edit-2' as const,
          actionLabel: editando ? 'Concluir edição' : 'Editar integrantes',
          onAction: () => setEditando(e => !e),
        } : {})}
        style={{ paddingTop: insets.top }}
      />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.hero}>
          <IconTile icon="users" color="indigo" size={64} />
          <Text style={[TextStyles.title2, styles.heroTitulo, { color: theme.text }]} accessibilityRole="header">{grupo?.nome ?? 'Grupo de campo'}</Text>
          <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`Grupo de campo · ${n} membro${n !== 1 ? 's' : ''}`}</Text>
        </View>

        {n === 0 ? (
          <EmptyState
            icon="user-plus"
            title="Nenhum integrante"
            description="Adicione agentes para começar a organizar esta equipe de campo."
            actionLabel="Adicionar agente"
            onAction={abrirPicker}
          />
        ) : (
          <>
            <InsetGroup header={`Integrantes · ${n}`} separatorInset={68}>
              {membros.map((m, i) => (
                <View key={m.agente_uid} style={styles.membroRow}>
                  <View style={[styles.avatar, { backgroundColor: CORES_AVATAR[i % CORES_AVATAR.length] }]}>
                    <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>{iniciais(m.agente_nome)}</Text>
                  </View>
                  <View style={styles.membroCopy}>
                    <Text style={[TextStyles.body, { color: theme.text }]} numberOfLines={1}>{m.agente_nome}</Text>
                    <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>Agente</Text>
                  </View>
                  {editando ? (
                    <Pressable
                      onPress={() => confirmarRemover(m)}
                      style={styles.removeBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Remover ${m.agente_nome}`}
                    >
                      <Feather name="minus-circle" size={22} color={theme.error} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </InsetGroup>
            <InsetGroup footer="Agentes vinculados a este grupo operacional. Remover do grupo não remove o agente da equipe.">
              <InsetRow
                title="Adicionar agente"
                tone="action"
                chevron={false}
                leading={<Feather name="plus-circle" size={22} color={theme.primaryText} />}
                onPress={abrirPicker}
              />
            </InsetGroup>
          </>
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
  scrollContent: { paddingTop: Spacing[2], paddingBottom: 100, gap: Spacing[5] },
  hero: { alignItems: 'center', gap: 4, paddingHorizontal: 20 },
  heroTitulo: { fontWeight: '700', marginTop: 8 },
  membroRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 8, minHeight: 60 },
  avatar: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  avatarText: { ...TextStyles.subhead, fontWeight: '600', color: '#FFFFFF' },
  membroCopy: { flex: 1, gap: 1, paddingVertical: 8 },
  removeBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
});
