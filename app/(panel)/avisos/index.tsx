import React, { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Pressable,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { destinoDoAviso, ehAvisoDeCobranca, type DestinoAviso, type InboxRow } from '../../../utils/inboxAvisos';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useNotifications } from '../../../context/NotificationContext';
import { useSubscription } from '../../../context/SubscriptionContext';
import { isInternalMobileRole } from '../../../services/AppProfileService';
import { resolveMobileOrganizationAccess } from '../../../services/MobileAccessService';
import { logger } from '../../../utils/logger';
import { supabase } from '../../../utils/supabase';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { ActionMenu, Badge, Button, EmptyState, IconTile, InsetGroup, LargeTitle, LoadingState, Segmented, StateBanner } from '../../../components/ui';
import type { TcTileColor } from '../../../constants/tokens';
import { FontSize, FontWeight, TextStyles } from '../../../constants/Typography';
import { Spacing } from '../../../constants/Spacing';
import { getNavTabs, useNavTabsInput } from '../../../components/BottomNavBar';
import { safeBack } from '../../../utils/navigationUtils';

// Comunicados municipais: lista publicados pela prefeitura (RPC decide escopo
// por organização do usuário). Leitura é registrada ao abrir o comunicado.
// O cache é isolado por usuário e organização para impedir vazamentos entre contas.
const NOTICE_REFRESH_INTERVAL_MS = 45_000;

type Severidade = 'informacao' | 'alerta' | 'emergencia';

interface ComunicadoApp {
  id: string;
  titulo: string;
  conteudo: string;
  severidade: Severidade;
  status: 'rascunho' | 'agendado' | 'publicado' | 'arquivado';
  publicado_em: string | null;
  expira_em: string | null;
  criado_em: string | null;
  lido: boolean;
  destinos: Array<{ bairro_nome: string | null; todo_municipio: boolean }>;
}

interface CampanhaInbox {
  id: string;
  titulo: string;
  conteudo: string;
  severidade: Severidade;
  criado_em: string;
  lido: boolean;
  /** Para onde o toque leva, quando o aviso traz o id (vistoria devolvida, resposta do suporte). */
  destino?: DestinoAviso | null;
}

interface InboxRpcResult {
  unread_count?: number;
  items?: InboxRow[];
}

const SEVERIDADE_LABEL: Record<Severidade, string> = {
  informacao: 'Informação',
  alerta: 'Alerta',
  emergencia: 'Emergência',
};

