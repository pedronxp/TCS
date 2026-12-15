import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Modal, Alert, KeyboardAvoidingView, Platform, FlatList
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { supabase } from '../../../utils/supabase';
import {
  insertAgendamento,
  getAgendamentosByMunicipio,
  getAgendamentosByAgente,
  getAllAgendamentos,
  deleteAgendamento,
  deleteAgendamentoWithTombstone,
  markAgendamentoSincronizado,
} from '../../../utils/database';
import { generateUUID } from '../../../utils/uuid';
import { AgendamentoLocal } from '../../../types/agendamento';
import { ActionMenu, AppHeader, InsetGroup, InsetRow, Badge, Button, EmptyState, FormField, LoadingState, Segmented } from '../../../components/ui';
import { HitSlop, Spacing } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';
import { useReducedMotion } from '../../../components/ui/useReducedMotion';

interface AgentUser {
  uid: string;
  name: string;
  municipio?: string;
}

function formatDataAgendada(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function parseDateInput(input: string): string | null {
  // Aceita DD/MM/AAAA HH:MM
  const match = input.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, d, m, y, h, min] = match;
  // Validar sem converter para UTC — armazenar como horário local para evitar drift de fuso
  const test = new Date(`${y}-${m}-${d}T${h}:${min}:00`);
  if (isNaN(test.getTime())) return null;
  return `${y}-${m}-${d}T${h}:${min}:00`;
}

const LETRAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

