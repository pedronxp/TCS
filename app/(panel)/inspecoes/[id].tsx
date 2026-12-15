import React, { useEffect, useState } from 'react';
import { InspectionPhotoViewer } from '../../../components/InspectionPhotoGallery';
import { canDiscardUnsynchronizedInspection } from '../../../services/InspectionDocumentPolicy';
import { Alert, View, Text, StyleSheet, ScrollView, Image, Pressable } from 'react-native';
import { useLocalSearchParams, router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useReport } from '../../../context/ReportContext';
import { useAuth } from '../../../context/AuthContext';
import { useTraining } from '../../../context/TrainingContext';
import { forceSyncAll } from '../../../services/SyncService';
import { getSignedUrl } from '../../../services/StorageService';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { municipalInspectionFilter } from '../../../utils/inspectionScope';
import { discardLocalDocuments } from '../../../services/InspectionDocumentService';
import { getOfficialVistoriaById, deleteVistoriaOffline } from '../../../utils/database';
import { formatarPontuacaoRisco, normalizarNivelRisco, resolverApresentacaoRisco } from '../../../utils/riscoUtils';
import { protocolDisplay } from '../../../utils/protocoloDisplay';
import { formatarData, formatarDataHora } from '../../../utils/htmlUtils';
import { VistoriaNormalizada } from '../../../types/vistoria';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tracarRota } from '../../../utils/routingUtils';
import { hasValidCoordinates } from '../../../utils/coordinateUtils';
import { safeBack } from '../../../utils/navigationUtils';
import { listAcknowledgementHistory } from '../../../utils/documentAcknowledgementDatabase';
import {
  AppHeader,
  EmptyState,
  IconTile,
  InsetGroup,
  InsetRow,
  LoadingState,
  Badge,
  RiskBadge,
  StateBanner,
  type RiskCode,
} from '../../../components/ui';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { Spacing, SpacingAlias } from '../../../constants/Spacing';

