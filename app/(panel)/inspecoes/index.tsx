import { mergePendingInspectionArchiveState } from '../../../services/InspectionListMerge';
import React, { useState, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, TextInput, Alert } from 'react-native';
import { canDiscardUnsynchronizedInspection } from '../../../services/InspectionDocumentPolicy';
import { OwnerInspectionArchiveAction } from '../../../components/OwnerInspectionArchiveAction';
import { InspectionMetadata } from '../../../components/InspectionMetadata';
import { assessInspectionMedia } from '../../../utils/inspectionMedia';
import { useTheme } from '../../../context/ThemeContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useAuth } from '../../../context/AuthContext';
import { useTraining } from '../../../context/TrainingContext';
import {
  Badge,
  Button,
  ConfirmSheet,
  EmptyState,
  ErrorState,
  IconTile,
  InsetGroup,
  InsetRow,
  LargeTitle,
  LoadingState,
  RiskBadge,
  Segmented,
  StateBanner,
  type RiskCode,
} from '../../../components/ui';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { supabase } from '../../../utils/supabase';
import { deleteVistoriaOffline, getOfficialVistoriaById, getVistoriasByAgente, getVistoriasByMunicipio, getAllVistorias, getTrainingVistoriasByAgente, VistoriaLocal } from '../../../utils/database';
import { logger } from '../../../utils/logger';
import { municipalInspectionFilter } from '../../../utils/inspectionScope';
import { discardLocalDocuments } from '../../../services/InspectionDocumentService';
import { syncPendentes, forceSyncAll } from '../../../services/SyncService';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { safeBack } from '../../../utils/navigationUtils';
import { resolverApresentacaoRisco } from '../../../utils/riscoUtils';
import { FontSize, FontWeight, TabularNums, TextStyles } from '../../../constants/Typography';
import { ComponentSize, Spacing, SpacingAlias } from '../../../constants/Spacing';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';
import { getNavTabs, useNavTabsInput } from '../../../components/BottomNavBar';

type ListFilter = 'todas' | 'pendentes' | 'alto_risco' | 'arquivadas';

// ─── Card memoizado ────────────────────────────────────────────────────────
interface InspecaoCardProps {
  item: VistoriaLocal;
  theme: any;
  onDeleteLocal: (item: VistoriaLocal) => void;
  trainingMode?: boolean;
}

