import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  Alert, RefreshControl, Pressable
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { registrarAuditoria } from '../../../utils/auditLogger';
import { LoadingState } from '../../../components/ui/LoadingState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ActionMenu, AppHeader, Badge, ConfirmSheet, FormField, FormSheet, IconTile, InsetGroup, MetricCard } from '../../../components/ui';
import { Spacing } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';

export default function FormEditorScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [formularios, setFormularios] = useState<any[]>([]);
  const [criando, setCriando] = useState(false);
  const [novoTitulo, setNovoTitulo] = useState('');
  const [novaDescricao, setNovaDescricao] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [menuForm, setMenuForm] = useState<any | null>(null);
  const [confirmar, setConfirmar] = useState<{ tipo: 'publicar' | 'duplicar' | 'excluir'; form: any } | null>(null);
  const publicados = formularios.filter(f => f.status === 'publicado').length;
  const rascunhos = formularios.length - publicados;

  const carregar = async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setErro(null);
    try {
      let query = supabase
        .from('formularios')
        .select('id, titulo, descricao, versao, status, criadoEm, atualizadoEm, ativo')
        .order('atualizadoEm', { ascending: false });

      if (profile?.role !== 'master_admin' && profile?.municipio) {
        query = query.eq('municipio', profile.municipio);
      }

      const { data } = await query;
      setFormularios(data || []);
    } catch (e) {
      logger.error('form', 'Erro form editor', { erro: String(e) });
      setErro('Ocorreu um erro ao carregar os formulários.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { carregar(); }, []));

  const criarFormulario = async () => {
    if (!novoTitulo.trim()) {
      Alert.alert('Atenção', 'Informe o título do formulário.');
      return;
    }
    setSalvando(true);
    try {
      const { error } = await supabase.rpc('create_operational_form', {
        p_titulo: novoTitulo.trim(),
        p_descricao: novaDescricao.trim() || null,
      });
      if (error) throw error;
      setNovoTitulo('');
      setNovaDescricao('');
      setShowCreate(false);
      carregar();
      registrarAuditoria({
        acao: 'formulario_criado',
        adminUid: profile?.uid ?? '',
        adminNome: profile?.name ?? '',
        municipio: profile?.municipio ?? '',
        organizationId: profile?.organizationId ?? null,
        alvoNome: novoTitulo.trim(),
      });
      Alert.alert('Criado!', 'Formulário criado como rascunho. Adicione perguntas na edição.');
    } catch (e: any) {
      Alert.alert('Erro', 'Não foi possível criar o formulário. Tente novamente.');
    } finally {
      setSalvando(false);
    }
  };

  const executarStatus = async (form: any) => {
    const novoAtivo = form.status !== 'publicado';
    try {
      const { error } = await supabase.rpc('set_operational_form_publication', {
        p_id: form.id,
        p_publicado: novoAtivo,
      });
      if (error) throw error;
      registrarAuditoria({
        acao: novoAtivo ? 'formulario_publicado' : 'formulario_despublicado',
        adminUid: profile?.uid ?? '',
        adminNome: profile?.name ?? '',
        municipio: profile?.municipio ?? '',
        organizationId: profile?.organizationId ?? null,
        alvoId: form.id,
        alvoNome: form.titulo,
      });
      carregar();
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível atualizar o status.');
    }
  };

  const executarDuplicar = async (form: any) => {
    try {
      const { error } = await supabase.rpc('duplicate_operational_form', { p_id: form.id });
      if (error) throw error;
      carregar();
      Alert.alert('Duplicado!', 'Cópia criada como rascunho.');
    } catch (e: any) {
      Alert.alert('Erro', 'Não foi possível duplicar. Tente novamente.');
    }
  };

  const executarExcluir = async (form: any) => {
    try {
      const { error } = await supabase.rpc('delete_operational_form', { p_id: form.id });
      if (error) throw error;
      registrarAuditoria({
        acao: 'formulario_excluido',
        adminUid: profile?.uid ?? '',
        adminNome: profile?.name ?? '',
        municipio: profile?.municipio ?? '',
        organizationId: profile?.organizationId ?? null,
        alvoId: form.id,
        alvoNome: form.titulo,
      });
      carregar();
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível excluir.');
    }
  };

  const dataCurta = (iso?: string) => iso ? new Date(iso).toLocaleDateString('pt-BR') : null;

  const confirmacao = (() => {
    if (!confirmar) return null;
    const { tipo, form } = confirmar;
    const publicando = form.status !== 'publicado';
    if (tipo === 'publicar') return {
      title: publicando ? 'Publicar formulário?' : 'Despublicar formulário?',
      description: publicando ? 'O formulário ficará disponível para uso nas vistorias.' : 'O formulário deixará de aparecer para os agentes.',
      label: publicando ? 'Publicar' : 'Despublicar', danger: false, run: () => executarStatus(form),
    };
    if (tipo === 'duplicar') return {
      title: 'Duplicar formulário?', description: `Criar uma cópia de "${form.titulo}" como rascunho?`,
      label: 'Duplicar', danger: false, run: () => executarDuplicar(form),
    };
    return {
      title: 'Excluir formulário?', description: `"${form.titulo}" será permanentemente removido.`,
      label: 'Excluir', danger: true, run: () => executarExcluir(form),
    };
  })();

  if (loading) {
    return <LoadingState message="Carregando formulários..." />;
  }

  if (erro) {
    return <ErrorState message={erro} onRetry={() => carregar(true)} />;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Modelos de vistoria"
        subtitle={`${formularios.length} ${formularios.length === 1 ? 'modelo' : 'modelos'}${profile?.municipio ? ` · ${profile.municipio}` : ''}`}
        backLabel="Início"
        onBack={() => router.back()}
        actionIcon="plus"
        actionLabel="Novo modelo"
        onAction={() => setShowCreate(true)}
        large
        style={{ paddingTop: insets.top + Spacing[2] }}
      />

      <FormSheet
        visible={showCreate}
        title="Novo modelo"
        submitLabel="Criar"
        submitDisabled={!novoTitulo.trim()}
        submitting={salvando}
        onCancel={() => setShowCreate(false)}
        onSubmit={criarFormulario}
        footer="O novo modelo começa como rascunho e só fica disponível após a publicação."
      >
        <FormField label="Título" required value={novoTitulo} onChangeText={setNovoTitulo} placeholder="Ex.: Avaliação de edificação" />
        <FormField label="Descrição" value={novaDescricao} onChangeText={setNovaDescricao} placeholder="Explique quando este modelo deve ser usado" helperText="Opcional, mas ajuda o agente a escolher corretamente." />
      </FormSheet>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <View style={[styles.padded, styles.metricsRow]}>
          <MetricCard value={publicados} label="Publicados" detail="em uso" tone="success" style={styles.metric} />
          <MetricCard value={rascunhos} label="Em preparação" detail="rascunhos" tone="warning" style={styles.metric} />
        </View>
        {formularios.length === 0 ? (
          <EmptyState
            icon="edit"
            title="Nenhum modelo"
            description="Crie o primeiro modelo de vistoria. Ele começa como rascunho."
            actionLabel="Novo modelo"
            onAction={() => setShowCreate(true)}
          />
        ) : (
          <InsetGroup footer="Rascunhos não aparecem para os agentes. Revise perguntas e pesos antes de publicar.">
            {formularios.map(f => {
              const isPublicado = f.status === 'publicado';
              const atualizado = dataCurta(f.atualizadoEm);
              return (
                <Pressable
                  key={f.id}
                  style={({ pressed }) => [styles.cardTop, pressed && { backgroundColor: theme.sunken }]}
                  onPress={() => router.push(`/(panel)/admin/editor-perguntas?id=${f.id}&titulo=${encodeURIComponent(f.titulo)}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`${f.titulo}, versão ${f.versao}, ${isPublicado ? 'publicado' : 'rascunho'}`}
                  accessibilityHint="Abre o editor de perguntas"
                >
                  <IconTile icon={isPublicado ? 'clipboard' : 'edit-3'} color="orange" size={44} />
                  <View style={styles.cardCopy}>
                    <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>{f.titulo}</Text>
                    {f.descricao ? <Text style={[styles.cardDesc, { color: theme.textSecondary }]} numberOfLines={2}>{f.descricao}</Text> : null}
                    <Text style={[styles.cardMeta, { color: theme.textSecondary }]}>Versão {f.versao}{atualizado ? ` · atualizado ${atualizado}` : ''}</Text>
                  </View>
                  <View style={styles.cardSide}>
                    <Badge label={isPublicado ? 'Publicado' : 'Rascunho'} variant={isPublicado ? 'success' : 'neutral'} size="sm" />
                    <Pressable onPress={() => setMenuForm(f)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Mais ações de ${f.titulo}`}>
                      <Feather name="more-horizontal" size={22} color={theme.textSecondary} />
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}
          </InsetGroup>
        )}
      </ScrollView>

      <ActionMenu
        visible={!!menuForm}
        title={menuForm?.titulo}
        onDismiss={() => setMenuForm(null)}
        actions={menuForm ? [
          { key: 'editar', label: 'Editar perguntas', icon: 'edit-2', onPress: () => { const f = menuForm; setMenuForm(null); router.push(`/(panel)/admin/editor-perguntas?id=${f.id}&titulo=${encodeURIComponent(f.titulo)}`); } },
          { key: 'duplicar', label: 'Duplicar', icon: 'copy', onPress: () => { setConfirmar({ tipo: 'duplicar', form: menuForm }); setMenuForm(null); } },
          { key: 'status', label: menuForm.status === 'publicado' ? 'Despublicar' : 'Publicar', icon: menuForm.status === 'publicado' ? 'eye-off' : 'eye', onPress: () => { setConfirmar({ tipo: 'publicar', form: menuForm }); setMenuForm(null); } },
          { key: 'excluir', label: 'Excluir', icon: 'trash-2', destructive: true, onPress: () => { setConfirmar({ tipo: 'excluir', form: menuForm }); setMenuForm(null); } },
        ] : []}
      />

      <ConfirmSheet
        visible={!!confirmacao}
        title={confirmacao?.title ?? ''}
        description={confirmacao?.description}
        onDismiss={() => setConfirmar(null)}
        actions={confirmacao ? [
          { label: confirmacao.label, variant: confirmacao.danger ? 'danger' : 'primary', onPress: () => { const run = confirmacao.run; setConfirmar(null); void run(); } },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setConfirmar(null) },
        ] : []}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingTop: 16, paddingBottom: 60, gap: 18 },
  padded: { marginHorizontal: 16 },
  metricsRow: { flexDirection: 'row', gap: 12 },
  metric: { flex: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  cardCopy: { flex: 1, minWidth: 0 },
  cardTitle: { ...TextStyles.headline, marginBottom: 2 },
  cardDesc: { ...TextStyles.subhead, marginBottom: 4 },
  cardMeta: { ...TextStyles.footnote },
  cardSide: { alignItems: 'flex-end', justifyContent: 'space-between', alignSelf: 'stretch', gap: 10 },
});