/** AAAA-MM-DD no fuso do aparelho. */
function chaveDia(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function somarDias(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** Domingo a sábado da semana do dia. */
function diasDaSemana(d: Date): Date[] {
  const inicio = somarDias(d, -d.getDay());
  return Array.from({ length: 7 }, (_, i) => somarDias(inicio, i));
}

function mesAno(d: Date): string {
  const t = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export default function AgendamentosScreen() {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const { isOnlineReal: isConnected } = useConnectivity();

  const [agendamentos, setAgendamentos] = useState<AgendamentoLocal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [agentes, setAgentes] = useState<AgentUser[]>([]);
  const [agentesLoading, setAgentesLoading] = useState(false);

  // Form fields
  const [titulo, setTitulo] = useState('');
  const [endereco, setEndereco] = useState('');
  const [dataInput, setDataInput] = useState('');
  const [horaInput, setHoraInput] = useState('');
  const [dataErro, setDataErro] = useState<string | null>(null);
  const [agenteUid, setAgenteUid] = useState('');
  const [agenteSelecionado, setAgenteSelecionado] = useState<AgentUser | null>(null);
  const [observacoes, setObservacoes] = useState('');
  const [showAgentePicker, setShowAgentePicker] = useState(false);

  // Apresentação: dia escolhido na semana (ou lista de todas as datas) e filtro de situação.
  const [dia, setDia] = useState(() => new Date());
  const [modo, setModo] = useState<'dia' | 'lista'>('dia');
  const [filtro, setFiltro] = useState<'pendente' | 'concluido' | 'todas'>('pendente');
  const [menuTarefa, setMenuTarefa] = useState<AgendamentoLocal | null>(null);

  const canCreate = profile?.role === 'supervisor' || profile?.role === 'admin' || ['master_admin', 'owner'].includes(profile?.role || '');
  const isAgent = profile?.role === 'agent';

  const getAgendamentosLocaisVisiveis = (): AgendamentoLocal[] => {
    if (!profile) return [];
    if (['master_admin', 'owner'].includes(profile.role)) return getAllAgendamentos();
    if (isAgent) return getAgendamentosByAgente(profile.uid, profile.municipio);
    return getAgendamentosByMunicipio(profile.municipio ?? '');
  };

  const carregar = async (showRefresh = false) => {
    if (!profile) return;
    if (showRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      if (isConnected) {
        // Busca do Supabase
        let query = supabase.from('agendamentos').select('*').order('data_agendada', { ascending: true });

        if (['master_admin', 'owner'].includes(profile.role)) {
          // vê todos
        } else if (isAgent) {
          query = query.or(`agente_uid.eq.${profile.uid},agente_uid.is.null`).eq('municipio', profile.municipio);
        } else {
          query = query.eq('municipio', profile.municipio);
        }

        const { data, error } = await query;
        if (!error && data) {
          // Salva localmente para offline
          const mapped: AgendamentoLocal[] = data.map((r: any) => ({
            id: r.id,
            titulo: r.titulo,
            endereco: r.endereco,
            municipio: r.municipio,
            data_agendada: r.data_agendada,
            criado_por_uid: r.criado_por_uid,
            criado_por_nome: r.criado_por_nome,
            agente_uid: r.agente_uid,
            agente_nome: r.agente_nome,
            lat: r.lat,
            lng: r.lng,
            observacoes: r.observacoes,
            status: r.status,
            origem: r.origem === 'web' ? 'web' : 'app',
            criado_em: r.criado_em,
            sincronizado: 1,
          }));
          // Nunca sobrescrever uma alteração local ainda pendente com uma cópia
          // antiga do servidor. Ela deve ser enviada pelo SyncService primeiro.
          const locais = getAgendamentosLocaisVisiveis();
          const pendentesPorId = new Map(
            locais.filter(a => a.sincronizado === 0).map(a => [a.id, a])
          );
          const idsRemotos = new Set(mapped.map(a => a.id));

          // Excluídos no servidor saem do cache. Só dentro do recorte consultado
          // e quando a resposta não veio truncada pelo limite da API.
          const master = ['master_admin', 'owner'].includes(profile.role);
          const removidos = data.length >= 1000 ? [] : locais.filter(a => a.sincronizado === 1 && !idsRemotos.has(a.id)
            && (master || (a.municipio === profile.municipio && (!isAgent || !a.agente_uid || a.agente_uid === profile.uid))));
          removidos.forEach(a => deleteAgendamento(a.id));

          mapped.forEach(a => {
            if (!pendentesPorId.has(a.id)) insertAgendamento(a);
          });

          const mesclados = [
            ...mapped.map(a => pendentesPorId.get(a.id) ?? a),
            ...locais.filter(a => a.sincronizado === 0 && !idsRemotos.has(a.id)),
          ]
            .filter(a => a.status !== 'deletado')
            .sort((a, b) => a.data_agendada.localeCompare(b.data_agendada));
          setAgendamentos(mesclados);
        } else {
          // Fallback para SQLite
          carregarLocal();
        }
      } else {
        carregarLocal();
      }
    } catch {
      carregarLocal();
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const carregarLocal = () => {
    setAgendamentos(getAgendamentosLocaisVisiveis().filter(a => a.status !== 'deletado'));
  };

  const carregarAgentes = async () => {
    setAgentesLoading(true);
    try {
      const { data } = await supabase.rpc('list_operational_users', {
        p_role: 'agent', p_municipio: null, p_include_unapproved: false, p_offset: 0, p_limit: 500,
      });
      if (data) setAgentes(data as AgentUser[]);
    } catch {
      // sem agentes
    } finally {
      setAgentesLoading(false);
    }
  };

  const handleDelete = (a: AgendamentoLocal) => {
    if (!canCreate) return;
    Alert.alert(
      'Excluir agendamento?',
      `"${a.titulo}" será removido permanentemente.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              // Primeiro manter um tombstone local. Se a chamada remota falhar,
              // o SyncService a repete quando a conexão voltar.
              deleteAgendamentoWithTombstone(a.id);
              if (isConnected) {
                const { error } = await supabase.rpc('delete_operational_appointment', { p_id: a.id });
                if (!error) deleteAgendamento(a.id);
              }
              setAgendamentos(prev => prev.filter(x => x.id !== a.id));
            } catch {
              Alert.alert('Erro', 'Não foi possível excluir o agendamento.');
            }
          },
        },
      ]
    );
  };

  useFocusEffect(useCallback(() => { carregar(); }, [profile]));

  const abrirModal = () => {
    setTitulo('');
    setEndereco('');
    setDataInput('');
    setHoraInput('');
    setDataErro(null);
    setAgenteUid('');
    setAgenteSelecionado(null);
    setObservacoes('');
    setShowAgentePicker(false);
    setModalVisible(true);
    carregarAgentes();
  };

  const handleDataChange = (text: string) => {
    const nums = text.replace(/\D/g, '').slice(0, 8);
    let formatted = nums;
    if (nums.length > 4) formatted = `${nums.slice(0, 2)}/${nums.slice(2, 4)}/${nums.slice(4)}`;
    else if (nums.length > 2) formatted = `${nums.slice(0, 2)}/${nums.slice(2)}`;
    setDataInput(formatted);
    setDataErro(null);
  };

  const handleHoraChange = (text: string) => {
    const nums = text.replace(/\D/g, '').slice(0, 4);
    let formatted = nums;
    if (nums.length > 2) formatted = `${nums.slice(0, 2)}:${nums.slice(2)}`;
    setHoraInput(formatted);
    setDataErro(null);
  };

  const salvarAgendamento = async () => {
    if (!titulo.trim()) {
      Alert.alert('Campo obrigatório', 'Informe o título do agendamento.');
      return;
    }
    const dataISO = parseDateInput(`${dataInput} ${horaInput}`);
    if (!dataISO) {
      setDataErro('Data ou hora inválida. Use DD/MM/AAAA e HH:MM.');
      return;
    }
    if (!profile) return;

    // Para master_admin, usar o município do agente selecionado (se houver) ou deixar genérico
    const municipioAgendamento = ['master_admin', 'owner'].includes(profile.role)
      ? (agenteSelecionado?.municipio ?? profile.municipio ?? '')
      : (profile.municipio ?? '');

    setSaving(true);
    try {
      const id = generateUUID();

      // Geocodificar o endereço via Nominatim (OpenStreetMap) para obter lat/lng
      let lat: number | undefined;
      let lng: number | undefined;
      const enderecoTexto = endereco.trim();
      if (enderecoTexto && isConnected) {
        try {
          const query = encodeURIComponent(`${enderecoTexto}, ${municipioAgendamento}, Brasil`);
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/search?q=${query}&format=json&limit=1`,
            { headers: { 'User-Agent': 'TCS-RelatorioDeRisco/1.0' } }
          );
          const results = await resp.json();
          if (results?.[0]) {
            lat = parseFloat(results[0].lat);
            lng = parseFloat(results[0].lon);
          }
        } catch { /* geocodificação opcional — não bloqueia salvamento */ }
      }

      const agendamento: AgendamentoLocal = {
        id,
        titulo: titulo.trim(),
        endereco: enderecoTexto || undefined,
        municipio: municipioAgendamento,
        data_agendada: dataISO,
        criado_por_uid: profile.uid,
        criado_por_nome: profile.name,
        agente_uid: agenteSelecionado?.uid || undefined,
        agente_nome: agenteSelecionado?.name || undefined,
        lat,
        lng,
        observacoes: observacoes.trim() || undefined,
        status: 'pendente',
        origem: 'app',
        criado_em: new Date().toISOString(),
        sincronizado: 0,
      };

      // 1. Salva localmente
      insertAgendamento(agendamento);

      // 2. Tenta Supabase se online
      if (isConnected) {
        const { error } = await supabase.rpc('upsert_operational_appointment', {
          p_payload: {
            id: agendamento.id,
            titulo: agendamento.titulo,
            endereco: agendamento.endereco ?? null,
            municipio: agendamento.municipio,
            data_agendada: agendamento.data_agendada,
            agente_uid: agendamento.agente_uid ?? null,
            lat: agendamento.lat ?? null,
            lng: agendamento.lng ?? null,
            observacoes: agendamento.observacoes ?? null,
          },
        });
        if (!error) markAgendamentoSincronizado(agendamento.id);
      }

      setModalVisible(false);
      carregar();
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível salvar o agendamento. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando agenda operacional..." />
      </View>
    );
  }

  const roleLabel = canCreate && !isAgent ? 'supervisão' : null;
  const contagem = {
    pendente: agendamentos.filter(a => a.status === 'pendente').length,
    concluido: agendamentos.filter(a => a.status === 'concluido').length,
    todas: agendamentos.length,
  };
  const filtrados = agendamentos.filter(a => filtro === 'todas' || a.status === filtro);
  const semana = diasDaSemana(dia);
  const hojeChave = chaveDia(new Date());
  const diasComTarefa = new Set(agendamentos.map(a => chaveDia(new Date(a.data_agendada))));
  const grupos: { chave: string; itens: AgendamentoLocal[] }[] = [];
  for (const a of filtrados) {
    const k = chaveDia(new Date(a.data_agendada));
    if (modo === 'dia' && k !== chaveDia(dia)) continue;
    const g = grupos.find(x => x.chave === k);
    if (g) g.itens.push(a); else grupos.push({ chave: k, itens: [a] });
  }
  if (modo === 'dia' && grupos.length === 0) grupos.push({ chave: chaveDia(dia), itens: [] });
  const agora = new Date();
  const agoraTexto = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const linhaAgora = (
    <View key="agora" style={styles.nowRow} accessibilityLabel={`Agora, ${agoraTexto}`}>
      <Text style={[styles.time, TextStyles.mono, { color: theme.errorText }]}>{agoraTexto}</Text>
      <View style={[styles.nowDot, { backgroundColor: theme.errorText }]} />
      <View style={[styles.nowLine, { backgroundColor: theme.errorText }]} />
    </View>
  );

  const renderTarefa = (a: AgendamentoLocal) => {
    const quando = new Date(a.data_agendada);
    const hora = quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const status = a.status === 'concluido' ? 'Concluída' : a.status === 'cancelado' ? 'Cancelada' : a.status === 'pendente' ? 'Pendente' : a.status;
    const statusVariant = a.status === 'concluido' ? 'success' : a.status === 'cancelado' ? 'error' : a.status === 'pendente' ? 'warning' : 'neutral';
    return (
      <Pressable
        key={a.id}
        accessibilityRole="button"
        accessibilityLabel={[hora, a.titulo, a.endereco, a.agente_nome || 'Sem agente atribuído', status].filter(Boolean).join(', ')}
        accessibilityHint="Abre a tarefa"
        onPress={() => router.push(`/(panel)/agendamentos/${a.id}`)}
        style={({ pressed }) => [styles.task, pressed && { backgroundColor: theme.sunken }]}
      >
        <View style={styles.timeCol}>
          <Text style={[styles.time, TextStyles.mono, { color: theme.text }]} maxFontSizeMultiplier={1.3}>{hora}</Text>
          <View style={[styles.statusDot, { backgroundColor: a.status === 'pendente' ? theme.primary : theme.textTertiary }]} />
        </View>
        <View style={styles.taskCopy}>
          <Text style={[TextStyles.body, styles.taskTitle, { color: theme.text }]} numberOfLines={2}>{a.titulo}</Text>
          {a.endereco ? (
            <View style={styles.meta}>
              <Feather name="map-pin" size={14} color={theme.textSecondary} />
              <Text style={[TextStyles.subhead, styles.metaText, { color: theme.textSecondary }]} numberOfLines={1}>{a.endereco}</Text>
            </View>
          ) : null}
          <View style={styles.meta}>
            <Feather name="user" size={14} color={a.agente_nome ? theme.textSecondary : theme.warningText} />
            <Text style={[TextStyles.subhead, styles.metaText, { color: a.agente_nome ? theme.textSecondary : theme.warningText }, !a.agente_nome && styles.metaStrong]} numberOfLines={1}>
              {a.agente_nome || 'Sem agente atribuído'}
            </Text>
          </View>
          <View style={styles.badges}>
            <Badge label={status} variant={statusVariant} size="sm" />
            {a.origem === 'web' ? <Badge label="Feito na web" variant="neutral" size="sm" /> : null}
          </View>
        </View>
        {canCreate ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ações da tarefa ${a.titulo}`}
            onPress={() => setMenuTarefa(a)}
            hitSlop={HitSlop}
            style={styles.more}
          >
            <Feather name="more-horizontal" size={20} color={theme.textSecondary} />
          </Pressable>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Agenda"
        subtitle={[profile?.municipio, `${contagem.todas} tarefa${contagem.todas !== 1 ? 's' : ''}`, roleLabel].filter(Boolean).join(' · ')}
        onBack={() => router.back()}
        backLabel="Início"
        large
        {...(canCreate ? {
          actionIcon: 'plus' as const,
          actionLabel: 'Novo agendamento',
          onAction: abrirModal,
        } : {})}
        style={{ paddingTop: insets.top }}
      />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />
        }
      >
        {agendamentos.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="Nenhum agendamento"
            description={canCreate ? 'Crie a primeira tarefa para organizar a operação.' : 'Nenhuma tarefa foi atribuída a você.'}
            actionLabel={canCreate ? 'Novo agendamento' : undefined}
            onAction={canCreate ? abrirModal : undefined}
          />
        ) : (
          <>
            <View style={styles.monthRow}>
              <Text style={[TextStyles.headline, styles.monthText, { color: theme.text }]} accessibilityRole="header">
                {modo === 'dia' ? mesAno(dia) : 'Todas as datas'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={modo === 'dia' ? 'Ver em lista' : 'Ver por dia'}
                onPress={() => setModo(modo === 'dia' ? 'lista' : 'dia')}
                hitSlop={HitSlop}
                style={styles.navBtn}
              >
                <Feather name={modo === 'dia' ? 'list' : 'calendar'} size={20} color={theme.primaryText} />
              </Pressable>
              {modo === 'dia' ? (
                <>
                  <Pressable accessibilityRole="button" accessibilityLabel="Ir para hoje" onPress={() => setDia(new Date())} hitSlop={HitSlop} style={styles.navBtn}>
                    <Text style={[TextStyles.body, { color: theme.primaryText }]}>Hoje</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Semana anterior" onPress={() => setDia(somarDias(dia, -7))} hitSlop={HitSlop} style={styles.navBtn}>
                    <Feather name="chevron-left" size={22} color={theme.primaryText} />
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Próxima semana" onPress={() => setDia(somarDias(dia, 7))} hitSlop={HitSlop} style={styles.navBtn}>
                    <Feather name="chevron-right" size={22} color={theme.primaryText} />
                  </Pressable>
                </>
              ) : null}
            </View>

            {modo === 'dia' ? (
              <View style={styles.week} accessibilityRole="tablist">
                {semana.map(d => {
                  const k = chaveDia(d);
                  const sel = k === chaveDia(dia);
                  const ehHoje = k === hojeChave;
                  return (
                    <Pressable
                      key={k}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: sel }}
                      accessibilityLabel={d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) + (diasComTarefa.has(k) ? ', com tarefas' : '')}
                      onPress={() => setDia(d)}
                      style={styles.day}
                    >
                      <Text style={[TextStyles.caption, { color: theme.textSecondary }]}>{LETRAS[d.getDay()]}</Text>
                      <View style={[styles.dayNum, sel && { backgroundColor: theme.primary }]}>
                        <Text style={[TextStyles.title3, { color: sel ? theme.onPrimary : ehHoje ? theme.primaryText : theme.text }]} maxFontSizeMultiplier={1.2}>
                          {d.getDate()}
                        </Text>
                      </View>
                      <View style={[styles.dayDot, { backgroundColor: diasComTarefa.has(k) ? theme.textTertiary : 'transparent' }]} />
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <Segmented
              options={[
                { value: 'pendente', label: `Pendentes ${contagem.pendente}` },
                { value: 'concluido', label: `Concluídas ${contagem.concluido}` },
                { value: 'todas', label: `Todas ${contagem.todas}` },
              ]}
              value={filtro}
              onChange={setFiltro}
              accessibilityLabel="Filtrar tarefas"
              style={styles.segmented}
            />

            {modo === 'lista' && grupos.length === 0 ? (
              <Text style={[TextStyles.subhead, styles.footer, { color: theme.textSecondary }]}>Nenhuma tarefa neste filtro.</Text>
            ) : null}

            {grupos.map(g => {
              const data = new Date(`${g.chave}T12:00:00`);
              const ehHoje = g.chave === hojeChave;
              const titulo = data.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
              const linhas: React.ReactNode[] = [];
              let agoraPosto = !ehHoje;
              for (const a of g.itens) {
                if (!agoraPosto && new Date(a.data_agendada) > agora) { linhas.push(linhaAgora); agoraPosto = true; }
                linhas.push(renderTarefa(a));
              }
              if (!agoraPosto && g.itens.length > 0) linhas.push(linhaAgora);
              const n = g.itens.length;
              return (
                <InsetGroup
                  key={g.chave}
                  header={ehHoje ? `Hoje · ${titulo}` : titulo}
                  footer={`${n === 0 ? 'Nenhuma tarefa' : `${n} tarefa${n !== 1 ? 's' : ''}`}${ehHoje ? ` · agora são ${agoraTexto}` : ''}`}
                  separatorInset={86}
                  style={styles.group}
                >
                  {n === 0 ? (
                    <View style={styles.emptyDay}>
                      <Text style={[TextStyles.body, { color: theme.textSecondary }]}>Nenhuma tarefa neste dia.</Text>
                    </View>
                  ) : linhas}
                </InsetGroup>
              );
            })}
          </>
        )}
      </ScrollView>

      <ActionMenu
        visible={Boolean(menuTarefa)}
        title={menuTarefa?.titulo}
        actions={menuTarefa ? [
          { key: 'abrir', label: 'Abrir tarefa', icon: 'external-link', onPress: () => { const id = menuTarefa.id; setMenuTarefa(null); router.push(`/(panel)/agendamentos/${id}`); } },
          { key: 'excluir', label: 'Excluir agendamento', icon: 'trash-2', destructive: true, onPress: () => { const a = menuTarefa; setMenuTarefa(null); handleDelete(a); } },
        ] : []}
        onDismiss={() => setMenuTarefa(null)}
      />

      {/* Modal de criação */}
      <Modal
        visible={modalVisible}
        animationType={reduzirMovimento ? 'fade' : 'slide'}
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}
        >
          <View style={[styles.modalContainer, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            {/* Modal Header */}
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Novo Agendamento</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Feather name="x" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <FormField
                label="Título"
                required
                placeholder="Ex: Vistoria Rua das Flores, 42"
                value={titulo}
                onChangeText={setTitulo}
              />

              <FormField
                label="Endereço"
                placeholder="Rua, número, bairro"
                value={endereco}
                onChangeText={setEndereco}
              />

              {/* Data e hora */}
              <View style={styles.dataHoraRow}>
                <FormField
                  label="Data"
                  required
                  containerStyle={styles.dataInput}
                  placeholder="DD/MM/AAAA"
                  value={dataInput}
                  onChangeText={handleDataChange}
                  keyboardType="numeric"
                  maxLength={10}
                  error={dataErro ?? undefined}
                />
                <FormField
                  label="Hora"
                  required
                  containerStyle={styles.horaInput}
                  placeholder="HH:MM"
                  value={horaInput}
                  onChangeText={handleHoraChange}
                  keyboardType="numeric"
                  maxLength={5}
                />
              </View>

              {/* Agente atribuído */}
              <InsetGroup header="Agente atribuído" style={styles.modalGroup}>
                <InsetRow
                  title={agenteSelecionado ? agenteSelecionado.name : 'Selecionar agente (opcional)'}
                  trailing={<Feather name={showAgentePicker ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSecondary} />}
                  chevron={false}
                  onPress={() => setShowAgentePicker(!showAgentePicker)}
                />
                {showAgentePicker && agentesLoading ? (
                  <ActivityIndicator size="small" color={theme.primary} style={{ padding: 12 }} />
                ) : null}
                {showAgentePicker && !agentesLoading ? (
                  <InsetRow
                    title="Sem atribuição"
                    chevron={false}
                    onPress={() => { setAgenteSelecionado(null); setAgenteUid(''); setShowAgentePicker(false); }}
                  />
                ) : null}
                {showAgentePicker && !agentesLoading ? agentes.map(ag => (
                  <InsetRow
                    key={ag.uid}
                    title={ag.name}
                    subtitle={ag.municipio || undefined}
                    chevron={false}
                    onPress={() => { setAgenteSelecionado(ag); setAgenteUid(ag.uid); setShowAgentePicker(false); }}
                  />
                )) : null}
                {showAgentePicker && !agentesLoading && agentes.length === 0 ? (
                  <InsetRow title="Nenhum agente disponível." />
                ) : null}
              </InsetGroup>

              <FormField
                label="Observações"
                placeholder="Informações adicionais..."
                value={observacoes}
                onChangeText={setObservacoes}
                multiline
                numberOfLines={4}
              />

              <Button
                label="Salvar agendamento"
                onPress={salvarAgendamento}
                loading={saving}
                fullWidth
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  group: {},
  modalGroup: { marginHorizontal: 0 },
  container: { flex: 1 },
  scrollContent: { paddingTop: Spacing[2], gap: Spacing[4], paddingBottom: 100 },
  monthRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, minHeight: 44 },
  monthText: { flex: 1 },
  navBtn: { minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  week: { flexDirection: 'row', paddingHorizontal: 12, marginTop: -Spacing[2] },
  day: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 4, minHeight: 44 },
  dayNum: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayDot: { width: 5, height: 5, borderRadius: 3 },
  segmented: { marginHorizontal: 16 },
  task: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  timeCol: { width: 58, alignItems: 'flex-start', gap: 8, paddingTop: 2 },
  time: { fontSize: 15, fontWeight: '600' },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 2 },
  taskCopy: { flex: 1, gap: 3 },
  taskTitle: { fontWeight: '500' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { flex: 1 },
  metaStrong: { fontWeight: '600' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  more: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center', marginTop: -4 },
  nowRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 28 },
  nowDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 12 },
  nowLine: { flex: 1, height: 1, marginLeft: 6 },
  emptyDay: { paddingHorizontal: 16, paddingVertical: 14 },
  footer: { marginHorizontal: 32 },

  // Modal
  modalOverlay: {
    flex: 1, justifyContent: 'flex-end',
  },
  modalContainer: {
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderWidth: 1, maxHeight: '92%',
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 20, paddingBottom: 16, borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  modalContent: { padding: 20, paddingBottom: 40, gap: Spacing[4] },

  dataHoraRow: { flexDirection: 'row', gap: 10 },
  dataInput: { flex: 2 },
  horaInput: { flex: 1 },

});