const InspecaoCard = React.memo(({ item, theme, onDeleteLocal, trainingMode = false }: InspecaoCardProps) => {
  const reduzirMovimento = useReducedMotion();
  const apresentacao = resolverApresentacaoRisco({
    formularioId: item.formulario_id,
    pontuacao: item.pontuacao_total,
    nivelRisco: item.nivel_risco,
    calculoRisco: item.calculo_json,
  });
  const isPendente = item.sincronizado === 0;
  const hasErro = isPendente && !!item.erro_sync;
  const maxTentativas = (item.tentativas_sync ?? 0) >= 5;
  const feitoOffline = item.origem === 'offline';
  const riskCode = apresentacao.nivelCompatibilidade.toUpperCase() as RiskCode;
  const syncLabel = maxTentativas ? 'Falhou' : hasErro ? 'Erro no envio' : isPendente ? 'Pendente' : feitoOffline ? 'Feita offline' : 'Sincronizada';
  const syncVariant = maxTentativas || hasErro ? 'error' : isPendente ? 'warning' : 'success';
  const address = item.endereco_rua
    ? `${item.endereco_rua}, ${item.endereco_numero || 's/n'}${item.endereco_bairro ? ` · ${item.endereco_bairro}` : ''}`
    : 'Endereço não informado';

  const openInspection = () => trainingMode
    ? router.push({
        pathname: '/(panel)/inspecoes/resultado',
        params: {
          id: item.id,
          nivelRisco: item.nivel_risco,
          formularioId: item.formulario_id,
          pontuacao: String(item.pontuacao_total ?? 0),
          municipio: item.municipio,
          treinamento: '1',
        },
      })
    : router.push(`/(panel)/inspecoes/${item.id}`);

  return (
    <Pressable
      style={({ pressed }) => [styles.inspectionRow, pressed && { backgroundColor: theme.sunken }]}
      onPress={openInspection}
      accessibilityRole="button"
    >
      {item.formulario_id === 'avaliacao_arvore_cbmmg_v1'
        ? <IconTile icon="feather" color="green" size={36} />
        : <RiskBadge code={riskCode} />}

      <View style={styles.rowCopy}>
        <View style={styles.rowTop}>
          <Text style={[styles.level, { color: theme.text }]}>{apresentacao.label}</Text>
          <Text style={[styles.points, TabularNums, { color: theme.textSecondary }]}>{item.pontuacao_total ?? 0} pts</Text>
        </View>
        <Text style={[styles.address, { color: theme.text }]} numberOfLines={2}>{address}</Text>
        <Text style={[styles.municipality, { color: theme.textSecondary }]} numberOfLines={1}>
          {item.municipio || 'Município não informado'}
        </Text>
        {/* Linha própria: InspectionMetadata usa flex: 1 e precisa de um pai em linha. */}
        <View style={styles.metadataRow}>
          <InspectionMetadata agent={item.agente_nome} date={item.data_vistoria} protocol={item.protocolo} id={item.id} color={theme.textSecondary} />
        </View>

        <View style={styles.statusRow}>
          <Badge label={item.owner_archived_at ? 'Arquivada' : syncLabel} variant={item.owner_archived_at ? 'neutral' : syncVariant} size="sm" />
          {isPendente && canDiscardUnsynchronizedInspection(item) ? (
            <Pressable
              style={({ pressed }) => [styles.deleteLocalBtn, { backgroundColor: theme.errorLight }, pressed && (reduzirMovimento ? styles.pressedFade : styles.pressed)]}
              onPress={(event) => {
                event.stopPropagation();
                onDeleteLocal(item);
              }}
              accessibilityRole="button"
              accessibilityLabel="Excluir vistoria local"
            >
              <Feather name="trash-2" size={18} color={theme.error} />
            </Pressable>
          ) : null}
        </View>

        {hasErro && item.erro_sync ? (
          <Text style={[styles.syncError, { color: theme.errorText }]}>
            {item.erro_sync}
          </Text>
        ) : null}
      </View>

      <Feather name="chevron-right" size={20} color={theme.textTertiary} />
    </Pressable>
  );
});

