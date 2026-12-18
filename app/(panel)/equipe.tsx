import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, Pressable
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../utils/supabase';
import { logger } from '../../utils/logger';
import { tempoRelativo } from '../../utils/htmlUtils';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { AppHeader, EmptyState, InsetGroup, InsetRow, LoadingState, OptionSheet } from '../../components/ui';
import { Spacing, SpacingAlias } from '../../constants/Spacing';
import { TabularNums, TextStyles } from '../../constants/Typography';

interface AgenteCard {
  uid: string;
  name: string;
  email: string;
  municipio: string | null;
  supervisor: string | null;
  total: number;
  alto: number;
  medio: number;
  baixo: number;
  ultima: string | null;
}

type FiltroRisco = 'todos' | 'alto' | 'medio' | 'baixo';

interface DropdownOption { label: string; value: string }

interface DropdownProps {
  label: string;
  value: string;
  options: DropdownOption[];
  onSelect: (v: string) => void;
}

/** Linha de filtro que abre a folha de opções. */
function Dropdown({ label, value, options, onSelect }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find(o => o.value === value);

  return (
    <>
      <InsetRow
        title={label}
        value={selected?.label || label}
        onPress={() => setOpen(true)}
      />
      <OptionSheet
        visible={open}
        title={label}
        options={options.map(o => ({ key: o.value, title: o.label, selected: o.value === value }))}
        onSelect={key => { onSelect(key); setOpen(false); }}
        onDismiss={() => setOpen(false)}
      />
    </>
  );
}