export default function VistoriaDetalhesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { initReport } = useReport();
  const { profile } = useAuth();
  const { isTrainingActive, trainingProfile } = useTraining();
  const { isOnlineReal: isConnected } = useConnectivity();
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [vistoria, setVistoria] = useState<VistoriaNormalizada | null>(null);
  const [fotoAmpliada, setFotoAmpliada] = useState<string | null>(null);
  const [acknowledgementHistory, setAcknowledgementHistory] = useState<ReturnType<typeof listAcknowledgementHistory>>([]);

  useEffect(() => {
    if (isTrainingActive && trainingProfile) {
      router.replace('/(panel)/treinamento');
      return;
    }
    if (id) fetchDetalhes();
  }, [id, profile?.uid, isTrainingActive]);

  useFocusEffect(React.useCallback(() => {
    if (id) {
      setAcknowledgementHistory(listAcknowledgementHistory(id as string));
      void fetchDetalhes();
    }
  }, [id]));

  const populateReport = (data: any) => {
    let respostas: Record<string, string> = {};
    try { respostas = JSON.parse(data.respostasJson || '{}'); } catch { /* noop */ }
    initReport({
      vistoriaId: data.id,
      protocolo: protocolDisplay(data.protocolo).value,
      endereco: data.endereco || `${data.enderecoRua || ''}, ${data.enderecoNumero || ''} — ${data.enderecoBairro || ''}`,
      municipio: data.municipio || '',
      agenteNome: data.agenteNome || '',
      dataVistoria: data.dataVistoria || '',
      formularioId: data.formularioId || 'Padrão',
      nivelRisco: data.nivelRisco || 'r1',
      pontuacaoTotal: data.pontuacaoTotal ?? 0,
      calculoRisco: data.calculoRisco ?? null,
      respostas,
      foto_url: data.fotosUrls?.[0] ?? data.fotoUrl ?? null,
      fotosUrls: data.fotosUrls ?? (data.fotoUrl ? [data.fotoUrl] : null),
      responsavelNome: data.responsavelNome ?? data.responsavel_nome ?? '',
      condutaRecomendada: '',
      observacoesTecnicas: '',
      cargo: 'Agente de Defesa Civil',
    });
  };

  const handleSyncVistoria = async () => {
    if (syncing || !isConnected) return;
    setSyncing(true);
    try {
      await forceSyncAll();
      await fetchDetalhes(); // recarregar após sync
    } finally {
      setSyncing(false);
    }
  };

  const handleDeleteLocal = () => {
    if (!id) return;
    const local = getOfficialVistoriaById(id as string);
    if (!local || !canDiscardUnsynchronizedInspection(local)) {
      Alert.alert('Registro já enviado', 'Esta vistoria pode ter anexos pendentes. Preserve o registro local para concluir a sincronização; o proprietário pode arquivar a vistoria pelo painel administrativo.');
      return;
    }
    Alert.alert(
      'Excluir vistoria local?',
      'Esta vistoria ainda está pendente de sincronização. A exclusão remove apenas o registro salvo neste aparelho.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            const current = getOfficialVistoriaById(id as string);
            if (!current || !canDiscardUnsynchronizedInspection(current)) {
              Alert.alert('Sincronização atualizada', 'O registro mudou. Atualize a vistoria antes de continuar.');
              return;
            }
            await discardLocalDocuments(id as string);
            deleteVistoriaOffline(id as string);
            router.replace('/(panel)/inspecoes');
          },
        },
      ]
    );
  };

  const fetchDetalhes = async () => {
    try {
      // Construir query com filtros de segurança por role
      let query = supabase
        .from('vistorias')
        .select('id, nivelRisco, pontuacaoTotal, calculoRisco, endereco, enderecoRua, enderecoNumero, enderecoBairro, municipio, dataVistoria, agenteNome, agenteUid, responsavelNome, respostasJson, formularioId, status, latitude, longitude, fotoUrl, fotosUrls, protocolo')
        .eq('id', id as string);

      // Agentes só veem suas próprias vistorias
      if (profile?.role === 'agent') {
        query = query.eq('agenteUid', profile.uid);
      }
      // Admin e supervisor acompanham o município; o agente vê as próprias, onde quer que sejam
      const filtroMunicipal = municipalInspectionFilter(profile);
      if (filtroMunicipal) query = query.or(filtroMunicipal);

      let { data, error } = await query.single();
      if (error && (error as any)?.code !== 'PGRST116') {
        logger.warn('vistoria', 'Busca remota detalhada falhou; tentando fallback amplo', {
          id,
          erro: error.message,
        });
        let fallbackQuery: any = supabase
          .from('vistorias')
          .select('*')
          .eq('id', id as string);

        if (profile?.role === 'agent') {
          fallbackQuery = fallbackQuery.eq('agenteUid', profile.uid);
        }
        if (filtroMunicipal) fallbackQuery = fallbackQuery.or(filtroMunicipal);

        const fallbackRemote = await fallbackQuery.single();
        data = fallbackRemote.data;
        error = fallbackRemote.error;
      }

      if (!error && data) {
        // Resolver paths de storage para URLs assinadas antes de exibir
        const midias = Array.from(new Set([
          data.fotoUrl,
          ...(data.fotosUrls ?? []),
        ].filter((value): value is string => Boolean(value))));
        const fotosResolvidas = midias.length > 0
          ? await Promise.all(midias.map(async (u: string) => await getSignedUrl(u) ?? u))
          : null;
        const resolved = { ...data, fotosUrls: fotosResolvidas ?? null };
        setVistoria(resolved);
        populateReport(resolved);
        return;
      }

      // Fallback: SQLite local (vistorias não sincronizadas)
      const local = getOfficialVistoriaById(id as string);
      if (local) {
        // Verificar se pertence ao agente atual (segurança offline)
        if (profile?.role === 'agent' && local.agente_uid !== profile.uid) {
          logger.warn('vistoria', 'Acesso negado — vistoria de outro agente (SQLite)');
          return;
        }
        let adicionais: string[] = [];
        try { adicionais = local.fotos_urls ? JSON.parse(local.fotos_urls) : []; } catch { /* noop */ }
        const midias = Array.from(new Set([
          local.foto_url,
          ...adicionais,
        ].filter((value): value is string => Boolean(value))));
        // Resolver paths locais — offline paths (file://) ficam como estão;
        // paths de storage codificados são assinados se houver conectividade.
        const fotosUrlsParsed = midias.length > 0
          ? await Promise.all(midias.map(async u => await getSignedUrl(u) ?? u))
          : null;
        setVistoria({
          id: local.id,
          protocolo: local.protocolo,
          nivelRisco: local.nivel_risco,
          pontuacaoTotal: local.pontuacao_total,
          calculoRisco: local.calculo_json,
          endereco: `${local.endereco_rua}, ${local.endereco_numero} — ${local.endereco_bairro}`,
          enderecoRua: local.endereco_rua,
          enderecoNumero: local.endereco_numero,
          enderecoBairro: local.endereco_bairro,
          municipio: local.municipio,
          dataVistoria: local.data_vistoria,
          agenteNome: local.agente_nome,
          agenteUid: local.agente_uid,
          responsavelNome: local.responsavel_nome,
          respostasJson: local.respostas_json,
          formularioId: local.formulario_id,
          status: local.sincronizado === 1 ? 'concluida' : 'Pendente Sync',
          latitude: local.latitude,
          longitude: local.longitude,
          fotosUrls: fotosUrlsParsed,
        });
        return;
      }

      logger.warn('vistoria', 'Vistoria não encontrada — Supabase e SQLite');
    } catch (e) {
      logger.error('vistoria', 'Erro ao buscar vistoria', { erro: String(e) });
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando dados da vistoria..." />
      </View>
    );
  }

  if (!vistoria) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <EmptyState
          icon="search"
          title="Vistoria não encontrada"
          description="O registro pode ter sido removido ou ainda não estar disponível neste aparelho."
          actionLabel="Voltar às vistorias"
          onAction={() => safeBack('/(panel)/inspecoes')}
        />
      </View>
    );
  }

  const apresentacao = resolverApresentacaoRisco({
    formularioId: vistoria.formularioId,
    pontuacao: vistoria.pontuacaoTotal,
    nivelRisco: vistoria.nivelRisco,
    calculoRisco: vistoria.calculoRisco,
  });
  const nivel = apresentacao.label;
  const riskCode = apresentacao.nivelCompatibilidade.toLowerCase();
  const isAvaliacaoArvore = vistoria.formularioId === 'avaliacao_arvore_cbmmg_v1';
  const endereco = vistoria.endereco || `${vistoria.enderecoRua || ''}, ${vistoria.enderecoNumero || ''} — ${vistoria.enderecoBairro || ''}`;
  const hasCoords = hasValidCoordinates(vistoria.latitude, vistoria.longitude);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title={vistoria.protocolo || 'Vistoria'}
        subtitle={vistoria.status === 'concluida' ? 'Concluída'
          : vistoria.status === 'pendente' ? 'Registrada'
            : vistoria.status === 'em_andamento' ? 'Em andamento'
              : vistoria.status === 'Pendente Sync' ? 'Aguardando sincronização'
                : 'Registrada'}
        backLabel="Vistorias"
        onBack={() => safeBack('/(panel)/inspecoes')}
        {...(vistoria.status !== 'Pendente Sync' ? {
          actionIcon: 'file-text' as const,
          actionLabel: 'Abrir laudo',
          onAction: () => router.push(`/(panel)/inspecoes/laudo?id=${id}`),
        } : {})}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 72 }}
      />

      {/* Modal foto ampliada */}
      <InspectionPhotoViewer key={fotoAmpliada ?? 'closed'} uri={fotoAmpliada} onClose={() => setFotoAmpliada(null)} />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Risco em destaque: selo oficial R1–R4; formulário de árvore mostra só o resultado da metodologia própria */}
        <View
          style={[styles.nivelCard, { backgroundColor: theme.surface }]}
          accessible
          accessibilityLabel={`${isAvaliacaoArvore ? 'Resultado CBMMG' : 'Nível de risco'}: ${nivel}${vistoria.pontuacaoTotal != null ? `, ${formatarPontuacaoRisco(vistoria.pontuacaoTotal)} pontos` : ''}`}
        >
          {isAvaliacaoArvore
            ? <IconTile icon="feather" color="green" size={56} />
            : <RiskBadge code={normalizarNivelRisco(riskCode).toUpperCase() as RiskCode} size={56} />}
          <View style={styles.nivelCopy}>
            <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>{isAvaliacaoArvore ? 'Resultado CBMMG' : 'Nível de risco'}</Text>
            <Text style={[TextStyles.title3, { color: theme.text }]} numberOfLines={2}>{nivel}</Text>
          </View>
          {vistoria.pontuacaoTotal != null && (
            <Text style={[TextStyles.title2, TabularNums, { color: theme.text }]}>
              {formatarPontuacaoRisco(vistoria.pontuacaoTotal)}
              <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}> pts</Text>
            </Text>
          )}
        </View>

        <View style={styles.chips}>
          <Badge
            label={vistoria.status === 'Pendente Sync' ? 'Aguardando sincronização' : vistoria.status === 'em_andamento' ? 'Em andamento' : vistoria.status === 'concluida' ? 'Concluída' : 'Registrada'}
            variant={vistoria.status === 'Pendente Sync' ? 'warning' : 'success'}
            showDot
          />
        </View>

        <InsetGroup header="Dados da vistoria" separatorInset={58}>
          <InsetRow title="Endereço" subtitle={endereco} leading={<IconTile icon="map-pin" color="red" />} />
          <InsetRow title="Município" value={vistoria.municipio || '—'} leading={<IconTile icon="map" color="green" />} />
          <InsetRow title="Responsável" value={vistoria.responsavelNome || '—'} leading={<IconTile icon="user" color="gray" />} />
          <InsetRow title="Agente" value={vistoria.agenteNome || '—'} leading={<IconTile icon="shield" color="blue" />} />
          <InsetRow title="Data da vistoria" value={formatarDataHora(vistoria.dataVistoria)} leading={<IconTile icon="calendar" color="orange" />} />
          {hasCoords ? (
            <InsetRow
              title="Coordenadas"
              value={`${Number(vistoria.latitude).toFixed(5)}, ${Number(vistoria.longitude).toFixed(5)}`}
              leading={<IconTile icon="crosshair" color="teal" />}
            />
          ) : null}
        </InsetGroup>

        {vistoria.fotosUrls && vistoria.fotosUrls.length > 0 && (
          <View style={styles.group}>
            <Text accessibilityRole="header" style={[styles.groupHeader, { color: theme.textSecondary }]}>
              Fotos ({vistoria.fotosUrls.length})
            </Text>
            <Text style={[TextStyles.footnote, { color: theme.textSecondary, marginLeft: Spacing[4] }]}>Com carimbo de GPS e hora</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fotoRow}>
              {vistoria.fotosUrls.map((url, idx) => (
                <Pressable
                  key={idx}
                  onPress={() => setFotoAmpliada(url)}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={`Foto ${idx + 1} de ${vistoria.fotosUrls!.length}`}
                  accessibilityHint="Abre a foto ampliada"
                  style={({ pressed }) => pressed && { opacity: 0.85 }}
                >
                  <Image source={{ uri: url }} style={styles.fotoThumb} resizeMode="cover" />
                </Pressable>
              ))}
            </ScrollView>
            <InsetGroup>
              <InsetRow title="Ver tudo" tone="action" onPress={() => router.push(`/(panel)/inspecoes/foto?id=${id}`)} />
            </InsetGroup>
          </View>
        )}

        {acknowledgementHistory.length > 0 && (
          <InsetGroup header="Ciência eletrônica por versão">
            {acknowledgementHistory.map(({ document, event, historyStatus }) => {
              const statusLabel = {
                not_collected: 'Não coletada',
                pending_sync: 'Pendente de sincronização',
                confirmed: 'Ciência confirmada',
                refused: 'Recusa registrada',
                unable_to_sign: 'Impossibilidade registrada',
                superseded: 'Resultado já registrado no servidor',
                sync_failed: 'Falha de sincronização',
              }[historyStatus];
              const detalhe = [
                statusLabel,
                event?.protocol,
                document.status === 'superseded' ? 'Versão substituída · histórico preservado' : null,
              ].filter(Boolean).join(' · ');
              return (
                <InsetRow
                  key={document.id}
                  title={`${documentTypeLabel(document.documentType)} · versão ${document.documentVersion}`}
                  subtitle={detalhe}
                  onPress={() => router.push(`/(panel)/inspecoes/ciencia?documentId=${document.id}`)}
                />
              );
            })}
          </InsetGroup>
        )}

        {vistoria.status === 'Pendente Sync' && (
          <StateBanner
            variant="warning"
            title={syncing ? 'Sincronizando vistoria' : isConnected ? 'Sincronização pendente' : 'Aguardando conexão'}
            description={isConnected
              ? 'Envie este registro ao servidor para liberar laudo e ciência eletrônica.'
              : 'O registro permanece seguro neste aparelho e será enviado quando a conexão voltar.'}
            actionLabel={isConnected && !syncing ? 'Sincronizar' : undefined}
            onAction={isConnected && !syncing ? handleSyncVistoria : undefined}
          />
        )}

        <InsetGroup header="Documentos e evidências" separatorInset={58}>
          <InsetRow
            title="Laudo técnico"
            subtitle={vistoria.status === 'Pendente Sync' ? 'Sincronize para gerar o documento' : 'Visualizar, exportar e coletar ciência'}
            leading={<IconTile icon="file-text" color="indigo" />}
            disabled={vistoria.status === 'Pendente Sync'}
            onPress={() => router.push(`/(panel)/inspecoes/laudo?id=${id}`)}
          />
          <InsetRow
            title="Resultado, revisão e ciência"
            subtitle="Conferir pendências, gerar documento e registrar ciência do morador"
            leading={<IconTile icon="check-square" color="green" />}
            onPress={() => router.push({ pathname: '/(panel)/inspecoes/resultado', params: { id: String(id) } })}
          />
          <InsetRow
            title="Relatório personalizado"
            subtitle="Editar conteúdo técnico e exportar PDF"
            leading={<IconTile icon="edit-3" color="blue" />}
            onPress={() => router.push('/(panel)/inspecoes/relatorio')}
          />
          <InsetRow
            title="Fotos e evidências"
            subtitle="Revisar e adicionar registros fotográficos"
            value={vistoria.fotosUrls?.length ? String(vistoria.fotosUrls.length) : undefined}
            leading={<IconTile icon="camera" color="orange" />}
            onPress={() => router.push(`/(panel)/inspecoes/foto?id=${id}`)}
          />
          {hasCoords ? (
            <InsetRow
              title="Traçar rota até o local"
              leading={<IconTile icon="navigation" color="teal" />}
              onPress={() => tracarRota(vistoria.latitude!, vistoria.longitude!)}
            />
          ) : null}
        </InsetGroup>

        {vistoria.status === 'Pendente Sync' && (
          <InsetGroup footer="Remove definitivamente esta vistoria antes da sincronização.">
            <InsetRow title="Excluir registro local" tone="danger" onPress={handleDeleteLocal} />
          </InsetGroup>
        )}
      </ScrollView>
    </View>
  );
}

// Nome legível do tipo de documento (nunca o identificador técnico na tela).
const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  report: 'Relatório de risco',
  technical_report: 'Laudo técnico',
  interdiction_term: 'Termo de interdição',
};
const documentTypeLabel = (type: string) => DOCUMENT_TYPE_LABELS[type] ?? 'Documento';

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingTop: Spacing[4], paddingBottom: Spacing[8], gap: Spacing[5] },
  nivelCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    marginHorizontal: 16, borderRadius: SpacingAlias.radiusLg, padding: Spacing[4],
  },
  nivelCopy: { flex: 1, minWidth: 0 },
  group: { marginHorizontal: 16 },
  groupHeader: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: 16, marginBottom: 6 },
  fotoRow: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 },
  fotoThumb: { width: 110, height: 110, borderRadius: SpacingAlias.radiusLg },
});