export default function InspecoesListScreen() {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  // Vistorias é aba raiz para agente e supervisor: sem "Voltar". Para quem chega pelo Mais, é tela empurrada.
  const navInput = useNavTabsInput();
  const vistoriasEhAba = navInput ? getNavTabs(navInput).some((t) => t.key === 'inspecoes') : false;
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { isOnlineReal: isConnected } = useConnectivity();
  const { profile } = useAuth();
  const { trainingProfile, isTrainingActive } = useTraining();
  const activeProfile = trainingProfile || profile;
  const formalTrainingMode = isTrainingActive && !!trainingProfile;
  const isolatedMode = formalTrainingMode;
  const [loading, setLoading] = useState(true);
  const [vistorias, setVistorias] = useState<VistoriaLocal[]>([]);
  const [pendentesCount, setPendentesCount] = useState(0);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ListFilter>('todas');
  const [deleteCandidate, setDeleteCandidate] = useState<VistoriaLocal | null>(null);

  // Recarregar ao voltar para esta tela (ex: após criar nova vistoria)
  useFocusEffect(
    useCallback(() => {
      if (activeProfile) fetchVistorias(activeProfile);
    }, [activeProfile?.uid, isConnected])
  );

  const fetchVistorias = async (perfil: NonNullable<typeof activeProfile>) => {
    setFetchError(null);
    setLoading(true);
    try {
      const isAdmin = ['admin', 'master_admin', 'owner'].includes(perfil.role);

      // 1. Carregar do SQLite local imediatamente (offline-first)
      const locais = isolatedMode
        ? getTrainingVistoriasByAgente(perfil.uid)
        : ['master_admin', 'owner'].includes(perfil.role)
        ? getAllVistorias()
        : isAdmin
          // O que o próprio administrador fez fora do município continua na lista.
          ? Array.from(new Map(
              [...getVistoriasByMunicipio(perfil.municipio), ...getVistoriasByAgente(perfil.uid)].map(v => [v.id, v]),
            ).values()).sort((a, b) => String(b.data_vistoria).localeCompare(String(a.data_vistoria)))
          : getVistoriasByAgente(perfil.uid);

      setVistorias(locais);

      const pendentes = locais.filter(v => v.sincronizado === 0).length;
      setPendentesCount(pendentes);

      // 2. Se online, buscar do Supabase e mesclar
      if (isConnected && !isolatedMode) {
        const pageSize = 50;
        const loadPage = (start: number) => {
        let query = supabase
          .from('vistorias')
          .select('*')
          .order('dataVistoria', { ascending: false })
          .order('id', { ascending: false })
          .range(start, start + pageSize - 1);

        if (!isAdmin) {
          query = query.eq('agenteUid', perfil.uid);
        } else {
          const filtroMunicipal = municipalInspectionFilter(perfil);
          if (filtroMunicipal) query = query.or(filtroMunicipal);
        }
        // master_admin e owner: sem filtro — veem todas as vistorias do sistema.

        return query;
        };
        const { data: firstPage, error } = await loadPage(0);
        if (error) throw error;
        const data = [...(firstPage ?? [])];
        if (perfil.role === 'owner') {
          for (let page = firstPage ?? []; page.length === pageSize;) {
            const result = await loadPage(data.length);
            if (result.error) throw result.error;
            page = result.data ?? [];
            data.push(...page);
          }
        }
        if (data) {
          // Mapear Supabase → formato VistoriaLocal para exibição unificada
          const remotas: VistoriaLocal[] = data.map((r: any) => ({
            id: r.id,
            protocolo: r.protocolo ?? null,
            owner_archived_at: r.owner_archived_at ?? null,
            agente_uid: r.agenteUid,
            agente_nome: r.agenteNome,
            municipio: r.municipio,
            endereco_rua: r.enderecoRua,
            endereco_numero: r.enderecoNumero,
            endereco_bairro: r.enderecoBairro,
            endereco_cep: r.enderecoCep,
            responsavel_nome: r.responsavelNome,
            latitude: r.latitude,
            longitude: r.longitude,
            data_vistoria: r.dataVistoria,
            formulario_id: r.formularioId,
            formulario_versao: r.formularioVersao,
            respostas_json: r.respostasJson,
            calculo_json: typeof r.calculoRisco === 'string' ? r.calculoRisco : JSON.stringify(r.calculoRisco ?? null),
            nivel_risco: r.nivelRisco,
            pontuacao_total: r.pontuacaoTotal,
            foto_url: r.fotoUrl ?? r.foto_url ?? null,
            fotos_urls: Array.isArray(r.fotosUrls) ? JSON.stringify(r.fotosUrls) : r.fotosUrls ?? null,
            feita_online: 1,
            municipio_agente: r.municipio_agente ?? null,
            laudo_url: r.laudo_url ?? null,
            laudo_gerado_em: r.laudo_gerado_em ?? null,
            sincronizado: assessInspectionMedia(r.media_manifest).pending_count ? 0 : 1,
            erro_sync: assessInspectionMedia(r.media_manifest).pending_count ? 'Dados recebidos; fotos pendentes no aparelho de origem.' : null,
            tentativas_sync: 0,
            criado_em: r.dataVistoria,
          }));

          // Mesclar: locais pendentes + remotas (sem duplicatas)
          const idsPendentes = new Set(locais.filter(v => v.sincronizado === 0).map(v => v.id));
          // Mapa id → feita_online para consultar a origem real de cada registro local
          const localOrigemMap = new Map(locais.map(v => [v.id, v.feita_online]));
          const merged = [
            ...mergePendingInspectionArchiveState(locais.filter(v => v.sincronizado === 0), remotas).map(v => ({ ...v, origem: 'offline' as const })),
            ...remotas.filter(r => !idsPendentes.has(r.id)).map(r => {
              const feitaOnline = localOrigemMap.get(r.id);
              // feita_online=1 ou NULL (antigo/desconhecido) → sem badge; feita_online=0 → offline
              return { ...r, origem: feitaOnline === 0 ? 'offline' as const : 'online' as const };
            }),
          ].sort((a, b) => new Date(b.criado_em).getTime() - new Date(a.criado_em).getTime());

          setVistorias(merged);
        }
      }
    } catch (e) {
      logger.error('vistoria', 'Erro ao buscar vistorias', { erro: String(e) });
      setFetchError('Erro ao carregar vistorias. Toque para tentar novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleSync = async () => {
    if (syncing || !isConnected) return;
    setSyncing(true);
    try {
      await forceSyncAll();
      if (activeProfile) await fetchVistorias(activeProfile);
    } finally {
      setSyncing(false);
    }
  };

  const handleDeleteLocal = useCallback((item: VistoriaLocal) => {
    setDeleteCandidate(item);
  }, []);

  const confirmDeleteLocal = async () => {
    if (!deleteCandidate) return;
    const current = isolatedMode ? deleteCandidate : getOfficialVistoriaById(deleteCandidate.id);
    if (!current || !canDiscardUnsynchronizedInspection(current)) {
      setDeleteCandidate(null);
      Alert.alert('Registro já enviado', 'Preserve os anexos pendentes. Use o arquivamento administrativo para retirar uma vistoria da operação.');
      return;
    }
    await discardLocalDocuments(deleteCandidate.id);
    deleteVistoriaOffline(deleteCandidate.id);
    setDeleteCandidate(null);
    if (activeProfile) await fetchVistorias(activeProfile);
  };

  const filteredVistorias = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('pt-BR');
    return vistorias.filter((item) => {
      const apresentacao = resolverApresentacaoRisco({
        formularioId: item.formulario_id,
        pontuacao: item.pontuacao_total,
        nivelRisco: item.nivel_risco,
        calculoRisco: item.calculo_json,
      });
      const matchesFilter = (filter === 'todas' && !item.owner_archived_at)
        || (filter === 'arquivadas' && Boolean(item.owner_archived_at))
        || (filter === 'pendentes' && item.sincronizado === 0)
        || (filter === 'alto_risco' && ['r3', 'r4'].includes(apresentacao.nivelCompatibilidade));
      if (!matchesFilter) return false;
      if (!normalizedQuery) return true;

      return [
        item.endereco_rua,
        item.endereco_bairro,
        item.protocolo,
        item.municipio,
        item.agente_nome,
        item.responsavel_nome,
      ].some((value) => value?.toLocaleLowerCase('pt-BR').includes(normalizedQuery));
    });
  }, [filter, query, vistorias]);

  // Lista agrupada inset: cada célula desenha sua parte do grupo para manter a virtualização.
  const renderItem = useCallback(({ item, index }: { item: VistoriaLocal; index: number }) => (
    <View
      style={[
        styles.cell,
        { backgroundColor: theme.surface },
        index === 0 && styles.cellFirst,
        index === filteredVistorias.length - 1 && styles.cellLast,
      ]}
    >
      {index > 0 ? <View style={[styles.separator, { backgroundColor: theme.divider }]} /> : null}
      <InspecaoCard item={item} theme={theme} onDeleteLocal={handleDeleteLocal} trainingMode={isolatedMode} />
      {profile?.role === 'owner' && !isolatedMode && (item.sincronizado === 1 || Boolean(item.protocolo)) ? (
        <OwnerInspectionArchiveAction inspectionId={item.id} archived={Boolean(item.owner_archived_at)} onUpdated={async () => { if (activeProfile) await fetchVistorias(activeProfile); }} />
      ) : null}
    </View>
  ), [theme, handleDeleteLocal, isolatedMode, profile?.role, activeProfile, isConnected, filteredVistorias.length]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <LargeTitle
        title="Vistorias"
        subtitle={isolatedMode
          ? 'Histórico do treinamento'
          : `${vistorias.length} registro${vistorias.length === 1 ? '' : 's'} na operação`}
        style={{ paddingTop: insets.top }}
        trailing={(
          <View style={styles.headerActions}>
            {vistoriasEhAba ? null : (
              <Pressable
                onPress={() => safeBack('/(panel)')}
                style={({ pressed }) => [styles.headerButton, pressed && (reduzirMovimento ? styles.pressedFade : styles.pressed)]}
                accessibilityRole="button"
                accessibilityLabel="Voltar"
              >
                <Feather name="chevron-left" size={26} color={theme.primary} />
              </Pressable>
            )}
            <Pressable
              onPress={() => router.push('/(panel)/inspecoes/dados-iniciais')}
              style={({ pressed }) => [styles.headerButton, pressed && (reduzirMovimento ? styles.pressedFade : styles.pressed)]}
              accessibilityRole="button"
              accessibilityLabel="Nova vistoria"
            >
              <Feather name="plus" size={24} color={theme.primary} />
            </Pressable>
          </View>
        )}
      />

      {loading ? <LoadingState /> : null}

      {fetchError !== null && !loading && (
        <ErrorState
          title="Não foi possível carregar as vistorias"
          message={fetchError}
          onRetry={() => activeProfile && fetchVistorias(activeProfile)}
        />
      )}

      {!loading && fetchError === null && (
        <FlatList
          data={filteredVistorias}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={styles.listHeader}>
              {!isConnected && !isolatedMode ? (
                <StateBanner
                  variant="warning"
                  title="Consulta offline"
                  description="Você está vendo os registros salvos neste aparelho. Novas vistorias continuam disponíveis."
                />
              ) : null}

              <InsetGroup separatorInset={58} style={styles.group}>
                <InsetRow
                  leading={<IconTile icon="clipboard" color="blue" />}
                  title="Total"
                  value={String(vistorias.length)}
                />
                <InsetRow
                  leading={<IconTile icon={pendentesCount > 0 ? 'upload-cloud' : 'check'} color={pendentesCount > 0 ? 'orange' : 'green'} />}
                  title="Pendentes"
                  value={String(pendentesCount)}
                />
              </InsetGroup>

              {pendentesCount > 0 && isConnected && !isolatedMode ? (
                <Button
                  label={`Sincronizar ${pendentesCount} ${pendentesCount === 1 ? 'vistoria' : 'vistorias'}`}
                  variant="secondary"
                  onPress={handleSync}
                  loading={syncing}
                  iconLeft={<Feather name="upload-cloud" size={18} color={theme.primaryDark} />}
                  fullWidth
                />
              ) : null}

              <View style={[styles.searchBox, { backgroundColor: theme.sunken }]}>
                <Feather name="search" size={20} color={theme.textSecondary} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Endereço, bairro ou protocolo"
                  placeholderTextColor={theme.textSecondary}
                  style={[styles.searchInput, { color: theme.text }]}
                  returnKeyType="search"
                  accessibilityLabel="Buscar vistorias"
                />
                {query ? (
                  <Pressable onPress={() => setQuery('')} hitSlop={13} accessibilityLabel="Limpar busca">
                    <Feather name="x-circle" size={18} color={theme.textSecondary} />
                  </Pressable>
                ) : null}
              </View>

              <Segmented<ListFilter>
                accessibilityLabel="Filtrar vistorias"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'todas', label: 'Todas' },
                  { value: 'pendentes', label: 'Pendentes' },
                  { value: 'alto_risco', label: 'R3 e R4' },
                  ...(profile?.role === 'owner' ? [{ value: 'arquivadas' as const, label: 'Arquivadas' }] : []),
                ]}
              />

              <Text style={[styles.resultsLabel, { color: theme.textSecondary }]}>
                {filteredVistorias.length} {filteredVistorias.length === 1 ? 'resultado' : 'resultados'}
              </Text>
            </View>
          }
          removeClippedSubviews
          maxToRenderPerBatch={10}
          windowSize={10}
          initialNumToRender={10}
          ListEmptyComponent={
            <EmptyState
              icon={query || filter !== 'todas' ? 'search' : 'clipboard'}
              title={query || filter !== 'todas' ? 'Nenhum resultado' : 'Nenhuma vistoria registrada'}
              description={query || filter !== 'todas'
                ? 'Tente ajustar a busca ou selecionar outro filtro.'
                : 'Registre a primeira vistoria para iniciar o histórico técnico.'}
              actionLabel={query || filter !== 'todas' ? 'Limpar filtros' : 'Nova vistoria'}
              onAction={() => {
                if (query || filter !== 'todas') {
                  setQuery('');
                  setFilter('todas');
                } else {
                  router.push('/(panel)/inspecoes/dados-iniciais');
                }
              }}
            />
          }
        />
      )}

      <ConfirmSheet
        visible={Boolean(deleteCandidate)}
        title="Excluir vistoria local?"
        description="Esta vistoria ainda não foi sincronizada. A exclusão remove definitivamente o registro salvo neste aparelho."
        onDismiss={() => setDeleteCandidate(null)}
        actions={[
          { label: 'Excluir registro', variant: 'danger', onPress: confirmDeleteLocal },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setDeleteCandidate(null) },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerActions: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', marginLeft: -12 },
  headerButton: { width: ComponentSize.buttonMd, height: ComponentSize.buttonMd, alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingHorizontal: Spacing[4], paddingTop: Spacing[2] },
  listHeader: { gap: Spacing[4], marginBottom: Spacing[2] },
  group: { marginHorizontal: 0 },
  searchBox: {
    minHeight: ComponentSize.input,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing[2],
    borderRadius: SpacingAlias.radiusMd,
    paddingHorizontal: Spacing[3],
  },
  searchInput: { flex: 1, minHeight: ComponentSize.input, fontSize: FontSize.md },
  resultsLabel: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: Spacing[4] },
  cell: { overflow: 'hidden' },
  cellFirst: { borderTopLeftRadius: SpacingAlias.radiusLg, borderTopRightRadius: SpacingAlias.radiusLg },
  cellLast: { borderBottomLeftRadius: SpacingAlias.radiusLg, borderBottomRightRadius: SpacingAlias.radiusLg },
  // 64 = 16 de margem + RiskBadge de 36 + 12 de espaço.
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 64 },
  inspectionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: Spacing[4], paddingVertical: Spacing[3] },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing[2] },
  level: { ...TextStyles.footnote, flexShrink: 1, fontWeight: FontWeight.semibold },
  points: { ...TextStyles.footnote },
  address: { ...TextStyles.headline },
  municipality: { ...TextStyles.subhead },
  metadataRow: { flexDirection: 'row', marginTop: Spacing[1] },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing[2], marginTop: Spacing[1] },
  deleteLocalBtn: {
    width: ComponentSize.buttonMd,
    height: ComponentSize.buttonMd,
    borderRadius: SpacingAlias.radiusFull,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncError: { ...TextStyles.footnote, marginTop: Spacing[1] },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] },
  pressedFade: { opacity: 0.72 },
});
