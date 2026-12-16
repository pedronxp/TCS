import React, { useEffect, useState } from 'react';
import { InspectionPhotoViewer } from '../../../components/InspectionPhotoGallery';
import { canDiscardUnsynchronizedInspection } from '../../../services/InspectionDocumentPolicy';
import { Alert, View, Text, StyleSheet, ScrollView, Image, Pressable, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useReport } from '../../../context/ReportContext';
import { useAuth } from '../../../context/AuthContext';
import { useTraining } from '../../../context/TrainingContext';
import { forceSyncAll } from '../../../services/SyncService';
import { getSignedUrl } from '../../../services/StorageService';
import { documentBlockedMessage } from '../../../services/DocumentReleaseWorkflow';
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
import { vistoriaClassificadaPeloVistoriador, ASSETS } from '../../../utils/formulariosAssets';
import {
  ActionMenu,
  AppHeader,
  Button,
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
import { descreverEndereco, referenciaDoLocal } from '../../../utils/localVistoria';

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
  const [menuAberto, setMenuAberto] = useState(false);
  const { width: larguraTela } = useWindowDimensions();
  // Última revisão de qualidade desta vistoria (só com conexão; sem ela a linha de revisão some).
  const [revisao, setRevisao] = useState<{ status: string; nota: number | null; revisor: string | null; respondidaEm: string | null } | null>(null);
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

  useEffect(() => {
    if (!id || !isConnected) return;
    let cancelado = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('revisoes_qe')
          .select('ciclo, status, nota, revisor_nome, respondida_em')
          .eq('vistoria_id', id as string)
          .order('ciclo', { ascending: false })
          .limit(1);
        if (cancelado || error || !Array.isArray(data) || data.length === 0) return;
        const r = data[0] as { status: string; nota?: number | null; revisor_nome?: string | null; respondida_em?: string | null };
        setRevisao({ status: r.status, nota: r.nota ?? null, revisor: r.revisor_nome ?? null, respondidaEm: r.respondida_em ?? null });
      } catch { /* sem a revisão, o detalhe segue como está */ }
    })();
    return () => { cancelado = true; };
  }, [id, isConnected]);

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
          endereco: descreverEndereco(local.endereco_rua, local.endereco_numero, local.endereco_bairro, referenciaDoLocal(local.respostas_json), ' — '),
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
  const doVistoriador = vistoriaClassificadaPeloVistoriador(vistoria.formularioId, vistoria.calculoRisco);
  const endereco = vistoria.endereco || `${vistoria.enderecoRua || ''}, ${vistoria.enderecoNumero || ''} — ${vistoria.enderecoBairro || ''}`;
  const hasCoords = hasValidCoordinates(vistoria.latitude, vistoria.longitude);

  const pendenteSync = vistoria.status === 'Pendente Sync';
  const ultimaCiencia = acknowledgementHistory[0];
  const cienciaRotulo = ultimaCiencia ? ({
    not_collected: 'Não coletada',
    pending_sync: 'Pendente de envio',
    confirmed: 'Confirmada',
    refused: 'Recusada',
    unable_to_sign: 'Impossibilidade',
    superseded: 'Substituída',
    sync_failed: 'Falha de envio',
    document_blocked: 'Documento bloqueado',
  } as Record<string, string>)[ultimaCiencia.historyStatus] ?? 'Registrada' : null;
  const revisaoRotulo = revisao ? ({ aprovada: 'Aprovada', devolvida: 'Devolvida', pendente: 'Em revisão' } as Record<string, string>)[revisao.status] ?? 'Em revisão' : null;
  const revisaoVariante = revisao?.status === 'aprovada' ? 'success' : revisao?.status === 'devolvida' ? 'error' : 'warning';
  const formularioNome = (ASSETS as Record<string, { titulo?: string; versao?: number }>)[vistoria.formularioId ?? '']?.titulo;
  const tamanhoFoto = Math.floor((larguraTela - 32 - 16) / 3);
  const dataCurta = (iso?: string | null) => (iso ? formatarDataHora(iso) : '');
  const bairro = vistoria.enderecoBairro ? `${vistoria.enderecoBairro}` : '';
  const enderecoCurto = vistoria.enderecoRua ? `${vistoria.enderecoRua}, ${vistoria.enderecoNumero || 's/n'}` : endereco;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title={vistoria.protocolo || 'Vistoria'}
        backLabel="Vistorias"
        onBack={() => safeBack('/(panel)/inspecoes')}
        actionIcon="more-horizontal"
        actionLabel="Mais ações da vistoria"
        onAction={() => setMenuAberto(true)}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      {/* Modal foto ampliada */}
      <InspectionPhotoViewer key={fotoAmpliada ?? 'closed'} uri={fotoAmpliada} onClose={() => setFotoAmpliada(null)} />

      <ActionMenu
        visible={menuAberto}
        title="Mais ações"
        onDismiss={() => setMenuAberto(false)}
        actions={[
          ...(!pendenteSync ? [{ key: 'laudo', label: 'Abrir laudo técnico', icon: 'file-text' as const, onPress: () => { setMenuAberto(false); router.push(`/(panel)/inspecoes/laudo?id=${id}`); } }] : []),
          ...(pendenteSync ? [{ key: 'excluir', label: 'Excluir registro local', icon: 'trash-2' as const, destructive: true, onPress: () => { setMenuAberto(false); handleDeleteLocal(); } }] : []),
        ]}
      />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Risco em destaque, sem cartão: selo oficial R1–R4; formulário de árvore mostra só o resultado da metodologia própria */}
        <View
          style={styles.nivelRow}
          accessible
          accessibilityLabel={`${isAvaliacaoArvore ? 'Resultado da avaliação' : 'Nível de risco'}: ${nivel}${doVistoriador ? ', classificação do vistoriador' : vistoria.pontuacaoTotal != null ? `, ${formatarPontuacaoRisco(vistoria.pontuacaoTotal)} pontos` : ''}`}
        >
          {isAvaliacaoArvore
            ? <IconTile icon="feather" color="green" size={56} />
            : <RiskBadge code={normalizarNivelRisco(riskCode).toUpperCase() as RiskCode} size={56} />}
          <View style={styles.nivelCopy}>
            <Text style={[TextStyles.title2, { color: theme.text }]} numberOfLines={2}>{nivel}</Text>
            {doVistoriador ? <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>Classificação do vistoriador</Text> : null}
            <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={1}>{[enderecoCurto, bairro].filter(Boolean).join(' · ')}</Text>
            <View style={styles.chips}>
              <Badge
                label={pendenteSync ? 'Aguardando sincronização' : vistoria.status === 'em_andamento' ? 'Em andamento' : vistoria.status === 'concluida' ? 'Concluída' : 'Registrada'}
                variant={pendenteSync ? 'warning' : 'success'}
                size="sm"
              />
              {formularioNome ? <Badge label={formularioNome} variant="neutral" size="sm" /> : null}
            </View>
          </View>
          {vistoria.pontuacaoTotal != null && !doVistoriador && (
            <View style={styles.pontos}>
              <Text style={[TextStyles.title1, TabularNums, { color: theme.text }]}>{formatarPontuacaoRisco(vistoria.pontuacaoTotal)}</Text>
              <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>pontos</Text>
            </View>
          )}
        </View>

        {pendenteSync && (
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

        <InsetGroup header="Situação">
          <InsetRow
            title="Envio ao painel"
            subtitle={pendenteSync ? 'Aguardando sincronização' : 'Sincronização concluída'}
            trailing={<Badge label={pendenteSync ? 'Pendente' : 'Sincronizada'} variant={pendenteSync ? 'warning' : 'success'} size="sm" />}
          />
          {revisaoRotulo ? (
            <InsetRow
              title="Revisão de qualidade"
              subtitle={[revisao?.nota != null ? `Nota ${revisao.nota}/10` : null, revisao?.revisor].filter(Boolean).join(' · ') || undefined}
              trailing={(
                <View style={styles.situacaoFim}>
                  <Badge label={revisaoRotulo} variant={revisaoVariante} size="sm" />
                  {revisao?.respondidaEm ? <Text style={[TextStyles.footnote, TabularNums, { color: theme.textSecondary }]}>{dataCurta(revisao.respondidaEm)}</Text> : null}
                </View>
              )}
            />
          ) : null}
          <InsetRow
            title="Ciência do morador"
            subtitle={ultimaCiencia?.event?.protocol ?? (ultimaCiencia ? undefined : 'Disponível após gerar o laudo')}
            trailing={<Badge label={cienciaRotulo ?? 'Aguardando'} variant={ultimaCiencia?.historyStatus === 'confirmed' ? 'success' : ultimaCiencia ? 'warning' : 'neutral'} size="sm" />}
          />
        </InsetGroup>

        {vistoria.fotosUrls && vistoria.fotosUrls.length > 0 && (
          <View>
            <View style={styles.fotosTopo}>
              <Text accessibilityRole="header" style={[TextStyles.title3, { color: theme.text }]}>Fotos</Text>
              <Pressable onPress={() => router.push(`/(panel)/inspecoes/foto?id=${id}`)} accessibilityRole="button" hitSlop={8}>
                <Text style={[TextStyles.body, { color: theme.primaryText }]}>Ver tudo</Text>
              </Pressable>
            </View>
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
                  <Image source={{ uri: url }} style={[styles.fotoThumb, { width: tamanhoFoto, height: tamanhoFoto }]} resizeMode="cover" />
                </Pressable>
              ))}
            </ScrollView>
            <Text style={[TextStyles.footnote, styles.fotoNota, { color: theme.textSecondary }]}>Com carimbo de GPS e hora</Text>
          </View>
        )}

        <InsetGroup header="Dados da vistoria">
          <InsetRow title="Endereço" subtitle={bairro || undefined} value={enderecoCurto} />
          <InsetRow title="Município" value={vistoria.municipio || '—'} />
          <InsetRow title="Responsável" value={vistoria.responsavelNome || '—'} />
          <InsetRow title="Agente" value={vistoria.agenteNome || '—'} />
          <InsetRow title="Data" value={formatarDataHora(vistoria.dataVistoria)} />
          {formularioNome ? <InsetRow title="Formulário" value={formularioNome} /> : null}
          {hasCoords ? <InsetRow title="GPS" value={`${Number(vistoria.latitude).toFixed(6)}, ${Number(vistoria.longitude).toFixed(6)}`} /> : null}
        </InsetGroup>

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
                document_blocked: 'Documento bloqueado · ciência preservada no aparelho',
              }[historyStatus];
              const detalhe = [
                statusLabel,
                document.syncBlockCode ? documentBlockedMessage(document.syncBlockCode) : null,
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

        <InsetGroup header="Documentos e evidências">
          <InsetRow
            title="Laudo técnico"
            subtitle={pendenteSync ? 'Sincronize para gerar o documento' : 'Visualizar, exportar e coletar ciência'}
            leading={<IconTile icon="file-text" color="blue" size={32} />}
            disabled={pendenteSync}
            onPress={() => router.push(`/(panel)/inspecoes/laudo?id=${id}`)}
          />
          <InsetRow
            title="Resultado, revisão e ciência"
            subtitle="Pendências, documento e ciência"
            leading={<IconTile icon="check-square" color="green" size={32} />}
            onPress={() => router.push({ pathname: '/(panel)/inspecoes/resultado', params: { id: String(id) } })}
          />
          <InsetRow
            title="Relatório personalizado"
            subtitle="Editar conteúdo técnico e exportar PDF"
            leading={<IconTile icon="edit-3" color="orange" size={32} />}
            onPress={() => router.push('/(panel)/inspecoes/relatorio')}
          />
          <InsetRow
            title="Fotos e evidências"
            subtitle="Revisar e adicionar registros"
            value={vistoria.fotosUrls?.length ? String(vistoria.fotosUrls.length) : undefined}
            leading={<IconTile icon="camera" color="gray" size={32} />}
            onPress={() => router.push(`/(panel)/inspecoes/foto?id=${id}`)}
          />
        </InsetGroup>
      </ScrollView>

      {hasCoords ? (
        <View style={[styles.rodape, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}>
          <Button
            label="Traçar rota até o local"
            size="lg"
            fullWidth
            iconLeft={<Feather name="compass" size={18} color={theme.onPrimary} />}
            onPress={() => tracarRota(vistoria.latitude!, vistoria.longitude!)}
          />
        </View>
      ) : null}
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
  nivelRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16 },
  pontos: { alignItems: 'flex-end' },
  situacaoFim: { alignItems: 'flex-end', gap: 2 },
  fotosTopo: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 8 },
  fotoNota: { marginLeft: 16, marginTop: 6 },
  rodape: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing[4], paddingTop: Spacing[3] },
  nivelCopy: { flex: 1, minWidth: 0 },
  group: { marginHorizontal: 16 },
  groupHeader: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: 16, marginBottom: 6 },
  fotoRow: { gap: 8, paddingHorizontal: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  fotoThumb: { borderRadius: SpacingAlias.radiusMd },
});
