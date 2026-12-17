import { mergePendingInspectionArchiveState } from '../../../services/InspectionListMerge';
import { hideDeletedInspections } from '../../../services/DeletedInspections';
import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, TextInput, Alert } from 'react-native';
import { canDiscardUnsynchronizedInspection } from '../../../services/InspectionDocumentPolicy';
import { OwnerInspectionArchiveAction } from '../../../components/OwnerInspectionArchiveAction';
import { ExcluirVistoriasModal } from '../../../components/ExcluirVistoriasModal';
import { InspectionMetadata } from '../../../components/InspectionMetadata';
import { assessInspectionMedia } from '../../../utils/inspectionMedia';
import { useTheme } from '../../../context/ThemeContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useAuth } from '../../../context/AuthContext';
import { useTraining } from '../../../context/TrainingContext';
import {
  ActionMenu,
  AppHeader,
  Badge,
  Button,
  ConfirmSheet,
  EmptyState,
  ErrorState,
  IconTile,
  LargeTitle,
  LoadingState,
  OptionSheet,
  RISK_LABELS,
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
import { referenciaDoLocal } from '../../../utils/localVistoria';

type ListFilter = 'a_fazer' | 'enviadas' | 'todas' | 'arquivadas';
type RiscoFiltro = 'todos' | 'r1' | 'r2' | 'r3' | 'r4' | 'r3r4';
type Ordem = 'recentes' | 'antigas' | 'risco';
type Linha = { tipo: 'secao'; id: string; titulo: string; dia?: string; total?: number } | { tipo: 'vistoria'; id: string; item: VistoriaLocal; primeira: boolean; ultima: boolean };
const ORDEM_LABEL: Record<Ordem, string> = { recentes: 'Mais recentes', antigas: 'Mais antigas', risco: 'Maior risco' };

function tituloDia(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Sem data';
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const dia = new Date(d); dia.setHours(0, 0, 0, 0);
  const diff = Math.round((hoje.getTime() - dia.getTime()) / 86400000);
  const data = d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', ...(d.getFullYear() !== hoje.getFullYear() ? { year: 'numeric' } : {}) });
  if (diff === 0) return `Hoje · ${data}`;
  if (diff === 1) return `Ontem · ${data}`;
  return data;
}

// ─── Card memoizado ────────────────────────────────────────────────────────
interface InspecaoCardProps {
  item: VistoriaLocal;
  theme: any;
  onDeleteLocal: (item: VistoriaLocal) => void;
  onMenu: (item: VistoriaLocal) => void;
  trainingMode?: boolean;
  /** uid de quem está usando o aparelho: o nome do agente só aparece nas vistorias de outras pessoas. */
  currentUid?: string;
  /** Modo de seleção para excluir várias; indefinido fora dele. */
  selecionada?: boolean;
  onSelecionar?: (id: string) => void;
  /** Revisão de qualidade mais recente devolvida (vem do servidor; sem conexão não há). */
  devolvida?: Devolvida;
}

interface Devolvida { parecer: string | null; revisor: string | null }

/** Hora da coleta (HH:MM) quando o registro a tem; senão vazio. */
function horaDaColeta(iso?: string | null): string {
  if (!iso || !/[T ]\d{2}:\d{2}/.test(iso)) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

const InspecaoCard = React.memo(({ item, theme, onDeleteLocal, onMenu, trainingMode = false, currentUid, devolvida, selecionada, onSelecionar }: InspecaoCardProps) => {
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
    ? `${item.endereco_rua}, ${item.endereco_numero || 's/n'}`
    : referenciaDoLocal(item.respostas_json) || 'Endereço não informado';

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
      onPress={onSelecionar ? () => onSelecionar(item.id) : openInspection}
      accessibilityRole={onSelecionar ? 'checkbox' : 'button'}
      accessibilityState={onSelecionar ? { checked: Boolean(selecionada) } : undefined}
    >
      {onSelecionar ? <Feather name={selecionada ? 'check-circle' : 'circle'} size={24} color={selecionada ? theme.primary : theme.textSecondary} /> : null}
      {item.formulario_id === 'avaliacao_arvore_cbmmg_v1'
        ? <IconTile icon="feather" color="green" size={36} />
        : <RiskBadge code={riskCode} />}

      <View style={styles.rowCopy}>
        <View style={styles.rowTop}>
          <Text style={[styles.level, { color: theme.text, flex: 1 }]} numberOfLines={2}>{address}</Text>
          <Text style={[styles.points, TabularNums, { color: theme.textSecondary }]}>{horaDaColeta(item.data_vistoria)}</Text>
        </View>
        <Text style={[styles.municipality, { color: theme.textSecondary }]} numberOfLines={1}>
          {[item.endereco_bairro || item.municipio || 'Município não informado', apresentacao.label].join(' · ')}
        </Text>
        {/* Linha própria: InspectionMetadata usa flex: 1 e precisa de um pai em linha. */}
        <View style={styles.metadataRow}>
          <InspectionMetadata
            compact
            agent={currentUid && item.agente_uid === currentUid ? null : item.agente_nome}
            date={item.data_vistoria}
            protocol={item.protocolo}
            id={item.id}
            color={theme.textSecondary}
          />
        </View>

        <View style={styles.statusRow}>
          {devolvida && !item.owner_archived_at
            ? <Badge label="Devolvida" variant="error" size="sm" />
            : <Badge label={item.owner_archived_at ? 'Arquivada' : syncLabel} variant={item.owner_archived_at ? 'neutral' : syncVariant} size="sm" />}
        </View>

        {devolvida && !item.owner_archived_at ? (
          <View style={styles.devolvidaBox}>
            {devolvida.revisor ? <Text style={[styles.devolvidaAutor, { color: theme.errorText }]} numberOfLines={1}>{devolvida.revisor} · controle de qualidade</Text> : null}
            {devolvida.parecer ? <Text style={[styles.municipality, { color: theme.text }]} numberOfLines={3}>{devolvida.parecer}</Text> : null}
            <Pressable onPress={openInspection} accessibilityRole="button" style={[styles.devolvidaBtn, { backgroundColor: theme.errorLight }]}>
              <Text style={[TextStyles.subhead, { color: theme.errorText, fontWeight: '600' }]}>Ver devolução</Text>
              <Feather name="chevron-right" size={16} color={theme.errorText} />
            </Pressable>
          </View>
        ) : null}

        {hasErro && item.erro_sync ? (
          <Text style={[styles.syncError, { color: theme.errorText }]}>
            {item.erro_sync}
          </Text>
        ) : null}
      </View>

      <Pressable
        onPress={(event) => { event.stopPropagation(); onMenu(item); }}
        hitSlop={8}
        style={styles.rowMenu}
        accessibilityRole="button"
        accessibilityLabel="Mais ações da vistoria"
      >
        <Feather name="more-horizontal" size={22} color={theme.primary} />
      </Pressable>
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
  const filtroInicialAplicado = useRef(false);
  const [menuItem, setMenuItem] = useState<VistoriaLocal | null>(null);
  const [risco, setRisco] = useState<RiscoFiltro>('todos');
  const [ordem, setOrdem] = useState<Ordem>('recentes');
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [devolvidas, setDevolvidas] = useState<Map<string, Devolvida>>(new Map());
  const [selecao, setSelecao] = useState<Set<string> | null>(null);
  const [excluirIds, setExcluirIds] = useState<string[] | null>(null);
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

      setVistorias(isolatedMode ? locais : await hideDeletedInspections(locais, { semConsultar: true }));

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

          setVistorias(await hideDeletedInspections(merged));
        }
        // Devolvidas: revisão de qualidade mais recente de cada vistoria do agente, a mesma consulta do Início.
        try {
          const { data: revisoes, error: revError } = await supabase
            .from('revisoes_qe')
            .select('vistoria_id, ciclo, status, parecer, revisor_nome, vistorias!inner("agenteUid")')
            .eq('vistorias.agenteUid', perfil.uid);
          if (!revError && Array.isArray(revisoes)) {
            const ultima = new Map<string, { ciclo: number; status: string; parecer: string | null; revisor: string | null }>();
            for (const row of revisoes as { vistoria_id: string; ciclo: number; status: string; parecer?: string | null; revisor_nome?: string | null }[]) {
              const atual = ultima.get(row.vistoria_id);
              if (!atual || row.ciclo > atual.ciclo) ultima.set(row.vistoria_id, { ciclo: row.ciclo, status: row.status, parecer: row.parecer ?? null, revisor: row.revisor_nome ?? null });
            }
            const mapa = new Map<string, Devolvida>();
            ultima.forEach((item, id) => { if (item.status === 'devolvida') mapa.set(id, { parecer: item.parecer, revisor: item.revisor }); });
            setDevolvidas(mapa);
          }
        } catch { /* sem a revisão, a lista segue como está */ }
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
      Alert.alert('Registro já enviado', 'Preserve os anexos pendentes. Use “Excluir vistoria” para mandar para a lixeira.');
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
      // A fazer = ainda não enviadas, mais as devolvidas pelo controle de qualidade (quando carregadas).
      const matchesFilter = (filter === 'todas' && !item.owner_archived_at)
        || (filter === 'arquivadas' && Boolean(item.owner_archived_at))
        || (filter === 'a_fazer' && (item.sincronizado === 0 || devolvidas.has(item.id)) && !item.owner_archived_at)
        || (filter === 'enviadas' && item.sincronizado !== 0 && !item.owner_archived_at);
      if (!matchesFilter) return false;
      const nivelItem = apresentacao.nivelCompatibilidade.toLowerCase();
      if (risco === 'r3r4' ? !['r3', 'r4'].includes(nivelItem) : risco !== 'todos' && nivelItem !== risco) return false;
      if (!normalizedQuery) return true;

      return [
        item.endereco_rua,
        item.endereco_bairro,
        referenciaDoLocal(item.respostas_json),
        item.protocolo,
        item.municipio,
        item.agente_nome,
        item.responsavel_nome,
      ].some((value) => value?.toLocaleLowerCase('pt-BR').includes(normalizedQuery));
    }).sort((a, b) => {
      if (ordem === 'risco') {
        const na = Number(String(a.nivel_risco ?? '').replace(/\D/g, '')) || 0;
        const nb = Number(String(b.nivel_risco ?? '').replace(/\D/g, '')) || 0;
        if (nb !== na) return nb - na;
      }
      const da = Date.parse(a.data_vistoria) || 0;
      const db = Date.parse(b.data_vistoria) || 0;
      return ordem === 'antigas' ? da - db : db - da;
    });
  }, [filter, query, vistorias, risco, ordem, devolvidas]);

  const contagemSegmentos = useMemo(() => {
    const ativas = vistorias.filter(v => !v.owner_archived_at);
    return { aFazer: ativas.filter(v => v.sincronizado === 0 || devolvidas.has(v.id)).length, enviadas: ativas.filter(v => v.sincronizado !== 0).length };
  }, [vistorias, devolvidas]);

  // Abre em "A fazer" quando há o que enviar; sem pendências, em "Todas" (lista vazia não ajuda em campo).
  useEffect(() => {
    if (loading || filtroInicialAplicado.current) return;
    filtroInicialAplicado.current = true;
    if (contagemSegmentos.aFazer > 0) setFilter('a_fazer');
  }, [loading, contagemSegmentos.aFazer]);

  const contagemRisco = useMemo(() => {
    const contagem: Record<'r1' | 'r2' | 'r3' | 'r4', number> = { r1: 0, r2: 0, r3: 0, r4: 0 };
    for (const item of vistorias) {
      if (item.owner_archived_at || item.formulario_id === 'avaliacao_arvore_cbmmg_v1') continue;
      const nivel = resolverApresentacaoRisco({ formularioId: item.formulario_id, pontuacao: item.pontuacao_total, nivelRisco: item.nivel_risco, calculoRisco: item.calculo_json })
        .nivelCompatibilidade.toLowerCase() as keyof typeof contagem;
      if (nivel in contagem) contagem[nivel] += 1;
    }
    return contagem;
  }, [vistorias]);

  // Seções por dia (ordem por data); por risco, uma lista só.
  const linhas = useMemo<Linha[]>(() => {
    const out: Linha[] = [];
    let atual = '';
    let bloco: Linha[] = [];
    const fecha = () => {
      bloco.forEach((linha, i) => {
        if (linha.tipo === 'vistoria') { linha.primeira = i === 0; linha.ultima = i === bloco.length - 1; }
      });
      const secao = out[out.length - 1];
      if (secao && secao.tipo === 'secao' && secao.total === undefined) secao.total = bloco.length;
      out.push(...bloco);
      bloco = [];
    };
    for (const item of filteredVistorias) {
      const titulo = ordem === 'risco' ? '' : tituloDia(item.data_vistoria);
      if (titulo !== atual || (out.length === 0 && bloco.length === 0)) {
        fecha();
        atual = titulo;
        if (titulo) out.push({ tipo: 'secao', id: `secao-${titulo}`, titulo });
      }
      bloco.push({ tipo: 'vistoria', id: item.id, item, primeira: false, ultima: false });
    }
    fecha();
    return out;
  }, [filteredVistorias, ordem]);
  const filtrosAtivos = (risco !== 'todos' ? 1 : 0) + (ordem !== 'recentes' ? 1 : 0);
  const subtituloLista = isolatedMode
    ? 'Histórico do treinamento'
    : `${vistorias.length} registro${vistorias.length === 1 ? '' : 's'} na operação${pendentesCount > 0 ? ` · ${pendentesCount} na fila` : ''}`;

  const podeExcluir = profile?.role === 'owner' && !isolatedMode;
  const noServidor = (item: VistoriaLocal) => item.sincronizado === 1 || Boolean(item.protocolo);
  const alternarSelecao = useCallback((id: string) => setSelecao(atual => {
    const nova = new Set(atual ?? []);
    if (!nova.delete(id)) nova.add(id);
    return nova;
  }), []);
  // Só o que está na tela: um filtro não pode esconder algo que será excluído.
  const selecionadas = selecao ? filteredVistorias.filter(item => selecao.has(item.id)).map(item => item.id) : [];

  // Lista agrupada inset: cada célula desenha sua parte do grupo para manter a virtualização.
  const renderItem = useCallback(({ item: linha }: { item: Linha }) => {
    if (linha.tipo === 'secao') {
      return <Text accessibilityRole="header" style={[styles.sectionHeader, { color: theme.textSecondary }]}>{linha.total != null ? `${linha.titulo} · ${linha.total}` : linha.titulo}</Text>;
    }
    const { item } = linha;
    return (
      <View
        style={[
          styles.cell,
          { backgroundColor: theme.surface },
          linha.primeira && styles.cellFirst,
          linha.ultima && styles.cellLast,
        ]}
      >
        {!linha.primeira ? <View style={[styles.separator, { backgroundColor: theme.divider }]} /> : null}
        <InspecaoCard item={item} theme={theme} onDeleteLocal={handleDeleteLocal} onMenu={setMenuItem} trainingMode={isolatedMode} currentUid={activeProfile?.uid} devolvida={devolvidas.get(item.id)} selecionada={selecao?.has(item.id)} onSelecionar={selecao && podeExcluir && noServidor(item) ? alternarSelecao : undefined} />
        {podeExcluir && !selecao && noServidor(item) && item.owner_archived_at ? (
          <OwnerInspectionArchiveAction inspectionId={item.id} archived onUpdated={async () => { if (activeProfile) await fetchVistorias(activeProfile); }} />
        ) : null}
      </View>
    );
  }, [theme, handleDeleteLocal, isolatedMode, profile?.role, activeProfile, isConnected, devolvidas, podeExcluir, selecao, alternarSelecao]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {vistoriasEhAba ? (
        <LargeTitle
          title="Vistorias"
          subtitle={subtituloLista}
          style={{ paddingTop: insets.top }}
          trailing={(
            <View style={styles.headerActions}>
              <Pressable
                onPress={() => setFiltrosAbertos(true)}
                style={({ pressed }) => [styles.headerButton, pressed && (reduzirMovimento ? styles.pressedFade : styles.pressed)]}
                accessibilityRole="button"
                accessibilityLabel={filtrosAtivos ? `Filtros, ${filtrosAtivos} ativo${filtrosAtivos === 1 ? '' : 's'}` : 'Filtros'}
              >
                <Feather name="sliders" size={22} color={theme.primary} />
              </Pressable>
              <Pressable
                onPress={() => router.push('/(panel)/inspecoes/dados-iniciais')}
                style={({ pressed }) => [styles.headerButton, pressed && (reduzirMovimento ? styles.pressedFade : styles.pressed)]}
                accessibilityRole="button"
                accessibilityLabel="Nova vistoria"
              >
                <Feather name="plus" size={26} color={theme.primary} />
              </Pressable>
            </View>
          )}
        />
      ) : (
        <View style={{ paddingTop: insets.top }}>
          <AppHeader
            large
            title="Vistorias"
            subtitle={subtituloLista}
            backLabel="Mais"
            onBack={() => safeBack('/(panel)')}
            secondaryIcon="sliders"
            secondaryLabel="Filtros"
            onSecondary={() => setFiltrosAbertos(true)}
            actionIcon="plus"
            actionLabel="Nova vistoria"
            onAction={() => router.push('/(panel)/inspecoes/dados-iniciais')}
          />
        </View>
      )}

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
          data={linhas}
          keyExtractor={(linha) => linha.id}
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
                  { value: 'a_fazer', label: `A fazer · ${contagemSegmentos.aFazer}` },
                  { value: 'enviadas', label: `Enviadas · ${contagemSegmentos.enviadas}` },
                  { value: 'todas', label: 'Todas' },
                  ...(profile?.role === 'owner' ? [{ value: 'arquivadas' as const, label: 'Arquivadas' }] : []),
                ]}
              />

              {podeExcluir && isConnected && filteredVistorias.some(noServidor) ? (
                selecao ? (
                  <View style={{ gap: Spacing[2] }}>
                    <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>Toque nas vistorias que quer excluir.</Text>
                    <Button
                      label={selecionadas.length ? `Excluir ${selecionadas.length} ${selecionadas.length === 1 ? 'vistoria' : 'vistorias'}` : 'Nenhuma selecionada'}
                      variant="danger" disabled={!selecionadas.length} onPress={() => setExcluirIds(selecionadas)} fullWidth
                    />
                    <Button label="Cancelar seleção" variant="ghost" onPress={() => setSelecao(null)} fullWidth />
                  </View>
                ) : (
                  <Button label="Selecionar para excluir" variant="ghost" onPress={() => setSelecao(new Set())} iconLeft={<Feather name="trash-2" size={18} color={theme.primary} />} fullWidth />
                )
              ) : null}

              {filtrosAtivos ? (
                <Text style={[styles.resultsLabel, { color: theme.textSecondary }]}>
                  Filtros: {[risco !== 'todos' ? (risco === 'r3r4' ? 'R3 e R4' : risco.toUpperCase()) : null, ordem !== 'recentes' ? ORDEM_LABEL[ordem].toLocaleLowerCase('pt-BR') : null].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
            </View>
          }
          removeClippedSubviews
          maxToRenderPerBatch={10}
          windowSize={10}
          initialNumToRender={10}
          ListEmptyComponent={
            <EmptyState
              icon={query || filter !== 'todas' || risco !== 'todos' ? 'search' : 'clipboard'}
              title={query || filter !== 'todas' || risco !== 'todos' ? 'Nenhum resultado' : 'Nenhuma vistoria registrada'}
              description={query || filter !== 'todas' || risco !== 'todos'
                ? 'Tente ajustar a busca ou selecionar outro filtro.'
                : 'Registre a primeira vistoria para iniciar o histórico técnico.'}
              actionLabel={query || filter !== 'todas' || risco !== 'todos' ? 'Limpar filtros' : 'Nova vistoria'}
              onAction={() => {
                if (query || filter !== 'todas' || risco !== 'todos') {
                  setQuery('');
                  setFilter('todas');
                  setRisco('todos');
                } else {
                  router.push('/(panel)/inspecoes/dados-iniciais');
                }
              }}
            />
          }
        />
      )}

      <OptionSheet
        visible={filtrosAbertos}
        title="Filtros"
        description="Risco e ordem da lista"
        options={[
          { key: 'risco:todos', title: 'Todos os níveis', selected: risco === 'todos', icon: 'layers' },
          { key: 'risco:r3r4', title: 'R3 e R4', subtitle: `${contagemRisco.r3 + contagemRisco.r4} vistorias que pedem atenção`, selected: risco === 'r3r4' },
          ...(['r1', 'r2', 'r3', 'r4'] as const).map(nivel => ({
            key: `risco:${nivel}`,
            title: RISK_LABELS[nivel.toUpperCase() as RiskCode],
            subtitle: `${contagemRisco[nivel]} ${contagemRisco[nivel] === 1 ? 'vistoria' : 'vistorias'}`,
            selected: risco === nivel,
          })),
          ...(['recentes', 'antigas', 'risco'] as Ordem[]).map(valor => ({
            key: `ordem:${valor}`,
            title: `Ordenar: ${ORDEM_LABEL[valor].toLocaleLowerCase('pt-BR')}`,
            selected: ordem === valor,
            icon: 'bar-chart' as const,
          })),
        ]}
        onSelect={(key: string) => {
          const [tipo, valor] = key.split(':');
          if (tipo === 'risco') setRisco(valor as RiscoFiltro);
          else setOrdem(valor as Ordem);
          setFiltrosAbertos(false);
        }}
        onDismiss={() => setFiltrosAbertos(false)}
      />

      <ActionMenu
        visible={Boolean(menuItem)}
        title={menuItem?.endereco_rua || referenciaDoLocal(menuItem?.respostas_json) || 'Vistoria'}
        actions={menuItem ? [
          { key: 'abrir', label: 'Abrir vistoria', icon: 'file-text', onPress: () => router.push(`/(panel)/inspecoes/${menuItem.id}`) },
          ...(menuItem.sincronizado === 0 && canDiscardUnsynchronizedInspection(menuItem)
            ? [{ key: 'excluir', label: 'Excluir registro local', icon: 'trash-2' as const, destructive: true, onPress: () => handleDeleteLocal(menuItem) }]
            : []),
          ...(podeExcluir && isConnected && noServidor(menuItem)
            ? [{ key: 'lixeira', label: 'Excluir vistoria', icon: 'trash-2' as const, destructive: true, onPress: () => { setMenuItem(null); setExcluirIds([menuItem.id]); } }]
            : []),
        ] : []}
        onDismiss={() => setMenuItem(null)}
      />

      <ExcluirVistoriasModal
        ids={excluirIds}
        onClose={() => setExcluirIds(null)}
        onExcluidas={async (ids) => {
          const foram = new Set(ids);
          setVistorias(atual => atual.filter(item => !foram.has(item.id)));
          setSelecao(null);
          // Sobrou alguma por falha: o aviso continua aberto só com ela.
          setExcluirIds(atual => {
            const resto = atual?.filter(id => !foram.has(id)) ?? [];
            return resto.length ? resto : null;
          });
          if (activeProfile) await fetchVistorias(activeProfile);
        }}
      />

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
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerButton: { width: ComponentSize.buttonMd, height: ComponentSize.buttonMd, alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingHorizontal: Spacing[4], paddingTop: Spacing[2] },
  listHeader: { gap: Spacing[4], marginBottom: Spacing[2] },
  group: { marginHorizontal: 0 },
  searchBox: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing[2],
    borderRadius: SpacingAlias.radiusMd,
    paddingHorizontal: Spacing[3],
  },
  searchInput: { flex: 1, minHeight: 38, fontSize: FontSize.md },
  resultsLabel: { ...TextStyles.footnote, marginLeft: Spacing[4] },
  sectionHeader: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: Spacing[4], marginTop: Spacing[4], marginBottom: 6 },
  rowMenu: { width: 44, height: 44, marginRight: -12, marginTop: -6, alignItems: 'center', justifyContent: 'center' },
  filterButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  cell: { overflow: 'hidden' },
  cellFirst: { borderTopLeftRadius: SpacingAlias.radiusLg, borderTopRightRadius: SpacingAlias.radiusLg },
  cellLast: { borderBottomLeftRadius: SpacingAlias.radiusLg, borderBottomRightRadius: SpacingAlias.radiusLg },
  // 64 = 16 de margem + RiskBadge de 36 + 12 de espaço.
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 64 },
  inspectionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: Spacing[4], paddingVertical: Spacing[3] },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing[2] },
  level: { ...TextStyles.headline, flexShrink: 1 },
  points: { ...TextStyles.footnote }, // hora da coleta, à direita
  address: { ...TextStyles.headline },
  municipality: { ...TextStyles.subhead },
  metadataRow: { flexDirection: 'row', marginTop: Spacing[1] },
  devolvidaBtn: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, marginTop: 6 },
  devolvidaBox: { marginTop: 6, gap: 2 },
  devolvidaAutor: { ...TextStyles.footnote, fontWeight: '600' },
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