export default function EquipeScreen() {
  const { theme } = useTheme();
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const [loading, setLoading] = useState(true);
  const [agentes, setAgentes] = useState<AgenteCard[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroRisco, setFiltroRisco] = useState<FiltroRisco>('todos');
  const [isMaster, setIsMaster] = useState(false);

  // Filtros Master Admin
  const [municipios, setMunicipios] = useState<string[]>([]);
  const [supervisores, setSupervisores] = useState<{ uid: string; name: string; municipio: string | null }[]>([]);
  const [filtroMunicipio, setFiltroMunicipio] = useState<string>('todos');
  const [filtroSupervisor, setFiltroSupervisor] = useState<string>('todos');
  // supervisorUid → agente UIDs vinculados via atribuicoes (vínculo real)
  const [atribuicoesMap, setAtribuicoesMap] = useState<Record<string, string[]>>({});

  useEffect(() => { loadEquipe(); }, [profile?.uid]);

  const loadEquipe = async () => {
    try {
      if (!profile) return;
      const master = ['master_admin', 'owner'].includes(profile.role);
      if (master) setIsMaster(true);

      const { data: supervisorsList, error: supervisorsError } = await supabase.rpc('list_operational_users', {
        p_role: 'supervisor', p_municipio: null, p_include_unapproved: false, p_offset: 0, p_limit: 500,
      });
      if (supervisorsError) throw supervisorsError;

      if (supervisorsList) setSupervisores(supervisorsList as any[]);

      const { data: agentesList, error: agentsError } = await supabase.rpc('list_operational_users', {
        p_role: 'agent', p_municipio: null, p_include_unapproved: false, p_offset: 0, p_limit: 500,
      });
      if (agentsError) throw agentsError;
      if (!agentesList) return;

      // Buscar vínculos reais supervisor→agente via tabela atribuicoes
      const agenteUids = agentesList.map((a: any) => a.uid);
      const { data: atribuicoesList } = await supabase
        .from('atribuicoes')
        .select('supervisor_uid, agente_uid')
        .in('agente_uid', agenteUids);

      const supAgenteMap: Record<string, string[]> = {};
      const agenteSupervNomes: Record<string, string[]> = {};
      if (atribuicoesList) {
        const supNomeMap: Record<string, string> = {};
        if (supervisorsList) {
          supervisorsList.forEach((s: any) => { supNomeMap[s.uid] = s.name; });
        }
        atribuicoesList.forEach((row: any) => {
          if (!supAgenteMap[row.supervisor_uid]) supAgenteMap[row.supervisor_uid] = [];
          supAgenteMap[row.supervisor_uid].push(row.agente_uid);
          if (!agenteSupervNomes[row.agente_uid]) agenteSupervNomes[row.agente_uid] = [];
          const nome = supNomeMap[row.supervisor_uid];
          if (nome) agenteSupervNomes[row.agente_uid].push(nome);
        });
      }
      setAtribuicoesMap(supAgenteMap);

      if (master) {
        const municsSet = new Set<string>();
        agentesList.forEach((a: any) => { if (a.municipio) municsSet.add(a.municipio); });
        setMunicipios(Array.from(municsSet).sort());
      }

      const trintaDiasAtras = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

      const cards: AgenteCard[] = await Promise.all(
        agentesList.map(async (agente: any) => {
          const { data: vistorias } = await supabase
            .from('vistorias')
            .select('nivelRisco, dataVistoria')
            .eq('agenteUid', agente.uid)
            .gte('dataVistoria', trintaDiasAtras)
            .order('dataVistoria', { ascending: false });

          const lista = vistorias || [];
          const alto = lista.filter((v: any) => v.nivelRisco === 'r3' || v.nivelRisco === 'r4' || v.nivelRisco === 'alto').length;
          const medio = lista.filter((v: any) => v.nivelRisco === 'r2' || v.nivelRisco === 'medio').length;
          const baixo = lista.filter((v: any) => v.nivelRisco === 'r1' || v.nivelRisco === 'baixo').length;
          const supNames = agenteSupervNomes[agente.uid] || [];

          return {
            uid: agente.uid,
            name: agente.name || '—',
            email: agente.email || '—',
            municipio: agente.municipio || null,
            supervisor: supNames.length > 0 ? supNames.join(', ') : null,
            total: lista.length,
            alto, medio, baixo,
            ultima: lista[0]?.dataVistoria || null,
          };
        })
      );

      setAgentes(cards.sort((a, b) => b.total - a.total));
    } catch (e) {
      logger.error('system', 'Erro ao carregar equipe', { erro: String(e) });
    } finally {
      setLoading(false);
    }
  };

  const supervisoresFiltrados = filtroMunicipio === 'todos'
    ? supervisores
    : supervisores.filter(s => s.municipio === filtroMunicipio);

  const filtrados = agentes.filter(a => {
    const q = busca.toLowerCase();
    const matchBusca =
      a.name.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q) ||
      (isMaster && (a.municipio?.toLowerCase().includes(q) ?? false));

    const matchRisco = filtroRisco === 'todos' ||
      (filtroRisco === 'alto' && a.alto > 0) ||
      (filtroRisco === 'medio' && a.medio > 0) ||
      (filtroRisco === 'baixo' && a.baixo > 0);

    const matchMunicipio = !isMaster || filtroMunicipio === 'todos' || a.municipio === filtroMunicipio;

    const matchSupervisor = !isMaster || filtroSupervisor === 'todos' ||
      (atribuicoesMap[filtroSupervisor]?.includes(a.uid) ?? false);

    return matchBusca && matchRisco && matchMunicipio && matchSupervisor;
  });

  const hasFilters = busca.length > 0 || filtroRisco !== 'todos' || filtroMunicipio !== 'todos' || filtroSupervisor !== 'todos';

  const clearAll = () => {
    setBusca('');
    setFiltroRisco('todos');
    setFiltroMunicipio('todos');
    setFiltroSupervisor('todos');
  };

  // Dropdown options
  const riscoOpts: DropdownOption[] = [
    { label: 'Todos os riscos', value: 'todos' },
    { label: 'R3 e R4', value: 'alto' },
    { label: 'Risco médio', value: 'medio' },
    { label: 'Risco baixo', value: 'baixo' },
  ];

  const municipioOpts: DropdownOption[] = [
    { label: 'Todos os municípios', value: 'todos' },
    ...municipios.map(m => ({ label: m, value: m })),
  ];

  const supervisorOpts: DropdownOption[] = [
    { label: 'Todos os supervisores', value: 'todos' },
    ...supervisoresFiltrados.map(s => ({ label: s.name, value: s.uid })),
  ];

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando equipe operacional..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Equipe operacional"
        subtitle={`${filtrados.length} de ${agentes.length} agente${agentes.length !== 1 ? 's' : ''}`}
        onBack={() => router.back()}
        {...(hasFilters ? { actionIcon: 'x' as const, actionLabel: 'Limpar filtros', onAction: clearAll } : {})}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 72 }}
      />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Campo de busca */}
        <View style={[styles.searchInput, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Feather name="search" size={16} color={theme.textSecondary} />
          <TextInput
            style={[styles.searchText, { color: theme.text }]}
            value={busca}
            onChangeText={setBusca}
            placeholder={isMaster ? 'Nome, e-mail ou município...' : 'Buscar agente...'}
            placeholderTextColor={theme.textSecondary}
          />
          {busca.length > 0 && (
            <TouchableOpacity
              style={styles.searchClear}
              onPress={() => setBusca('')}
              accessibilityRole="button"
              accessibilityLabel="Limpar busca"
            >
              <Feather name="x-circle" size={16} color={theme.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filtros */}
        <InsetGroup>
          <Dropdown
            label="Risco"
            value={filtroRisco}
            options={riscoOpts}
            onSelect={v => setFiltroRisco(v as FiltroRisco)}
          />

          {/* Município — só Master Admin */}
          {isMaster && municipios.length > 0 && (
            <Dropdown
              label="Município"
              value={filtroMunicipio}
              options={municipioOpts}
              onSelect={v => { setFiltroMunicipio(v); setFiltroSupervisor('todos'); }}
            />
          )}

          {/* Supervisor — só Master Admin */}
          {isMaster && supervisoresFiltrados.length > 0 && (
            <Dropdown
              label="Supervisor"
              value={filtroSupervisor}
              options={supervisorOpts}
              onSelect={setFiltroSupervisor}
            />
          )}
        </InsetGroup>

        {filtrados.length === 0 ? (
          <EmptyState
            icon="users"
            title="Nenhum agente encontrado"
            description="Tente ajustar a busca, o município ou o filtro de risco."
            actionLabel={hasFilters ? 'Limpar filtros' : undefined}
            onAction={hasFilters ? clearAll : undefined}
          />
        ) : (
          <InsetGroup header="Agentes · mais vistorias primeiro" separatorInset={68}>
            {filtrados.map(agente => (
              <Pressable
                key={agente.uid}
                style={({ pressed }) => [styles.agentRow, pressed && { backgroundColor: theme.sunken }]}
                onPress={() => router.push(`/(panel)/agente?uid=${agente.uid}`)}
                accessibilityRole="button"
              >
                {/* Avatar */}
                <View style={[styles.avatarCircle, { backgroundColor: theme.primary }]}>
                  <Text style={[styles.avatarText, { color: theme.onPrimary }]}>{agente.name[0]?.toUpperCase() || '?'}</Text>
                </View>

                {/* Info */}
                <View style={styles.agentCopy}>
                  <Text style={[styles.agenteName, { color: theme.text }]} numberOfLines={1}>{agente.name}</Text>
                  <Text style={[styles.agenteEmail, { color: theme.textSecondary }]} numberOfLines={1}>{agente.email}</Text>

                  {/* Município (master) e supervisor (todos) */}
                  {(agente.supervisor || (isMaster && agente.municipio)) && (
                    <View style={styles.tagsRow}>
                      {isMaster && agente.municipio && (
                        <View style={styles.tag}>
                          <Feather name="map-pin" size={12} color={theme.textSecondary} />
                          <Text style={[styles.tagText, { color: theme.textSecondary }]}>{agente.municipio}</Text>
                        </View>
                      )}
                      {agente.supervisor && (
                        <View style={styles.tag}>
                          <Feather name="user" size={12} color={theme.textSecondary} />
                          <Text style={[styles.tagText, { color: theme.textSecondary }]} numberOfLines={1}>
                            {agente.supervisor}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}

                  {/* Stats de risco */}
                  <View style={styles.statsRow}>
                    <View style={[styles.statChip, { backgroundColor: theme.riscoR4Light }]}>
                      <Text style={[styles.statText, { color: theme.riscoR4Text }]}>{agente.alto} · R3 e R4</Text>
                    </View>
                    <View style={[styles.statChip, { backgroundColor: theme.riscoR2Light }]}>
                      <Text style={[styles.statText, { color: theme.riscoR2Text }]}>{agente.medio} · Risco médio</Text>
                    </View>
                    <View style={[styles.statChip, { backgroundColor: theme.riscoR1Light }]}>
                      <Text style={[styles.statText, { color: theme.riscoR1Text }]}>{agente.baixo} · Risco baixo</Text>
                    </View>
                  </View>
                </View>

                {/* Contagem + tempo */}
                <View style={styles.totals}>
                  <Text style={[styles.totalCount, { color: theme.text }]}>{agente.total}</Text>
                  <Text style={[styles.totalLabel, { color: theme.textSecondary }]}>30d</Text>
                  <Text style={[styles.ultimaAt, { color: theme.textSecondary }]}>{tempoRelativo(agente.ultima)}</Text>
                </View>
              </Pressable>
            ))}
          </InsetGroup>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingTop: Spacing[3], gap: Spacing[4] },

  // Busca
  searchInput: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: SpacingAlias.radiusLg, borderWidth: 1, paddingLeft: 14, minHeight: 46,
    marginHorizontal: 16,
  },
  searchText: { flex: 1, minHeight: 44, fontSize: TextStyles.body.fontSize },
  searchClear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },

  // Linhas de agente
  agentRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  avatarCircle: {
    width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center',
    flexShrink: 0,
  },
  avatarText: { ...TextStyles.headline },
  agentCopy: { flex: 1, minWidth: 0 },
  agenteName: { ...TextStyles.headline },
  agenteEmail: { ...TextStyles.subhead },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tagText: { ...TextStyles.footnote },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  statChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: SpacingAlias.radiusFull },
  statText: { ...TextStyles.caption, ...TabularNums, fontWeight: '600' },
  totals: { alignItems: 'flex-end' },
  totalCount: { ...TextStyles.title2, ...TabularNums },
  totalLabel: { ...TextStyles.caption2 },
  ultimaAt: { ...TextStyles.caption2, marginTop: 4, textAlign: 'right' },
});
