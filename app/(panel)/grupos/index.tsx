import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  RefreshControl, Modal,
  Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import {
  GrupoLocal, insertGrupo, getGruposByMunicipio,
  deleteGrupo, getGrupoMemberCount,
} from '../../../utils/database';
import { generateUUID } from '../../../utils/uuid';
import { AppHeader, Button, ConfirmSheet, EmptyState, FormField, IconTile, InsetGroup, InsetRow, LoadingState } from '../../../components/ui';
import { Spacing, SpacingAlias } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';

export default function GruposScreen() {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();

  const [grupos, setGrupos] = useState<(GrupoLocal & { membros: number })[]>([]);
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
      setGrupos(lista.map(g => ({ ...g, membros: getGrupoMemberCount(g.id) })));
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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Grupos de campo"
        subtitle={`${profile?.municipio || 'Município'} · ${grupos.length} grupo${grupos.length !== 1 ? 's' : ''}`}
        onBack={() => router.back()}
        actionIcon="plus"
        actionLabel="Criar grupo"
        onAction={() => { setNomeGrupo(''); setModalVisible(true); }}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 72 }}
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
            onAction={() => { setNomeGrupo(''); setModalVisible(true); }}
          />
        ) : (
          <InsetGroup
            header="Grupos"
            footer="Organize agentes por área, turno ou zona. Grupos ficam salvos neste aparelho."
            separatorInset={58}
          >
            {grupos.map(g => (
              <View key={g.id} style={styles.groupRow}>
                <View style={styles.groupMain}>
                  <InsetRow
                    title={g.nome}
                    subtitle={`${g.membros} membro${g.membros !== 1 ? 's' : ''}`}
                    leading={<IconTile icon="users" />}
                    onPress={() => router.push(`/(panel)/grupos/${g.id}` as any)}
                  />
                </View>
                <TouchableOpacity
                  onPress={() => confirmarExcluir(g)}
                  style={styles.deleteBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Excluir ${g.nome}`}
                >
                  <Feather name="trash-2" size={18} color={theme.error} />
                </TouchableOpacity>
              </View>
            ))}
          </InsetGroup>
        )}
      </ScrollView>

      {/* Modal criar grupo */}
      <Modal visible={modalVisible} animationType={reduzirMovimento ? 'fade' : 'slide'} transparent onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.modalContainer, { backgroundColor: theme.background }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Novo Grupo</Text>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
              >
                <Feather name="x" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>
            <View style={styles.modalContent}>
              <FormField
                label="Nome do grupo"
                required
                placeholder="Ex: Equipe Norte, Plantão A..."
                value={nomeGrupo}
                onChangeText={setNomeGrupo}
                autoFocus
              />
              <Button
                label="Criar grupo"
                onPress={criarGrupo}
                disabled={saving || !nomeGrupo.trim()}
                loading={saving}
                fullWidth
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  scrollContent: { paddingTop: Spacing[4] },
  groupRow: { flexDirection: 'row', alignItems: 'center', paddingRight: Spacing[2] },
  groupMain: { flex: 1 },
  deleteBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  modalContainer: { borderTopLeftRadius: SpacingAlias.radiusXl, borderTopRightRadius: SpacingAlias.radiusXl },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 12, paddingLeft: 20, paddingRight: 8, borderBottomWidth: 1,
  },
  modalTitle: { ...TextStyles.headline },
  closeBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  modalContent: { padding: 20, paddingBottom: 40, gap: Spacing[4] },
});