function formatarData(value: string | null): string {
  if (!value) return '';
  const data = new Date(value);
  if (Number.isNaN(data.getTime())) return '';
  return data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const SEVERIDADE_BADGE: Record<Severidade, 'error' | 'warning' | 'neutral'> = {
  emergencia: 'error',
  alerta: 'warning',
  informacao: 'neutral',
};

function formatarDiaMes(value: string): string {
  const data = new Date(value);
  if (Number.isNaN(data.getTime())) return '';
  return data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

/** "Hoje", "Ontem" ou dd/mm, como na lista do iOS. */
function dataRelativa(value: string | null | undefined): string {
  if (!value) return '';
  const data = new Date(value);
  if (Number.isNaN(data.getTime())) return '';
  const inicio = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dias = Math.round((inicio(new Date()) - inicio(data)) / 86400000);
  if (dias === 0) return 'Hoje';
  if (dias === 1) return 'Ontem';
  return formatarDiaMes(value);
}

function destinoLabel(destinos: ComunicadoApp['destinos']): string {
  if (destinos.some((destino) => destino.todo_municipio)) return 'Todo o município';
  const nomes = destinos
    .map((destino) => destino.bairro_nome)
    .filter((nome): nome is string => nome !== null);
  if (nomes.length === 0) return 'Todo o município';
  return nomes.length <= 2 ? nomes.join(', ') : `${nomes.slice(0, 2).join(', ')} +${nomes.length - 2}`;
}

export default function AvisosScreen() {
  const { theme } = useTheme();
  const [filtroLidos, setFiltroLidos] = useState<'todos' | 'nao_lidos'>('todos');
  // Para quem não tem Avisos na barra (owner e programador), a tela vem do sino: é empurrada e mostra "‹ Início".
  const navInput = useNavTabsInput();
  const avisosEhAba = navInput ? getNavTabs(navInput).some((t) => t.key === 'avisos') : true;
  const { profile } = useAuth();
  const { isOnlineReal } = useConnectivity();
  const { context: subscriptionContext, loading: subscriptionLoading, hasFeature } = useSubscription();
  const { atualizarBadge, hasPermission, pushSupported, solicitarPermissao } = useNotifications();
  const access = resolveMobileOrganizationAccess(profile, subscriptionContext);
  const organizationId = access.organizationId;
  const internalProfile = isInternalMobileRole(profile?.role);
  const noticesEnabled = !subscriptionContext?.features
    || !('comunicados' in subscriptionContext.features)
    || hasFeature('comunicados');
  // App: cliente individual lê na caixa 'individual'; membro de org lê 'organization'.
  const workspaceKind: 'organization' | 'individual' = profile?.organizationId ? 'organization' : 'individual';
  const noticeCacheKey = profile?.uid && organizationId
    ? `@tcs_avisos_${profile.uid}_${organizationId}`
    : null;
  const pendingReadsKey = profile?.uid && organizationId
    ? `@tcs_avisos_leituras_${profile.uid}_${organizationId}`
    : null;
  const campanhasCacheKey = profile?.uid ? `@tcs_avisos_campanhas_${profile.uid}` : null;
  const campanhasReadsKey = profile?.uid ? `@tcs_avisos_campanhas_leituras_${profile.uid}` : null;
  // Cadastro de comunicado é exclusivo do painel web; no app apenas
  // admin/master podem disparar um aviso já publicado nas comunidades.
  const podeDisparar = profile?.role === 'admin' || profile?.role === 'master_admin' || profile?.role === 'owner';
  const [disparando, setDisparando] = useState<string | null>(null);
  const [resultadoDisparo, setResultadoDisparo] = useState<string | null>(null);
  const bottomPadding = useBottomTabPadding();
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [comunicados, setComunicados] = useState<ComunicadoApp[]>([]);
  const [campanhas, setCampanhas] = useState<CampanhaInbox[]>([]);
  const [selecionado, setSelecionado] = useState<ComunicadoApp | CampanhaInbox | null>(null);
  const [pedindoPermissao, setPedindoPermissao] = useState(false);

  const ativarNotificacoes = useCallback(async () => {
    if (pedindoPermissao) return;
    setPedindoPermissao(true);
    try {
      await solicitarPermissao();
    } catch (excecao) {
      logger.warn('notifications', 'Não foi possível ativar as notificações do aparelho', excecao);
      setErro('Não foi possível ativar as notificações. Confira sua conexão e tente novamente.');
    } finally {
      setPedindoPermissao(false);
    }
  }, [pedindoPermissao, solicitarPermissao]);

  const persistirComunicados = useCallback(async (lista: ComunicadoApp[]) => {
    if (!noticeCacheKey) return;
    try {
      await AsyncStorage.setItem(noticeCacheKey, JSON.stringify(lista));
    } catch (excecao) {
      logger.warn('notifications', 'Não foi possível atualizar o cache dos avisos', excecao);
    }
  }, [noticeCacheKey]);

  const carregarCache = useCallback(async (): Promise<ComunicadoApp[] | null> => {
    if (!noticeCacheKey) return null;
    try {
      const raw = await AsyncStorage.getItem(noticeCacheKey);
      const cached = raw ? JSON.parse(raw) as unknown : null;
      if (!Array.isArray(cached)) return null;
      const lista = cached as ComunicadoApp[];
      setComunicados(lista);
      return lista;
    } catch {
      return null;
    }
  }, [noticeCacheKey]);

  const carregarLeiturasPendentes = useCallback(async (): Promise<string[]> => {
    if (!pendingReadsKey) return [];
    try {
      const raw = await AsyncStorage.getItem(pendingReadsKey);
      const parsed = raw ? JSON.parse(raw) as unknown : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((id): id is string => typeof id === 'string');
    } catch {
      return [];
    }
  }, [pendingReadsKey]);

  const salvarLeiturasPendentes = useCallback(async (ids: string[]) => {
    if (!pendingReadsKey) return;
    if (ids.length === 0) {
      await AsyncStorage.removeItem(pendingReadsKey);
      return;
    }
    await AsyncStorage.setItem(pendingReadsKey, JSON.stringify([...new Set(ids)]));
  }, [pendingReadsKey]);

  const enfileirarLeitura = useCallback(async (id: string) => {
    const atuais = await carregarLeiturasPendentes();
    await salvarLeiturasPendentes([...atuais, id]);
  }, [carregarLeiturasPendentes, salvarLeiturasPendentes]);

  const sincronizarLeiturasPendentes = useCallback(async () => {
    const pendentes = await carregarLeiturasPendentes();
    if (!pendentes.length) return;

    const restantes: string[] = [];
    for (const comunicadoId of pendentes) {
      try {
        const { error } = await supabase.rpc('portal_register_comunicado_leitura', {
          p_comunicado_id: comunicadoId,
        });
        if (error) restantes.push(comunicadoId);
      } catch {
        restantes.push(comunicadoId);
      }
    }

    await salvarLeiturasPendentes(restantes);
  }, [carregarLeiturasPendentes, salvarLeiturasPendentes]);

  const persistirCampanhas = useCallback(async (lista: CampanhaInbox[]) => {
    if (!campanhasCacheKey) return;
    try {
      await AsyncStorage.setItem(campanhasCacheKey, JSON.stringify(lista));
    } catch (excecao) {
      logger.warn('notifications', 'Não foi possível atualizar o cache dos avisos do sistema', excecao);
    }
  }, [campanhasCacheKey]);

  const carregarCacheCampanhas = useCallback(async (): Promise<CampanhaInbox[] | null> => {
    if (!campanhasCacheKey) return null;
    try {
      const raw = await AsyncStorage.getItem(campanhasCacheKey);
      const cached = raw ? JSON.parse(raw) as unknown : null;
      if (!Array.isArray(cached)) return null;
      return cached as CampanhaInbox[];
    } catch {
      return null;
    }
  }, [campanhasCacheKey]);

  const carregarLeiturasCampanhasPendentes = useCallback(async (): Promise<string[]> => {
    if (!campanhasReadsKey) return [];
    try {
      const raw = await AsyncStorage.getItem(campanhasReadsKey);
      const parsed = raw ? JSON.parse(raw) as unknown : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((id): id is string => typeof id === 'string');
    } catch {
      return [];
    }
  }, [campanhasReadsKey]);

  const salvarLeiturasCampanhasPendentes = useCallback(async (ids: string[]) => {
    if (!campanhasReadsKey) return;
    if (ids.length === 0) {
      await AsyncStorage.removeItem(campanhasReadsKey);
      return;
    }
    await AsyncStorage.setItem(campanhasReadsKey, JSON.stringify([...new Set(ids)]));
  }, [campanhasReadsKey]);

  const enfileirarLeituraCampanha = useCallback(async (id: string) => {
    const atuais = await carregarLeiturasCampanhasPendentes();
    await salvarLeiturasCampanhasPendentes([...atuais, id]);
  }, [carregarLeiturasCampanhasPendentes, salvarLeiturasCampanhasPendentes]);

  const sincronizarLeiturasCampanhasPendentes = useCallback(async () => {
    const pendentes = await carregarLeiturasCampanhasPendentes();
    if (!pendentes.length) return;
    const restantes: string[] = [];
      for (const eventId of pendentes) {
      try {
        const { error } = await supabase.rpc('mark_inbox_message_read', {
          p_event_id: eventId,
          p_workspace_kind: workspaceKind,
        });
        if (error) restantes.push(eventId);
      } catch {
        restantes.push(eventId);
      }
    }
    await salvarLeiturasCampanhasPendentes(restantes);
  }, [carregarLeiturasCampanhasPendentes, salvarLeiturasCampanhasPendentes, workspaceKind]);

  // Inclui TODOS os módulos do inbox (campanhas, QE, suporte, cobrança, retenção…),
  // não só 'notifications' — antes, avisos operacionais nunca apareciam na tela.
  const carregarCampanhasServidor = useCallback(async (): Promise<CampanhaInbox[]> => {
    const { data, error } = await supabase.rpc('get_my_inbox', {
      p_workspace_kind: workspaceKind,
      p_limit: 50,
      p_unread_only: false,
    });
    if (error) throw error;
    const result = data as InboxRpcResult | null;
    const pendentes = new Set(await carregarLeiturasCampanhasPendentes());
    return (result?.items ?? [])
      .filter((item) => !ehAvisoDeCobranca(item))
      .map((item) => ({
        id: String(item.id ?? ''),
        titulo: String(item.title ?? ''),
        conteudo: String(item.body ?? ''),
        severidade: (item.severity === 'warning'
          ? 'alerta'
          : item.severity === 'error' || item.severity === 'critical'
            ? 'emergencia'
            : 'informacao') as Severidade,
        criado_em: String(item.created_at ?? ''),
        lido: Boolean(item.read_at) || pendentes.has(String(item.id ?? '')),
        destino: destinoDoAviso(item),
      }))
      .filter((item) => item.id && item.titulo && item.conteudo);
  }, [carregarLeiturasCampanhasPendentes, workspaceKind]);

  const carregar = useCallback(async (mostrarSpinner: boolean) => {
    // Conta sem org (individual) não tem comunicados municipais,
    // mas ainda recebe a caixa de entrada do sistema (suporte, cobrança…).
    if (!organizationId && workspaceKind !== 'individual') {
      setComunicados([]);
      setCampanhas([]);
      setCarregando(false);
      setAtualizando(false);
      return;
    }
    if (mostrarSpinner) setCarregando(true);
    setErro(null);
    let proximosComunicados: ComunicadoApp[] = [];
    try {
      await sincronizarLeiturasPendentes().catch(() => null);
      await sincronizarLeiturasCampanhasPendentes().catch(() => null);
      if (noticesEnabled && organizationId) {
        const { data, error: rpcError } = await supabase.rpc('portal_list_comunicados');
        if (rpcError) throw rpcError;
        const lista = Array.isArray(data) ? data as ComunicadoApp[] : [];
        const leiturasPendentes = new Set(await carregarLeiturasPendentes());
        proximosComunicados = lista.filter((item) => (
          item.status === 'publicado'
          && (!item.expira_em || new Date(item.expira_em).getTime() > Date.now())
        )).map((item) => (
          leiturasPendentes.has(item.id) ? { ...item, lido: true } : item
        ));
        setComunicados(proximosComunicados);
        await persistirComunicados(proximosComunicados);
      } else {
        setComunicados([]);
      }
    } catch (excecao) {
      logger.warn('notifications', 'Falha ao carregar comunicados', excecao);
      const cached = await carregarCache();
      proximosComunicados = cached ?? [];
      if (!cached) setErro('Não foi possível carregar os avisos agora.');
    }
    let proximasCampanhas: CampanhaInbox[] | null = null;
    try {
      proximasCampanhas = await carregarCampanhasServidor();
      setCampanhas(proximasCampanhas);
      await persistirCampanhas(proximasCampanhas);
    } catch (excecao) {
      logger.warn('notifications', 'Falha ao carregar avisos do sistema', excecao);
      proximasCampanhas = await carregarCacheCampanhas();
      if (proximasCampanhas) setCampanhas(proximasCampanhas);
    }
    const totalNaoLidos = proximosComunicados.filter((item) => !item.lido).length
      + (proximasCampanhas?.filter((item) => !item.lido).length ?? 0);
    await atualizarBadge(totalNaoLidos).catch(() => null);
    setCarregando(false);
    setAtualizando(false);
  }, [
    atualizarBadge,
    carregarCache,
    carregarCacheCampanhas,
    carregarCampanhasServidor,
    carregarLeiturasPendentes,
    noticesEnabled,
    organizationId,
    persistirCampanhas,
    persistirComunicados,
    sincronizarLeiturasCampanhasPendentes,
    sincronizarLeiturasPendentes,
  ]);

  useFocusEffect(
    useCallback(() => {
      if (subscriptionLoading) return;

      if (!noticesEnabled) {
        setComunicados([]);
        setCampanhas([]);
        setErro(null);
        setCarregando(false);
        return;
      }

      if (isOnlineReal) {
        void carregar(true);
        const refreshTimer = setInterval(() => void carregar(false), NOTICE_REFRESH_INTERVAL_MS);
        return () => clearInterval(refreshTimer);
      }

      void carregarCache().then((cached) => {
        setCarregando(false);
        if (!cached) setErro('Conecte-se à internet para carregar os comunicados da sua organização.');
      });
    }, [carregar, carregarCache, isOnlineReal, noticesEnabled, organizationId, subscriptionLoading]),
  );

  // "Não lidos" e o selo da aba contam o mesmo que a tela mostra: comunicados + avisos do sistema.
  const naoLidos = comunicados.filter((item) => !item.lido).length + campanhas.filter((item) => !item.lido).length;
  const sistemaVisiveis = (filtroLidos === 'nao_lidos' ? campanhas.filter((item) => !item.lido) : campanhas)
    .slice()
    .sort((x, y) => y.criado_em.localeCompare(x.criado_em));
  const temItens = comunicados.length > 0 || campanhas.length > 0;
  const visiveis = (filtroLidos === 'nao_lidos' ? comunicados.filter((item) => !item.lido) : comunicados)
    .slice()
    .sort((x, y) => (y.publicado_em ?? y.criado_em ?? '').localeCompare(x.publicado_em ?? x.criado_em ?? ''));
  const [menuAberto, setMenuAberto] = useState(false);
  const podeAtivarPush = !carregando && Boolean(organizationId) && noticesEnabled && !hasPermission && pushSupported;

  // Mesmo registro de leitura de "abrir", aplicado a todos os não lidos.
  async function registrarLeituraSistema(id: string) {
    if (!isOnlineReal) { await enfileirarLeituraCampanha(id).catch(() => null); return; }
    try {
      const { error: leituraError } = await supabase.rpc('mark_inbox_message_read', { p_event_id: id, p_workspace_kind: workspaceKind });
      if (leituraError) throw leituraError;
    } catch (excecao) {
      logger.warn('notifications', 'Falha ao registrar leitura do aviso do sistema', excecao);
      await enfileirarLeituraCampanha(id).catch(() => null);
    }
  }

  async function abrirSistema(aviso: CampanhaInbox) {
    if (aviso.destino?.tipo === 'vistoria') router.push(`/(panel)/inspecoes/${aviso.destino.id}`);
    else if (aviso.destino?.tipo === 'chamado') router.push({ pathname: '/(panel)/suporte/[id]', params: { id: aviso.destino.id } });
    else setSelecionado(aviso);
    if (aviso.lido) return;
    const atualizadas = campanhas.map((item) => (item.id === aviso.id ? { ...item, lido: true } : item));
    setCampanhas(atualizadas);
    await persistirCampanhas(atualizadas);
    await atualizarBadge(comunicados.filter((item) => !item.lido).length + atualizadas.filter((item) => !item.lido).length).catch(() => null);
    await registrarLeituraSistema(aviso.id);
  }

  async function marcarTodosComoLidos() {
    const pendentesSistema = campanhas.filter((item) => !item.lido);
    if (pendentesSistema.length) {
      const lidas = campanhas.map((item) => ({ ...item, lido: true }));
      setCampanhas(lidas);
      await persistirCampanhas(lidas);
      for (const aviso of pendentesSistema) await registrarLeituraSistema(aviso.id);
    }
    const pendentes = comunicados.filter((item) => !item.lido);
    if (!pendentes.length) { await atualizarBadge(0).catch(() => null); return; }
    const atualizados = comunicados.map((item) => ({ ...item, lido: true }));
    setComunicados(atualizados);
    await persistirComunicados(atualizados);
    await atualizarBadge(0).catch(() => null);
    for (const comunicado of pendentes) {
      if (!isOnlineReal) { await enfileirarLeitura(comunicado.id).catch(() => null); continue; }
      try {
        const { error: leituraError } = await supabase.rpc('portal_register_comunicado_leitura', { p_comunicado_id: comunicado.id });
        if (leituraError) throw leituraError;
      } catch (excecao) {
        logger.warn('notifications', 'Falha ao registrar leitura', excecao);
        await enfileirarLeitura(comunicado.id).catch(() => null);
      }
    }
  }

  async function abrir(comunicado: ComunicadoApp) {
    setSelecionado(comunicado);
    if (comunicado.lido) return;
    const atualizados = comunicados.map((item) => (
      item.id === comunicado.id ? { ...item, lido: true } : item
    ));
    setComunicados(atualizados);
    await persistirComunicados(atualizados);
    await atualizarBadge(atualizados.filter((item) => !item.lido).length + campanhas.filter((item) => !item.lido).length).catch(() => null);
    if (!isOnlineReal) {
      await enfileirarLeitura(comunicado.id).catch(() => null);
      return;
    }
    try {
      const { error: leituraError } = await supabase.rpc('portal_register_comunicado_leitura', {
        p_comunicado_id: comunicado.id,
      });
      if (leituraError) throw leituraError;
    } catch (excecao) {
      logger.warn('notifications', 'Falha ao registrar leitura', excecao);
      await enfileirarLeitura(comunicado.id).catch(() => null);
    }
  }

  const severidadeTile: Record<Severidade, TcTileColor> = { informacao: 'blue', alerta: 'orange', emergencia: 'red' };
  const severidadeIcone: Record<Severidade, React.ComponentProps<typeof Feather>['name']> = { informacao: 'info', alerta: 'alert-triangle', emergencia: 'alert-octagon' };

  const severidadeCor: Record<Severidade, string> = {
    informacao: theme.primary,
    alerta: theme.warning,
    emergencia: theme.error,
  };

  async function disparar(comunicado: ComunicadoApp) {
    setDisparando(comunicado.id);
    setResultadoDisparo(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('portal_disparar_envio_bot', {
        p_comunicado_id: comunicado.id,
      });
      if (rpcError) throw rpcError;
      const total = typeof data === 'number' ? data : 0;
      setResultadoDisparo(total > 0
        ? `${total} disparo${total === 1 ? '' : 's'} na fila do bot.`
        : 'Nenhuma comunidade ativa com chat vinculado no painel web.');
    } catch (excecao) {
      logger.warn('notifications', 'Falha ao disparar pelo bot', excecao);
      setResultadoDisparo('Não foi possível disparar agora. O cadastro de comunidades é feito no painel web.');
    } finally {
      setDisparando(null);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <LargeTitle
        trailing={(
          <View style={styles.barra}>
            {!avisosEhAba ? (
              <Pressable
                onPress={() => safeBack('/(panel)')}
                style={styles.voltar}
                accessibilityRole="button"
                accessibilityLabel="Voltar ao Início"
                hitSlop={12}
              >
                <Feather name="chevron-left" size={22} color={theme.primaryText} />
                <Text style={[TextStyles.body, { color: theme.primaryText }]}>Início</Text>
              </Pressable>
            ) : null}
            {naoLidos > 0 || podeAtivarPush ? (
              <Pressable
                onPress={() => setMenuAberto(true)}
                style={styles.mais}
                accessibilityRole="button"
                accessibilityLabel="Mais ações dos avisos"
                hitSlop={8}
              >
                <Feather name="more-horizontal" size={22} color={theme.primaryText} />
              </Pressable>
            ) : null}
          </View>
        )}
        title="Avisos"
        subtitle={[
          subscriptionContext?.organization?.display_name || 'Comunicados da organização',
          naoLidos > 0 ? `${naoLidos} não lido${naoLidos === 1 ? '' : 's'}` : null,
        ].filter(Boolean).join(' · ')}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding + Spacing[4] }]}
        refreshControl={
          <RefreshControl
            refreshing={atualizando}
            onRefresh={() => {
              setAtualizando(true);
              void carregar(false);
            }}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        {podeAtivarPush ? (
          <InsetGroup style={styles.group}>
            <View style={styles.push}>
              <IconTile icon="bell" color="red" />
              <View style={styles.pushCopy}>
                <Text style={[TextStyles.body, { color: theme.text }]}>Receba avisos no aparelho</Text>
                <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
                  Autorize as notificações para receber comunicados mesmo com o app fechado.
                </Text>
              </View>
              <Pressable
                onPress={!pedindoPermissao ? () => void ativarNotificacoes() : undefined}
                accessibilityRole="button"
                accessibilityLabel="Ativar notificações"
                accessibilityState={{ disabled: pedindoPermissao }}
                style={[styles.pill, { backgroundColor: theme.primaryLight ?? theme.sunken }]}
              >
                <Text style={[TextStyles.subhead, styles.pillText, { color: theme.primaryText }]}>{pedindoPermissao ? 'Aguarde…' : 'Ativar'}</Text>
              </Pressable>
            </View>
          </InsetGroup>
        ) : null}
        {!carregando && organizationId && !pushSupported ? (
          <View style={styles.banner}>
            <StateBanner
              variant="info"
              title="Avisos disponíveis dentro do aplicativo"
              description="Notificações push em segundo plano exigem uma versão instalada do aplicativo; elas não funcionam no Expo Go."
            />
          </View>
        ) : null}
        {carregando && <LoadingState message="Carregando avisos…" />}
        {!carregando && erro && (
          <EmptyState
            icon="cloud-off"
            title="Indisponível no momento"
            description={erro}
            actionLabel={isOnlineReal ? 'Tentar novamente' : undefined}
            onAction={isOnlineReal ? () => void carregar(true) : undefined}
          />
        )}
        {!carregando && !erro && !organizationId && campanhas.length === 0 && (
          <EmptyState
            icon={internalProfile ? 'briefcase' : 'user'}
            title={internalProfile
              ? 'Selecione uma organização no painel web'
              : access.requiresOrganizationLink
                ? 'Sua conta ainda não está vinculada'
                : 'Sua conta é individual'}
            description={internalProfile
              ? 'Comunicados municipais pertencem a uma organização. Consulte e administre os avisos pelo painel web da TCS.'
              : access.requiresOrganizationLink
                ? 'O responsável precisa vincular sua conta à organização pelo painel web. Após a confirmação, os comunicados serão sincronizados aqui.'
              : 'Comunicados municipais são disponibilizados apenas para contas vinculadas a uma organização.'}
          />
        )}
        {!carregando && !erro && organizationId && !noticesEnabled && (
          <EmptyState
            icon="bell-off"
            title="Avisos indisponíveis para sua conta"
            description="A organização pode administrar os módulos disponíveis exclusivamente pelo painel web."
          />
        )}
        {!carregando && !erro && organizationId && noticesEnabled && !temItens && (
          <EmptyState
            icon="bell-off"
            title="Nenhum aviso publicado"
            description="Quando a prefeitura publicar um comunicado, ele aparece aqui."
          />
        )}
        {!carregando && !erro && temItens ? (
          <Segmented<'todos' | 'nao_lidos'>
            accessibilityLabel="Filtrar avisos"
            value={filtroLidos}
            onChange={setFiltroLidos}
            options={[{ value: 'todos', label: 'Todos' }, { value: 'nao_lidos', label: naoLidos ? `Não lidos ${naoLidos}` : 'Não lidos' }]}
            style={styles.segmented}
          />
        ) : null}
        {!carregando && !erro && temItens && filtroLidos === 'nao_lidos' && naoLidos === 0 ? (
          <EmptyState icon="check-circle" title="Tudo lido" description="Você está em dia com os avisos." />
        ) : null}
        {!carregando && !erro && visiveis.length > 0 ? (
          <InsetGroup
            header={`Comunicados · ${visiveis.length}`}
            footer="A leitura é registrada ao abrir o aviso. Sem conexão, ela fica guardada e é enviada depois."
            separatorInset={40}
            style={styles.group}
          >
            {visiveis.map((comunicado) => {
              const expira = comunicado.expira_em ? formatarDiaMes(comunicado.expira_em) : null;
              return (
                <Pressable
                  key={comunicado.id}
                  onPress={() => void abrir(comunicado)}
                  accessibilityRole="button"
                  accessibilityLabel={[
                    comunicado.lido ? null : 'Não lido',
                    SEVERIDADE_LABEL[comunicado.severidade],
                    comunicado.titulo,
                    destinoLabel(comunicado.destinos),
                    dataRelativa(comunicado.publicado_em ?? comunicado.criado_em),
                  ].filter(Boolean).join(', ')}
                  accessibilityHint="Abre o aviso"
                  style={({ pressed }) => [styles.aviso, pressed && { backgroundColor: theme.sunken }]}
                >
                  <View style={styles.dotCol}>
                    {!comunicado.lido ? <View style={[styles.naoLido, { backgroundColor: theme.primary }]} /> : null}
                  </View>
                  <View style={styles.avisoCorpo}>
                    <View style={styles.avisoTopo}>
                      <Badge label={SEVERIDADE_LABEL[comunicado.severidade]} variant={SEVERIDADE_BADGE[comunicado.severidade]} size="sm" />
                      <Text style={[TextStyles.subhead, styles.avisoData, { color: theme.textSecondary }]}>
                        {dataRelativa(comunicado.publicado_em ?? comunicado.criado_em)}
                      </Text>
                    </View>
                    <Text style={[TextStyles.body, styles.avisoTitulo, { color: theme.text }]} numberOfLines={2}>{comunicado.titulo}</Text>
                    <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={2}>{comunicado.conteudo}</Text>
                    <View style={styles.avisoMeta}>
                      <Feather name="map-pin" size={13} color={theme.textSecondary} />
                      <Text style={[TextStyles.footnote, { color: theme.textSecondary, flexShrink: 1 }]} numberOfLines={1}>
                        {destinoLabel(comunicado.destinos)}{expira ? ` · expira ${expira}` : ''}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </InsetGroup>
        ) : null}
        {!carregando && sistemaVisiveis.length > 0 ? (
          <InsetGroup
            header={`Do sistema · ${sistemaVisiveis.length}`}
            footer="Revisão de qualidade, suporte e outros avisos da sua conta. Toque para abrir a vistoria ou o chamado."
            separatorInset={40}
            style={styles.group}
          >
            {sistemaVisiveis.map((aviso) => (
              <Pressable
                key={aviso.id}
                onPress={() => void abrirSistema(aviso)}
                accessibilityRole="button"
                accessibilityLabel={[aviso.lido ? null : 'Não lido', aviso.titulo, dataRelativa(aviso.criado_em)].filter(Boolean).join(', ')}
                accessibilityHint={aviso.destino?.tipo === 'vistoria' ? 'Abre a vistoria' : aviso.destino?.tipo === 'chamado' ? 'Abre o chamado' : 'Abre o aviso'}
                style={({ pressed }) => [styles.aviso, pressed && { backgroundColor: theme.sunken }]}
              >
                <View style={styles.dotCol}>
                  {!aviso.lido ? <View style={[styles.naoLido, { backgroundColor: theme.primary }]} /> : null}
                </View>
                <View style={styles.avisoCorpo}>
                  <View style={styles.avisoTopo}>
                    <Badge
                      label={aviso.destino?.tipo === 'vistoria' ? 'Vistoria' : aviso.destino?.tipo === 'chamado' ? 'Suporte' : SEVERIDADE_LABEL[aviso.severidade]}
                      variant={SEVERIDADE_BADGE[aviso.severidade]}
                      size="sm"
                    />
                    <Text style={[TextStyles.subhead, styles.avisoData, { color: theme.textSecondary }]}>{dataRelativa(aviso.criado_em)}</Text>
                  </View>
                  <Text style={[TextStyles.body, styles.avisoTitulo, { color: theme.text }]} numberOfLines={2}>{aviso.titulo}</Text>
                  <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={2}>{aviso.conteudo}</Text>
                </View>
                {aviso.destino ? <Feather name="chevron-right" size={18} color={theme.textTertiary} style={styles.chevron} /> : null}
              </Pressable>
            ))}
          </InsetGroup>
        ) : null}
      </ScrollView>

      <ActionMenu
        visible={menuAberto}
        actions={[
          ...(naoLidos > 0 ? [{ key: 'lidos', label: 'Marcar todos como lidos', icon: 'check-circle' as const, onPress: () => { setMenuAberto(false); void marcarTodosComoLidos(); } }] : []),
          ...(podeAtivarPush ? [{ key: 'push', label: 'Ativar notificações', icon: 'bell' as const, onPress: () => { setMenuAberto(false); void ativarNotificacoes(); } }] : []),
        ]}
        onDismiss={() => setMenuAberto(false)}
      />

      <Modal
        visible={selecionado !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelecionado(null)}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.background }]}>
            {selecionado && (
              <>
                <View style={styles.modalTopo}>
                  <View style={[styles.severidadeIndicador, { backgroundColor: severidadeCor[selecionado.severidade] }]} />
                  <Text style={[styles.modalTitulo, { color: theme.text }]}>{selecionado.titulo}</Text>
                  <TouchableOpacity
                    onPress={() => setSelecionado(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Fechar aviso"
                    style={[styles.fechar, { backgroundColor: theme.surface }]}
                  >
                    <Feather name="x" size={18} color={theme.text} />
                  </TouchableOpacity>
                </View>
                {selecionado && 'destinos' in selecionado ? (
                  <Text style={[styles.modalMeta, { color: theme.textSecondary }]}>
                    {SEVERIDADE_LABEL[selecionado.severidade]} · {destinoLabel(selecionado.destinos)} ·{' '}
                    {formatarData(selecionado.publicado_em ?? selecionado.criado_em)}
                    {selecionado.expira_em ? ` · expira em ${formatarData(selecionado.expira_em)}` : ''}
                  </Text>
                ) : selecionado ? (
                  <Text style={[styles.modalMeta, { color: theme.textSecondary }]}>
                    Aviso do sistema · {SEVERIDADE_LABEL[selecionado.severidade]} ·{' '}
                    {formatarData(selecionado.criado_em)}
                  </Text>
                ) : null}
                <ScrollView showsVerticalScrollIndicator={false} style={styles.modalConteudo}>
                  <Text style={[styles.modalTexto, { color: theme.text }]}>{selecionado.conteudo}</Text>
                </ScrollView>
                {podeDisparar && 'destinos' in selecionado && (
                  <>
                    <Button
                      label={disparando === selecionado.id ? 'Disparando…' : 'Disparar nas comunidades'}
                      onPress={() => void disparar(selecionado)}
                      loading={disparando === selecionado.id}
                      disabled={disparando === selecionado.id}
                    />
                    {resultadoDisparo && (
                      <Text style={[styles.modalMeta, { color: theme.textSecondary }]}>{resultadoDisparo}</Text>
                    )}
                    <Text style={[styles.modalMeta, { color: theme.textSecondary }]}>
                      Criação e agendamento de avisos são feitos no painel web da prefeitura.
                    </Text>
                  </>
                )}
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  segmented: { marginHorizontal: 16 },
  group: {},
  banner: { marginHorizontal: 16 },
  naoLido: { width: 10, height: 10, borderRadius: 5 },
  barra: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  voltar: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginRight: 'auto', marginLeft: -8 },
  mais: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginLeft: 'auto' },
  push: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  pushCopy: { flex: 1, gap: 2 },
  pill: { borderRadius: 999, paddingHorizontal: 14, minHeight: 32, justifyContent: 'center' },
  pillText: { fontWeight: '600' },
  aviso: { flexDirection: 'row', paddingVertical: 12, paddingRight: 16 },
  dotCol: { width: 28, alignItems: 'center', paddingTop: 6 },
  avisoCorpo: { flex: 1, gap: 4 },
  avisoTopo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avisoData: { marginLeft: 'auto' },
  avisoTitulo: { fontWeight: '600' },
  chevron: { alignSelf: 'center', marginLeft: 8 },
  avisoMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  card: { gap: Spacing[2] },
  safeArea: { flex: 1 },
  content: { paddingTop: Spacing[2], gap: Spacing[4] },
  cardTopo: { flexDirection: 'row', alignItems: 'center', gap: Spacing[3] },
  severidadeIndicador: { width: 10, height: 10, borderRadius: 5 },
  cardTitulos: { flex: 1, gap: 2 },
  cardTitulo: { fontSize: FontSize.base, fontWeight: FontWeight.bold },
  cardMeta: { fontSize: FontSize.xs },
  cardResumo: { fontSize: FontSize.sm },
  cardData: { fontSize: FontSize.xs },
  modalOverlay: { flex: 1, justifyContent: 'center', padding: Spacing[5] },
  modalCard: { borderRadius: Spacing[4], padding: Spacing[5], maxHeight: '80%', gap: Spacing[3] },
  modalTopo: { flexDirection: 'row', alignItems: 'center', gap: Spacing[3] },
  modalTitulo: { flex: 1, fontSize: FontSize.lg, fontWeight: FontWeight.extrabold },
  fechar: { borderRadius: 20, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  modalMeta: { fontSize: FontSize.xs },
  modalConteudo: { flexGrow: 0 },
  modalTexto: { fontSize: FontSize.sm, lineHeight: 21 },
});
