import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView,
  ActivityIndicator, RefreshControl, TextInput, Alert
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import {
  EmptyState, FormField, MetricCard, Button, IconTile, InsetGroup, InsetRow, LargeTitle, LoadingState,
} from '../../../components/ui';
import { HitSlop, SpacingAlias } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';

/*
  SQL to create the RPC in Supabase:
  CREATE OR REPLACE FUNCTION get_municipios_stats()
  RETURNS TABLE (
    municipio TEXT,
    total_vistorias BIGINT,
    alto_risco BIGINT,
    total_agentes BIGINT
  ) AS $$
  BEGIN
    RETURN QUERY
    WITH VStats AS (
      SELECT v.municipio as mun, COUNT(*) as tv, SUM(CASE WHEN v."nivelRisco" IN ('r3', 'r4', 'alto') THEN 1 ELSE 0 END) as ar
      FROM vistorias v WHERE v.municipio IS NOT NULL GROUP BY v.municipio
    ),
    UStats AS (
      SELECT u.municipio as mun, COUNT(*) as ta FROM users u 
      WHERE u.role = 'agent' AND u."isApproved" = true AND u.municipio IS NOT NULL GROUP BY u.municipio
    ),
    AllMuns AS (SELECT mun FROM VStats UNION SELECT mun FROM UStats)
    SELECT m.mun as municipio, COALESCE(v.tv, 0) as total_vistorias, COALESCE(v.ar, 0) as alto_risco, COALESCE(u.ta, 0) as total_agentes
    FROM AllMuns m LEFT JOIN VStats v ON m.mun = v.mun LEFT JOIN UStats u ON m.mun = u.mun;
  END;
  $$ LANGUAGE plpgsql;
*/

interface MunicipioData {
  nome: string;
  totalVistorias: number;
  altoRisco: number;
  agentes: number;
  dominiosEmail: string[] | null;
}

