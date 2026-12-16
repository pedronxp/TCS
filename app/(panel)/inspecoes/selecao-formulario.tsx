import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Alert } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useTraining } from '../../../context/TrainingContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { supabase } from '../../../utils/supabase';
import { getInactiveSystemFormCodes, getFormulariosCache, replaceSystemFormCatalog, upsertFormulariosCache } from '../../../utils/database';
import { lerCodigoSistemaCache, serializarClassificacaoCache } from '../../../utils/formularioCache';
import {
  AppHeader,
  Button,
  EmptyState,
  ErrorState,
  FlowProgress,
  IconTile,
  InsetGroup,
  LoadingState,
  SectionHeader,
  StateBanner,
} from '../../../components/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSubscription } from '../../../context/SubscriptionContext';
import { TextStyles } from '../../../constants/Typography';
import { tcTile, TcTileColor } from '../../../constants/tokens';
import { Spacing, SpacingAlias } from '../../../constants/Spacing';
import { descreverEndereco, FORMULARIO_SEM_ENDERECO } from '../../../utils/localVistoria';

// ─── Built-in JSON form catalog (mirrors formularios_list_screen.dart) ─────────
const FORMULARIOS_BUILTIN = [
  {
    id: 'risco_inundacao_v1',
    titulo: 'Risco de Inundação e Alagamento',
    descricao: 'Água acumulada, enxurrada, erosão e áreas atingidas.',
    asset: require('../../../assets/formularios/risco_inundacao_v1.json'),
    icon: 'water-alert' as const,
    tile: 'blue' as const,
    featureCode: 'inspection_standard',
    isBuiltin: true,
  },
  {
    id: 'risco_incendio_vegetacao_v1',
    titulo: 'Risco de Incêndio em Vegetação',
    descricao: 'Vegetação seca, fumaça, fogo e propagação para áreas ocupadas.',
    asset: require('../../../assets/formularios/risco_incendio_vegetacao_v1.json'),
    icon: 'fire-alert' as const,
    tile: 'red' as const,
    featureCode: 'inspection_standard',
    isBuiltin: true,
  },
  {
    id: 'inspecao_ponte_passarela_v1',
    titulo: 'Inspeção de Ponte e Passarela',
    descricao: 'Danos visíveis, fundações, erosão e segurança de uso.',
    asset: require('../../../assets/formularios/inspecao_ponte_passarela_v1.json'),
    icon: 'bridge' as const,
    tile: 'purple' as const,
    featureCode: 'inspection_standard',
    isBuiltin: true,
  },
  {
    id: 'inspecao_bueiro_drenagem_v1',
    titulo: 'Inspeção de Bueiro e Drenagem',
    descricao: 'Obstrução, transbordamento, erosão e danos em vias.',
    asset: require('../../../assets/formularios/inspecao_bueiro_drenagem_v1.json'),
    icon: 'pipe-leak' as const,
    tile: 'teal' as const,
    featureCode: 'inspection_standard',
    isBuiltin: true,
  },
  {
    id: 'avaliacao_arvore_cbmmg_v1',
    titulo: 'Risco em Árvore',
    descricao: 'Árvores ou galhos com risco de queda.',
    asset: require('../../../assets/formularios/avaliacao_arvore_cbmmg_v1.json'),
    icon: 'tree-outline' as const,
    featureCode: 'inspection_arv',
    isBuiltin: true,
  },
  {
    id: 'vistoria_deslizamento_v3',
    titulo: 'Risco de Deslizamento',
    descricao: 'Encostas, barrancos e movimentação do solo.',
    asset: require('../../../assets/formularios/vistoria_deslizamento_v3.json'),
    icon: 'image-filter-hdr' as const,
    featureCode: 'inspection_standard',
    isBuiltin: true,
  },
  {
    id: 'risco_estrutural_novo_v2',
    titulo: 'Risco em Edificação',
    descricao: 'Rachaduras, danos e segurança do imóvel.',
    asset: require('../../../assets/formularios/risco_estrutural_novo_v2.json'),
    icon: 'home-city-outline' as const,
    featureCode: 'inspection_standard',
    isBuiltin: true,
  },
  {
    id: 'vistoria_geral_v1',
    titulo: 'Vistoria Geral da Defesa Civil',
    descricao: 'Relatório curto para casos que não cabem nos outros modelos.',
    asset: require('../../../assets/formularios/vistoria_geral_v1.json'),
    icon: 'clipboard-text-outline' as const,
    featureCode: 'inspection_standard',
    isBuiltin: true,
  },
];

