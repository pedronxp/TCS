import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView,
  ActivityIndicator, RefreshControl, TextInput, Alert
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import {
  AppHeader, Badge, EmptyState, FormField, FormSheet, InsetGroup, InsetRow, LoadingState, MetricCard,
} from '../../../components/ui';
import { HitSlop } from '../../../constants/Spacing';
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

  const num = (n: number) => n.toLocaleString('pt-BR');
  const podeVoltar = router.canGoBack();
  const cabecalho = (
    <AppHeader
      title="Rede municipal"
      {...(podeVoltar ? { onBack: () => router.back(), backLabel: 'Início' } : {})}
      {...(podeAdministrar ? { actionIcon: 'plus' as const, actionLabel: 'Novo município', onAction: () => setCriandoMunicipio(true) } : {})}
      style={{ paddingTop: insets.top }}
    />
  );

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        {cabecalho}
        <LoadingState message="Carregando municípios..." />
      </View>
    );
  }

  if (erro) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        {cabecalho}
        <View style={styles.errorWrap}>
          <ErrorState title="Falha ao carregar" message={erro} onRetry={() => carregar(true)} />
        </View>
      </View>
    );
  }

  const percentualR3R4 = (m: MunicipioData) =>
    m.totalVistorias > 0 ? Math.round((m.altoRisco / m.totalVistorias) * 100) : 0;

  const resumoMunicipio = (m: MunicipioData) => [
    `${num(m.totalVistorias)} ${m.totalVistorias === 1 ? 'vistoria' : 'vistorias'}`,
    `${m.agentes} ${m.agentes === 1 ? 'agente' : 'agentes'}`,
    `${percentualR3R4(m)}% em R3–R4`,
  ].join(' · ');

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {cabecalho}
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => carregar(true)} tintColor={theme.primary} />}
      >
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
          <Text style={[TextStyles.subhead, styles.contagem, { color: theme.textSecondary }]}>
            {`${municipios.length} ${municipios.length === 1 ? 'município registrado' : 'municípios registrados'}`}
          </Text>
        </View>

        <View style={styles.metricGrid}>
          <MetricCard value={num(municipios.length)} label="Municípios" tone="neutral" style={styles.metricHalf} />
          <MetricCard value={num(totalVistorias)} label="Vistorias" tone="neutral" style={styles.metricHalf} />
          <MetricCard value={num(totalAgentes)} label="Agentes" tone="neutral" style={styles.metricHalf} />
          {/* O servidor conta R3 e R4 juntos: rótulo e cor da soma, não de um nível só. */}
          <MetricCard value={num(totalAltoRisco)} label="R3–R4" detail="Risco alto e muito alto" tone="purple" style={styles.metricHalf} />
        </View>

        {filtrados.length === 0 ? (
          <EmptyState icon="map" title="Nenhum município" description={podeAdministrar ? 'Ajuste a busca ou cadastre o primeiro território.' : 'Ajuste a busca.'} />
        ) : (
          <InsetGroup
            header={`Por volume de vistorias · ${filtrados.length}`}
            footer={podeAdministrar
              ? 'Toque num município para ver e editar os domínios de e-mail aceitos no cadastro.'
              : 'Toque num município para ver os domínios de e-mail aceitos no cadastro.'}
            separatorInset={52}
          >
            {filtrados.map((m) => {
              const posicao = municipios.indexOf(m) + 1;
              const expanded = expandedMun === m.nome;
              const editando = editandoDominio === m.nome;
              return (
                <React.Fragment key={m.nome}>
                  <InsetRow
                    leading={<Text style={[TextStyles.headline, styles.posicao, { color: theme.textSecondary }]}>{posicao}</Text>}
                    title={m.nome}
                    subtitle={resumoMunicipio(m)}
                    chevron={false}
                    trailing={(
                      <View style={styles.linhaFim}>
                        <Badge label={`${num(m.altoRisco)} R3–R4`} variant="neutral" size="sm" />
                        <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={theme.textTertiary} />
                      </View>
                    )}
                    onPress={() => setExpandedMun(expanded ? null : m.nome)}
                    accessibilityHint={expanded ? 'Recolhe os domínios de e-mail' : 'Mostra os domínios de e-mail'}
                  />

                  {expanded && (
                    <View style={[styles.expandSection, { borderTopColor: theme.divider }]}>
                      <View style={styles.domainHeader}>
                        <Text accessibilityRole="header" style={[styles.domainTitle, { color: theme.textSecondary }]}>Domínios de e-mail autorizados</Text>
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

                      {podeAdministrar && !editando ? (
                        <Pressable
                          onPress={() => setEditandoDominio(m.nome)}
                          accessibilityRole="button"
                          accessibilityLabel={`Adicionar domínio a ${m.nome}`}
                          style={[styles.domainRow, styles.addRow, { borderTopColor: theme.divider }]}
                        >
                          <Feather name="plus-circle" size={20} color={theme.primaryText} />
                          <Text style={[TextStyles.body, { color: theme.primaryText }]}>Adicionar domínio</Text>
                        </Pressable>
                      ) : null}

                      {editando && (
                        <View style={styles.domainInputRow}>
                          <View style={[styles.domainInputWrap, { backgroundColor: theme.sunken }]}>
                            <Text style={[TextStyles.body, { color: theme.textSecondary }]}>@</Text>
                            <TextInput
                              style={[styles.domainInput, { color: theme.text }]}
                              value={novoDominio}
                              onChangeText={setNovoDominio}
                              placeholder="prefeitura.sp.gov.br"
                              placeholderTextColor={theme.textSecondary}
                              accessibilityLabel="Novo domínio de e-mail"
                              autoCapitalize="none"
                              autoCorrect={false}
                              keyboardType="email-address"
                              autoFocus
                            />
                          </View>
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

      <FormSheet
        visible={criandoMunicipio}
        title="Novo município"
        onCancel={() => setCriandoMunicipio(false)}
        onSubmit={() => void criarMunicipio()}
        submitLabel="Cadastrar"
        submitDisabled={salvando || !novoMunNome.trim() || !novoMunEstado.trim() || novoMunUF.trim().length !== 2}
        submitting={salvando}
      >
        <InsetGroup header="Território" footer="Nome, estado e UF são obrigatórios para identificar o território.">
          <FormField variant="settings" label="Município" value={novoMunNome} onChangeText={setNovoMunNome} placeholder="Nome do município" autoCapitalize="words" inputStyle={styles.campoEsq} />
          <FormField variant="settings" label="Estado" value={novoMunEstado} onChangeText={setNovoMunEstado} placeholder="Ex.: Minas Gerais" autoCapitalize="words" inputStyle={styles.campoEsq} />
          <FormField variant="settings" label="UF" value={novoMunUF} onChangeText={t => setNovoMunUF(t.toUpperCase())} placeholder="MG" autoCapitalize="characters" maxLength={2} inputStyle={styles.campoEsq} />
        </InsetGroup>
      </FormSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  errorWrap: { flex: 1, justifyContent: 'center', padding: 24 },
  scrollContent: { gap: 16, paddingTop: 4 },
  section: { marginHorizontal: 16 },
  contagem: { marginTop: 10, marginLeft: 4 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginHorizontal: 16 },
  metricHalf: { width: '47%', flexGrow: 1 },
  searchInput: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 10, paddingHorizontal: 10, minHeight: 36,
  },
  searchText: { ...TextStyles.body, flex: 1, paddingVertical: 7 },
  posicao: { width: 24, textAlign: 'center' },
  linhaFim: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  expandSection: {
    borderTopWidth: StyleSheet.hairlineWidth, marginLeft: 52, paddingRight: 16, paddingBottom: 12,
  },
  domainHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  domainTitle: { ...TextStyles.footnote, flex: 1, textTransform: 'uppercase' },
  domainEmpty: { ...TextStyles.subhead, paddingBottom: 4 },
  domainRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth,
  },
  addRow: { justifyContent: 'flex-start' },
  domainText: { ...TextStyles.body, flex: 1 },
  iconButton: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginRight: -10,
  },
  domainInputRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  domainInputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 10, paddingHorizontal: 12, minHeight: 44 },
  domainInput: { ...TextStyles.body, flex: 1, minHeight: 44 },
  domainAddBtn: {
    width: 44, height: 44, borderRadius: 10,
    justifyContent: 'center', alignItems: 'center',
  },
  campoEsq: { textAlign: 'left' },
});