export default function MunicipiosScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  // No aplicativo, cadastrar e editar município é só do proprietário; os demais consultam.
  const podeAdministrar = useAuth().profile?.role === 'owner';
  const bottomPad = useBottomTabPadding();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [municipios, setMunicipios] = useState<MunicipioData[]>([]);
  const [busca, setBusca] = useState('');
  const [expandedMun, setExpandedMun] = useState<string | null>(null);
  const [editandoDominio, setEditandoDominio] = useState<string | null>(null);
  const [novoDominio, setNovoDominio] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [criandoMunicipio, setCriandoMunicipio] = useState(false);
  const [novoMunNome, setNovoMunNome] = useState('');
  const [novoMunEstado, setNovoMunEstado] = useState('');
  const [novoMunUF, setNovoMunUF] = useState('');

  const carregar = async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    setErro(null);
    try {
      const [statsRes, municipiosRes] = await Promise.all([
        supabase.rpc('get_municipios_stats'),
        supabase.from('municipios').select('nome, dominios_email'),
      ]);

      if (statsRes.error) throw statsRes.error;
      if (municipiosRes.error) throw municipiosRes.error;

      const stats = statsRes.data || [];
      const munConfigs: Record<string, string[] | null> = {};
      (municipiosRes.data || []).forEach((m: any) => {
        munConfigs[m.nome] = m.dominios_email;
      });

      const mapa: Record<string, MunicipioData> = {};

      // Seed com todos os municípios cadastrados (mesmo sem atividade)
      Object.keys(munConfigs).forEach(nome => {
        mapa[nome] = { nome, totalVistorias: 0, altoRisco: 0, agentes: 0, dominiosEmail: munConfigs[nome] };
      });

      stats.forEach((s: any) => {
        if (!s.municipio) return;
        if (!mapa[s.municipio]) {
          mapa[s.municipio] = { 
            nome: s.municipio, 
            totalVistorias: 0, 
            altoRisco: 0, 
            agentes: 0, 
            dominiosEmail: munConfigs[s.municipio] ?? null 
          };
        }
        mapa[s.municipio].totalVistorias += Number(s.total_vistorias || 0);
        mapa[s.municipio].altoRisco += Number(s.alto_risco || 0);
        mapa[s.municipio].agentes += Number(s.total_agentes || 0);
      });

      setMunicipios(Object.values(mapa).sort((a, b) => b.totalVistorias - a.totalVistorias));
    } catch (e: any) {
      logger.error('system', 'Erro municípios', { erro: String(e) });
      setErro('Não foi possível carregar os dados dos municípios.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { carregar(); }, []));

  const adicionarDominio = async (mun: MunicipioData) => {
    const dom = novoDominio.trim().toLowerCase().replace(/^@/, '');
    if (!dom || !dom.includes('.')) {
      Alert.alert('Domínio inválido', 'Informe um domínio válido, ex: prefeitura.sp.gov.br');
      return;
    }
    setSalvando(true);
    try {
      const atual = mun.dominiosEmail || [];
      if (atual.includes(dom)) {
        Alert.alert('Duplicado', 'Este domínio já está na lista.');
        return;
      }
      const novos = [...atual, dom];
      const { error } = await supabase.rpc('set_municipio_email_domains', {
        p_nome: mun.nome,
        p_dominios: novos,
      });
      if (error) throw error;
      setMunicipios(prev => prev.map(m =>
        m.nome === mun.nome ? { ...m, dominiosEmail: novos } : m
      ));
      setNovoDominio('');
      setEditandoDominio(null);
    } catch (e: any) {
      const msg = e?.code === '42501'
        ? 'Permissão negada. Verifique se você tem perfil de master admin.'
        : e?.message || 'Não foi possível salvar o domínio.';
      Alert.alert('Erro', msg);
      logger.error('system', 'Erro salvar domínio', { erro: e?.message || JSON.stringify(e), code: e?.code });
    } finally {
      setSalvando(false);
    }
  };

  const criarMunicipio = async () => {
    const nome = novoMunNome.trim();
    const estado = novoMunEstado.trim();
    const uf = novoMunUF.trim().toUpperCase();
    if (!nome) {
      Alert.alert('Nome inválido', 'Digite o nome do município.');
      return;
    }
    if (!estado) {
      Alert.alert('Estado obrigatório', 'Digite o nome do estado (ex: São Paulo).');
      return;
    }
    if (!uf || uf.length !== 2) {
      Alert.alert('UF inválida', 'Digite a sigla do estado com 2 letras (ex: SP).');
      return;
    }
    if (municipios.some(m => m.nome.toLowerCase() === nome.toLowerCase())) {
      Alert.alert('Duplicado', 'Este município já está cadastrado.');
      return;
    }
    setSalvando(true);
    try {
      const { error } = await supabase.rpc('create_municipio', {
        p_nome: nome,
        p_estado: estado,
        p_uf: uf,
      });
      if (error) throw error;
      setMunicipios(prev => [...prev, { nome, totalVistorias: 0, altoRisco: 0, agentes: 0, dominiosEmail: null }]);
      setNovoMunNome('');
      setNovoMunEstado('');
      setNovoMunUF('');
      setCriandoMunicipio(false);
      Alert.alert('Município criado', `"${nome}" foi adicionado com sucesso.`);
    } catch (e: any) {
      const msg = e?.code === '42501'
        ? 'Permissão negada. Verifique se você tem perfil de master admin.'
        : e?.code === '23505'
        ? 'Este município já está cadastrado.'
        : 'Não foi possível criar o município. Tente novamente.';
      Alert.alert('Erro', msg);
      logger.error('system', 'Erro criar município', { erro: e?.message || JSON.stringify(e), code: e?.code });
    } finally {
      setSalvando(false);
    }
  };

  const removerDominio = async (mun: MunicipioData, dominio: string) => {
    Alert.alert('Remover domínio', `Remover @${dominio}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Remover', style: 'destructive', onPress: async () => {
        try {
          const novos = (mun.dominiosEmail || []).filter(d => d !== dominio);
          const { error } = await supabase.rpc('set_municipio_email_domains', {
            p_nome: mun.nome,
            p_dominios: novos,
          });
          if (error) throw error;
          setMunicipios(prev => prev.map(m =>
            m.nome === mun.nome ? { ...m, dominiosEmail: novos.length > 0 ? novos : null } : m
          ));
        } catch (e: any) {
          const msg = e?.code === '42501'
            ? 'Permissão negada. Verifique se você tem perfil de master admin.'
            : 'Não foi possível remover o domínio.';
          Alert.alert('Erro', msg);
        }
      }},
    ]);
  };

  const filtrados = municipios.filter(m =>
    !busca || m.nome.toLowerCase().includes(busca.toLowerCase())
  );
  const totalVistorias = municipios.reduce((sum, item) => sum + item.totalVistorias, 0);
  const totalAgentes = municipios.reduce((sum, item) => sum + item.agentes, 0);
  const totalAltoRisco = municipios.reduce((sum, item) => sum + item.altoRisco, 0);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <LoadingState message="Carregando municípios..." />
      </View>
    );
  }

  if (erro) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <LargeTitle title="Municípios" />
        <View style={styles.errorWrap}>
          <ErrorState
            title="Falha ao carregar"
            message={erro}
            onRetry={() => carregar(true)}
          />
        </View>
      </View>
    );
  }

  const percentualR3R4 = (m: MunicipioData) =>
    m.totalVistorias > 0 ? Math.round((m.altoRisco / m.totalVistorias) * 100) : 0;

  const resumoMunicipio = (m: MunicipioData) => {
    const partes = [
      `${m.totalVistorias} ${m.totalVistorias === 1 ? 'vistoria' : 'vistorias'}`,
      `${m.agentes} ${m.agentes === 1 ? 'agente' : 'agentes'}`,
    ];
    if (m.altoRisco > 0) partes.push(`${m.altoRisco} em R3 e R4 (${percentualR3R4(m)}%)`);
    return partes.join(' · ');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top, paddingBottom: bottomPad }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
        <LargeTitle
          title="Municípios"
          subtitle={`${municipios.length} ${municipios.length === 1 ? 'município registrado' : 'municípios registrados'}`}
          trailing={podeAdministrar ? (
            <Pressable
              onPress={() => setCriandoMunicipio(value => !value)}
              hitSlop={HitSlop}
              accessibilityRole="button"
              accessibilityLabel={criandoMunicipio ? 'Fechar cadastro de município' : 'Novo município'}
              accessibilityState={{ expanded: criandoMunicipio }}
              style={({ pressed }) => [styles.barButton, pressed && { backgroundColor: theme.sunken }]}
            >
              <Feather name={criandoMunicipio ? 'x' : 'plus'} size={24} color={theme.primaryText} />
            </Pressable>
          ) : undefined}
        />

        {/* Formulário inline para novo município */}
        {criandoMunicipio && (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={[styles.groupHeader, { color: theme.textSecondary }]}>Novo município</Text>
            <View style={[styles.newMunForm, { backgroundColor: theme.surface }]}>
              <FormField
                label="Município"
                required
                value={novoMunNome}
                onChangeText={setNovoMunNome}
                placeholder="Nome do município"
                autoCapitalize="words"
                autoFocus
              />
              <View style={styles.newMunRow}>
                <FormField
                  label="Estado"
                  required
                  containerStyle={styles.estadoField}
                  value={novoMunEstado}
                  onChangeText={setNovoMunEstado}
                  placeholder="Estado (ex: São Paulo)"
                  autoCapitalize="words"
                />
                <FormField
                  label="UF"
                  required
                  containerStyle={styles.ufField}
                  value={novoMunUF}
                  onChangeText={t => setNovoMunUF(t.toUpperCase())}
                  placeholder="UF"
                  autoCapitalize="characters"
                  maxLength={2}
                />
              </View>
              <Button label="Cadastrar município" variant="primary" onPress={criarMunicipio} loading={salvando} disabled={salvando} fullWidth />
            </View>
            <Text style={[styles.groupFooter, { color: theme.textSecondary }]}>Nome, estado e UF são obrigatórios para identificar o território.</Text>
          </View>
        )}

        <View style={styles.section}>
          <View style={[styles.searchInput, { backgroundColor: theme.sunken }]}>
            <Feather name="search" size={17} color={theme.textSecondary} />
            <TextInput
              style={[styles.searchText, { color: theme.text }]}
              value={busca}
              onChangeText={setBusca}
              placeholder="Buscar município"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Buscar município"
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.metricsRow}>
          <MetricCard value={municipios.length} label="Municípios" style={styles.metricCard} />
          <MetricCard value={totalVistorias} label="Vistorias" style={styles.metricCard} />
          <MetricCard value={totalAgentes} label="Agentes" tone="success" style={styles.metricCard} />
          <MetricCard value={totalAltoRisco} label="R3 e R4" tone="danger" style={styles.metricCard} />
        </ScrollView>

        {filtrados.length === 0 ? (
          <EmptyState icon="map" title="Nenhum município" description={podeAdministrar ? 'Ajuste a busca ou cadastre o primeiro território.' : 'Ajuste a busca.'} />
        ) : (
          <InsetGroup
            header="Por número de vistorias"
            footer="Toque em um município para ver os domínios de e-mail autorizados."
            separatorInset={58}
          >
            {filtrados.map((m, i) => {
              const expanded = expandedMun === m.nome;
              const editando = editandoDominio === m.nome;
              return (
                <React.Fragment key={m.nome}>
                  <InsetRow
                    leading={<IconTile icon="map-pin" color={m.altoRisco > 0 ? 'orange' : 'blue'} />}
                    title={m.nome}
                    subtitle={resumoMunicipio(m)}
                    value={`${i + 1}º`}
                    chevron={false}
                    trailing={<Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={theme.textTertiary} />}
                    onPress={() => setExpandedMun(expanded ? null : m.nome)}
                    accessibilityHint={expanded ? 'Recolhe os domínios de e-mail' : 'Mostra os domínios de e-mail'}
                  />

                  {expanded && (
                    <View style={[styles.expandSection, { borderTopColor: theme.divider }]}>
                      <View style={styles.domainHeader}>
                        <Text accessibilityRole="header" style={[styles.domainTitle, { color: theme.textSecondary }]}>Domínios de e-mail autorizados</Text>
                        {podeAdministrar ? (
                          <Pressable
                            onPress={() => setEditandoDominio(editando ? null : m.nome)}
                            hitSlop={HitSlop}
                            accessibilityRole="button"
                            accessibilityLabel={editando ? 'Fechar novo domínio' : `Adicionar domínio a ${m.nome}`}
                            accessibilityState={{ expanded: editando }}
                            style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: theme.sunken }]}
                          >
                            <Feather name={editando ? 'x' : 'plus-circle'} size={22} color={theme.primaryText} />
                          </Pressable>
                        ) : null}
                      </View>

                      {(!m.dominiosEmail || m.dominiosEmail.length === 0) && (
                        <Text style={[styles.domainEmpty, { color: theme.textSecondary }]}>
                          Sem restrição: qualquer e-mail é aceito.
                        </Text>
                      )}

                      {(m.dominiosEmail || []).map(dom => (
                        <View key={dom} style={[styles.domainRow, { borderTopColor: theme.divider }]}>
                          <Text style={[styles.domainText, { color: theme.text }]} numberOfLines={1}>@{dom}</Text>
                          {podeAdministrar ? (
                            <Pressable
                              onPress={() => removerDominio(m, dom)}
                              hitSlop={HitSlop}
                              accessibilityRole="button"
                              accessibilityLabel={`Remover domínio ${dom}`}
                              style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: theme.sunken }]}
                            >
                              <Feather name="minus-circle" size={22} color={theme.error} />
                            </Pressable>
                          ) : null}
                        </View>
                      ))}

                      {editando && (
                        <View style={styles.domainInputRow}>
                          <TextInput
                            style={[styles.domainInput, { backgroundColor: theme.sunken, color: theme.text }]}
                            value={novoDominio}
                            onChangeText={setNovoDominio}
                            placeholder="prefeitura.sp.gov.br"
                            placeholderTextColor={theme.textSecondary}
                            accessibilityLabel="Novo domínio de e-mail"
                            autoCapitalize="none"
                            autoCorrect={false}
                            keyboardType="email-address"
                          />
                          <Pressable
                            style={[styles.domainAddBtn, { backgroundColor: theme.primary }, salvando && { opacity: theme.disabledOpacity }]}
                            onPress={() => adicionarDominio(m)}
                            disabled={salvando}
                            accessibilityRole="button"
                            accessibilityLabel="Salvar domínio"
                            accessibilityState={{ disabled: salvando, busy: salvando }}
                          >
                            {salvando
                              ? <ActivityIndicator size="small" color={theme.onPrimary} />
                              : <Feather name="check" size={20} color={theme.onPrimary} />
                            }
                          </Pressable>
                        </View>
                      )}
                    </View>
                  )}
                </React.Fragment>
              );
            })}
          </InsetGroup>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  errorWrap: { flex: 1, justifyContent: 'center', padding: 24 },
  scrollContent: { gap: 20 },
  barButton: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
  },
  section: { marginHorizontal: 16 },
  groupHeader: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: 16, marginBottom: 6 },
  groupFooter: { ...TextStyles.footnote, marginHorizontal: 16, marginTop: 6 },
  newMunForm: { borderRadius: SpacingAlias.radiusLg, padding: 16, gap: 14 },
  newMunRow: { flexDirection: 'row', gap: 10 },
  estadoField: { flex: 2 },
  ufField: { width: 86 },
  searchInput: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 10, paddingHorizontal: 10, minHeight: 44,
  },
  searchText: { ...TextStyles.body, flex: 1, paddingVertical: 8 },
  metricsRow: { gap: 10, paddingHorizontal: 16 },
  metricCard: { width: 112 },
  expandSection: {
    borderTopWidth: StyleSheet.hairlineWidth, marginLeft: 58, paddingRight: 16, paddingBottom: 12,
  },
  domainHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  domainTitle: { ...TextStyles.footnote, flex: 1, textTransform: 'uppercase' },
  domainEmpty: { ...TextStyles.subhead, paddingBottom: 4 },
  domainRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth,
  },
  domainText: { ...TextStyles.body, flex: 1 },
  iconButton: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginRight: -10,
  },
  domainInputRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  domainInput: {
    ...TextStyles.body, flex: 1, minHeight: 44, borderRadius: 10, paddingHorizontal: 12,
  },
  domainAddBtn: {
    width: 44, height: 44, borderRadius: 10,
    justifyContent: 'center', alignItems: 'center',
  },
});