interface FormularioItem {
  id: string;
  systemCode?: string | null;
  titulo: string;
  descricao?: string;
  versao?: number;
  status?: string;
  asset?: any;
  icon?: any;
  tile?: TcTileColor;
  featureCode?: string;
  isBuiltin: boolean;
  isNew?: boolean;
}

const getFormIcon = (item: FormularioItem): string => {
  const nome = (item.titulo || '').toLowerCase();
  if (nome.includes('agua') || nome.includes('água') || nome.includes('enchente') || nome.includes('inundacao') || nome.includes('inundação')) return 'droplet';
  if (nome.includes('geo') || nome.includes('desliz') || nome.includes('talude')) return 'map-pin';
  if (nome.includes('estrutur') || nome.includes('constru')) return 'home';
  return 'file-text';
};

/**
 * Cobrança desativada (decisão de 12/12/2026): a assinatura não bloqueia o uso de
 * formulários. Volte para true quando a cobrança for religada.
 */
const BLOQUEIO_POR_ASSINATURA: boolean = false;

/** Linha de escolha única dentro do InsetGroup (InsetRow não expõe o papel "radio"). */
function FormOption({ title, description, note, leading, selected, onPress }: {
  title: string;
  description?: string;
  note?: string;
  leading: React.ReactNode;
  selected: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [
        styles.formRow,
        selected && { backgroundColor: theme.primarySubtle },
        pressed && { backgroundColor: theme.sunken },
      ]}
    >
      {leading}
      <View style={styles.formCopy}>
        <Text style={[styles.formTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.formDescription, { color: theme.textSecondary }]}>{description}</Text>
        {note ? <Text style={[styles.teamLabel, { color: theme.primaryText }]}>{note}</Text> : null}
      </View>
      {selected ? <Feather name="check-circle" size={24} color={theme.primary} /> : null}
    </Pressable>
  );
}

