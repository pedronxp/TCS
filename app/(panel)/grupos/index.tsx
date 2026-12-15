import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl, Alert } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import {
  GrupoLocal, insertGrupo, getGruposByMunicipio,
  deleteGrupo, getGrupoMemberCount, getMembrosGrupo,
} from '../../../utils/database';
import { generateUUID } from '../../../utils/uuid';
import { ConfirmSheet, EmptyState, FormField, FormSheet, IconTile, InsetGroup, InsetRow, LargeTitle, LoadingState } from '../../../components/ui';
import { Spacing } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';

export default function GruposScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();

  const [grupos, setGrupos] = useState<(GrupoLocal & { membros: number; nomes: string[] })[]>([]);
  const [editando, setEditando] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [modalVisible, setModalVisible] = useState(false);
  const [nomeGrupo, setNomeGrupo] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteCandidate, setDeleteCandidate] = useState<GrupoLocal | null>(null);

  const carregar = (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const municipio = profile?.municipio ?? '';
      const lista = getGruposByMunicipio(municipio);
      setGrupos(lista.map(g => ({ ...g, membros: getGrupoMemberCount(g.id), nomes: getMembrosGrupo(g.id).map(m => m.agente_nome).filter(Boolean) as string[] })));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { carregar(); }, [profile]));

  const criarGrupo = () => {
    if (!nomeGrupo.trim()) return;
    setSaving(true);
    try {
      const grupo: GrupoLocal = {
        id: generateUUID(),
        nome: nomeGrupo.trim(),
        municipio: profile?.municipio ?? '',
        criado_em: new Date().toISOString(),
      };
      insertGrupo(grupo);
      setModalVisible(false);
      setNomeGrupo('');
      carregar();
    } catch {
      Alert.alert('Erro', 'Não foi possível criar o grupo.');
    } finally {
      setSaving(false);
    }
  };

  const confirmarExcluir = (g: GrupoLocal) => {
    setDeleteCandidate(g);
  };

  const excluirGrupo = () => {
    if (!deleteCandidate) return;
    deleteGrupo(deleteCandidate.id);
    setDeleteCandidate(null);
    carregar();
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando grupos de campo..." />
      </View>
    );
  }

  const abrirNovo = () => { setNomeGrupo(''); setModalVisible(true); };
  const resumoMembros = (nomes: string[]) => {
    if (nomes.length === 0) return 'Nenhum integrante ainda';
    if (nomes.length <= 2) return nomes.join(' e ');
    return `${nomes.slice(0, 2).join(', ')} e mais ${nomes.length - 2}`;
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <LargeTitle
        title="Grupos"
        subtitle={`${profile?.municipio || 'Município'} · ${grupos.length} grupo${grupos.length !== 1 ? 's' : ''}`}
        trailing={(
          <View style={styles.barra}>
            <Pressable onPress={() => router.back()} style={styles.voltar} accessibilityRole="button" accessibilityLabel="Voltar para Mais" hitSlop={8}>
              <Feather name="chevron-left" size={24} color={theme.primaryText} />
              <Text style={[TextStyles.body, { color: theme.primaryText }]}>Mais</Text>
            </Pressable>
            {grupos.length > 0 ? (
              <Pressable onPress={() => setEditando(e => !e)} style={styles.acao} accessibilityRole="button" accessibilityLabel={editando ? 'Concluir edição' : 'Editar grupos'} hitSlop={8}>
                <Text style={[TextStyles.body, { color: theme.primaryText }, editando && styles.forte]}>{editando ? 'OK' : 'Editar'}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={abrirNovo} style={styles.acao} accessibilityRole="button" accessibilityLabel="Criar grupo" hitSlop={8}>
              <Feather name="plus" size={24} color={theme.primaryText} />
            </Pressable>
          </View>
        )}
      />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        {grupos.length === 0 ? (
          <EmptyState
            icon="users"
            title="Sem grupos cadastrados"
            description="Crie grupos para organizar agentes por área, turno ou zona de atuação."
            actionLabel="Criar primeiro grupo"
            onAction={abrirNovo}
          />
        ) : (
          <InsetGroup
            header={`Grupos · ${grupos.length}`}
            footer="Organize agentes por área, turno ou zona. O número à direita é a quantidade de integrantes. Grupos ficam salvos neste aparelho."
            separatorInset={58}
          >
            {grupos.map(g => (
              <View key={g.id} style={styles.groupRow}>
                <View style={styles.groupMain}>
                  <InsetRow
                    title={g.nome}
                    subtitle={resumoMembros(g.nomes)}
                    value={editando ? undefined : String(g.membros)}
                    chevron={!editando}
                    leading={<IconTile icon="users" color="indigo" />}
                    accessibilityHint="Abre o grupo"
                    onPress={editando ? undefined : () => router.push(`/(panel)/grupos/${g.id}` as any)}
                  />
                </View>
                {editando ? (
                  <Pressable
                    onPress={() => confirmarExcluir(g)}
                    style={styles.deleteBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Excluir ${g.nome}`}
                  >
                    <Feather name="minus-circle" size={22} color={theme.error} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </InsetGroup>
        )}
      </ScrollView>

      <FormSheet
        visible={modalVisible}
        title="Novo grupo"
        onCancel={() => setModalVisible(false)}
        onSubmit={criarGrupo}
        submitLabel="Criar"
        submitDisabled={saving || !nomeGrupo.trim()}
        submitting={saving}
        footer="O grupo fica salvo neste aparelho."
      >
        <FormField
          label="Nome do grupo"
          required
          placeholder="Ex: Equipe Norte, Plantão A..."
          value={nomeGrupo}
          onChangeText={setNomeGrupo}
          autoFocus
        />
      </FormSheet>
      <ConfirmSheet
        visible={Boolean(deleteCandidate)}
        title="Excluir grupo?"
        description={`Os membros serão removidos de “${deleteCandidate?.nome || ''}”.`}
        onDismiss={() => setDeleteCandidate(null)}
        actions={[
          { label: 'Excluir grupo', variant: 'danger', onPress: excluirGrupo },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setDeleteCandidate(null) },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingTop: Spacing[2] },
  barra: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  voltar: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginLeft: -8, marginRight: 'auto' },
  acao: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  forte: { fontWeight: '600' },
  groupRow: { flexDirection: 'row', alignItems: 'center', paddingRight: Spacing[2] },
  groupMain: { flex: 1 },
  deleteBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
});