export default function SelecaoFormularioScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const { isTrainingActive, session: trainingSession } = useTraining();
  const { isOnlineReal } = useConnectivity();
  const { hasFeature } = useSubscription();
  const params = useLocalSearchParams<any>();
  const [dynamicForms, setDynamicForms] = useState<FormularioItem[]>([]);
  const [disabledSystemCodes, setDisabledSystemCodes] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fromCache, setFromCache] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Online, a versão publicada no servidor substitui o mesmo formulário nativo.
  // Offline, o JSON embarcado continua disponível como contingência.
  const builtinForms = FORMULARIOS_BUILTIN.filter((form) => (
    (!isTrainingActive || trainingSession?.allowedForms.includes(form.id))
    && !dynamicForms.some((remote) => remote.systemCode === form.id)
    && !disabledSystemCodes.includes(form.id)
    && (!params.referenciaLocal || form.id === FORMULARIO_SEM_ENDERECO)
  ));
  const equipeForms = params.referenciaLocal
    ? dynamicForms.filter(form => form.systemCode === FORMULARIO_SEM_ENDERECO)
    : dynamicForms;
  const hasAvailableForms = builtinForms.length + equipeForms.length > 0;

  const voltar = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(isTrainingActive ? '/(panel)/treinamento' : '/(panel)/inspecoes/dados-iniciais');
  };

  useEffect(() => {
    fetchDynamicForms();
  }, []);

  /** Busca formulários personalizados — online: Supabase + atualiza cache; offline: SQLite cache */
  const fetchDynamicForms = async () => {
    setFormError(null);
    if (isTrainingActive) {
      setDynamicForms([]);
      setFromCache(false);
      setLoading(false);
      return;
    }
    try {
      if (isOnlineReal) {
        const [{ data, error }, { data: catalog, error: catalogError }] = await Promise.all([
          supabase
          .from('formularios')
          .select('id, codigoSistema, titulo, descricao, versao, status, perguntas, classificacao, fases, tipoCalculo, municipio, atualizadoEm')
          .eq('ativo', true)
          .eq('status', 'publicado')
          .order('atualizadoEm', { ascending: false }),
          supabase.rpc('list_mobile_form_catalog'),
        ]);
        if (error) throw error;
        if (catalogError) throw catalogError;

        const catalogItems = Array.isArray(catalog) ? catalog as Array<{ codigo_sistema?: string; ativo?: boolean; atualizado_em?: string }> : [];
        const disabled = catalogItems
          .filter((item) => item.codigo_sistema && item.ativo === false)
          .map((item) => item.codigo_sistema as string);
        replaceSystemFormCatalog(catalogItems
          .filter((item) => item.codigo_sistema)
          .map((item) => ({ codigoSistema: item.codigo_sistema as string, ativo: item.ativo !== false, atualizadoEm: item.atualizado_em || new Date().toISOString() })));
        setDisabledSystemCodes(disabled);

        if (data && data.length > 0) {
          // Persiste no cache SQLite para uso offline futuro — inclui payload completo
          // para que o wizard possa carregar classificacao, fases e tipoCalculo offline.
          upsertFormulariosCache(data.map(f => ({
            id: f.id,
            titulo: f.titulo,
            descricao: f.descricao ?? null,
            versao: f.versao,
            status: f.status,
            perguntas_json: JSON.stringify(f.perguntas || []),
            municipio: f.municipio ?? null,
            atualizado_em: f.atualizadoEm || new Date().toISOString(),
            classificacao_json: serializarClassificacaoCache(f.classificacao, (f as any).codigoSistema),
            fases_json: f.fases ? JSON.stringify(f.fases) : null,
            tipo_calculo: (f as any).tipoCalculo ?? null,
          })));
        }

        const customs: FormularioItem[] = (data || []).map(f => ({
          id: f.id,
          systemCode: (f as any).codigoSistema ?? null,
          titulo: f.titulo,
          descricao: f.descricao || 'Modelo publicado pela sua equipe.',
          versao: f.versao,
          status: f.status,
          isBuiltin: false,
        }));
        setDynamicForms(customs);
        setFromCache(false);
      } else {
        // Offline — usa cache SQLite
        const cached = getFormulariosCache(profile?.municipio || undefined);
        const customs: FormularioItem[] = cached
          .filter(f => f.status === 'publicado')
          .map(f => ({
            id: f.id,
            systemCode: lerCodigoSistemaCache(f.classificacao_json),
            titulo: f.titulo,
            descricao: 'Modelo criado pela sua equipe.',
            versao: f.versao,
            status: f.status,
            isBuiltin: false,
          }));
        setDynamicForms(customs);
        setDisabledSystemCodes(getInactiveSystemFormCodes());
        setFromCache(customs.length > 0);
      }
    } catch (e) {
      setFormError('Erro ao carregar formulários.');
      // Fallback to cache on any error
      try {
        const cached = getFormulariosCache(profile?.municipio || undefined);
        const customs: FormularioItem[] = cached
          .filter(f => f.status === 'publicado')
          .map(f => ({
            id: f.id,
            systemCode: lerCodigoSistemaCache(f.classificacao_json),
            titulo: f.titulo,
            descricao: 'Modelo criado pela sua equipe.',
            versao: f.versao,
            status: f.status,
            isBuiltin: false,
          }));
        setDynamicForms(customs);
        setDisabledSystemCodes(getInactiveSystemFormCodes());
        setFromCache(customs.length > 0);
      } catch {
        // silently ignore — built-in forms still available
      }
    } finally {
      setLoading(false);
    }
  };

  const avancar = () => {
    if (!selected) {
      Alert.alert('Selecione um tipo', 'Escolha um formulário para continuar.');
      return;
    }

    // Find in both lists
    const builtin = FORMULARIOS_BUILTIN.find(f => f.id === selected);
    const isBuiltin = !!builtin;
    const form = builtin || dynamicForms.find(f => f.id === selected)!;
    const normalizedTitle = form.titulo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const featureCode = form.featureCode || (normalizedTitle.includes('arv') || normalizedTitle.includes('arvore')
      ? 'inspection_arv'
      : 'inspection_standard');
    if (BLOQUEIO_POR_ASSINATURA && !isTrainingActive && !(params.teste === '1' && ['owner', 'support', 'developer'].includes(profile?.role ?? '')) && !hasFeature(featureCode)) {
      Alert.alert('Recurso não incluído', 'Este modelo não está disponível no plano atual.', [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Ver assinatura', onPress: () => router.push('/(panel)/assinatura') },
      ]);
      return;
    }

    router.push({
      pathname: '/(panel)/inspecoes/wizard',
      params: {
        ...params,
        formularioId: form.id,
        formularioSystemCode: isBuiltin ? '' : String((form as any).systemCode || ''),
        formularioVersao: isBuiltin ? String((form as any).asset?.versao || 1) : String((form as any).versao || 1),
        formularioTitulo: form.titulo,
        isBuiltin: isBuiltin ? 'true' : 'false',
      }
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Tipo de vistoria"
        subtitle={descreverEndereco(params.rua, params.numero, null, params.referenciaLocal) || 'Nova vistoria'}
        backLabel="Local"
        onBack={voltar}
        onClose={() => router.replace('/(panel)/inspecoes')}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <FlowProgress currentStep={2} totalSteps={3} label="Modelo técnico" />

        {!!params.referenciaLocal && (
          <Text style={[styles.hint, { color: theme.textSecondary }]}>
            Local sem endereço: só a Vistoria Geral está disponível. Para outro modelo, volte e informe o endereço.
          </Text>
        )}

        {!isTrainingActive && (
          <View style={[styles.offlineNote, { backgroundColor: theme.sunken }]}>
            <Feather name="wifi-off" size={20} color={theme.textSecondary} />
            <Text style={[styles.offlineText, { color: theme.textSecondary }]}>
              <Text style={{ color: theme.text, fontWeight: '600' }}>Disponível offline. </Text>
              Os modelos técnicos do TCS continuam acessíveis sem conexão.
            </Text>
          </View>
        )}

        {builtinForms.length > 0 && (
          <InsetGroup
            header={isTrainingActive ? 'Escolha a atividade' : `Modelos técnicos TCS · ${builtinForms.length}`}
            separatorInset={60}
            style={styles.group}
          >
            {builtinForms.map(f => (
              <FormOption
                key={f.id}
                title={f.titulo}
                description={f.descricao}
                selected={selected === f.id}
                onPress={() => setSelected(f.id)}
                leading={(
                  <View style={[styles.formIcon, { backgroundColor: tcTile[f.tile ?? 'blue'] }]}>
                    <MaterialCommunityIcons name={f.icon as any} size={19} color="#FFFFFF" />
                  </View>
                )}
              />
            ))}
          </InsetGroup>
        )}

        {/* Async states for custom forms */}
        {loading && !isTrainingActive && <LoadingState />}
        {formError !== null && !loading && (
          <ErrorState message={formError} onRetry={fetchDynamicForms} />
        )}
        {!loading && !formError && !hasAvailableForms && (
          <EmptyState
            icon="file-text"
            title={isTrainingActive ? 'Nenhum formulário liberado' : 'Nenhum formulário disponível'}
            description={isTrainingActive ? 'Esta turma ainda não possui modelos de aula ativos.' : 'Aguarde a liberação de formulários pelo administrador.'}
          />
        )}

        {/* Supabase custom forms */}
        {!loading && !formError && equipeForms.length > 0 && (
          <>
            <InsetGroup header="Modelos da sua equipe" separatorInset={60} style={styles.group}>
              {equipeForms.map(f => (
                <FormOption
                  key={f.id}
                  title={f.titulo}
                  description={f.descricao || 'Modelo técnico personalizado'}
                  selected={selected === f.id}
                  onPress={() => setSelected(f.id)}
                  leading={<IconTile icon={getFormIcon(f) as React.ComponentProps<typeof IconTile>['icon']} size={32} />}
                />
              ))}
            </InsetGroup>
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}>
        {!selected ? (
          <Text style={[styles.hint, { color: theme.textSecondary }]}>Escolha um modelo para continuar</Text>
        ) : null}
        <Button
          label="Iniciar avaliação"
          size="lg"
          onPress={avancar}
          disabled={!selected}
          fullWidth
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: Spacing[4], paddingTop: Spacing[2], paddingBottom: Spacing[8], gap: Spacing[4] },
  group: { marginHorizontal: 0 },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing[3], paddingHorizontal: Spacing[4], paddingVertical: Spacing[2] + 2, minHeight: 52 },
  formIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formCopy: { flex: 1, minWidth: 0 },
  formTitle: { ...TextStyles.body, fontWeight: '600' },
  formDescription: { ...TextStyles.footnote, marginTop: 1 },
  offlineNote: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing[3], borderRadius: SpacingAlias.radiusMd, padding: Spacing[3] },
  offlineText: { ...TextStyles.subhead, flex: 1 },
  teamLabel: { ...TextStyles.footnote, marginTop: Spacing[1] },
  selectedMark: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  unselectedMark: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5 },
  footer: { padding: Spacing[4], borderTopWidth: 1, gap: Spacing[2] },
  hint: { ...TextStyles.footnote, textAlign: 'center' },
});
