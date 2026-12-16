import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TextInput, Pressable,
  ScrollView, KeyboardAvoidingView, Platform, Alert, AccessibilityInfo, Linking,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { medirPosicao, pedirPermissaoGps, ultimaPosicaoAceitavel, PRECISAO_ATENCAO_M } from '../../../services/gpsService';
import type { LeituraGps, Medicao } from '../../../services/gpsService';
import type { OrigemCoordenada } from '../../../utils/coordenadaOrigem';
import { AjusteNoMapa } from '../../../components/AjusteNoMapa';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { useTraining } from '../../../context/TrainingContext';
import { TextStyles } from '../../../constants/Typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sanitizarTexto, validarNome, validarMunicipio } from '../../../utils/validationUtils';
import { MAX_REFERENCIA_LOCAL } from '../../../utils/localVistoria';
import { safeBack } from '../../../utils/navigationUtils';
import { normalizeCoordinatePair } from '../../../utils/coordinateUtils';
import {
  AppHeader,
  Badge,
  Button,
  ConfirmSheet,
  FlowProgress,
  FormField,
  IconTile,
  InsetGroup,
  InsetRow,
  SectionHeader,
  StateBanner,
} from '../../../components/ui';
import { Spacing } from '../../../constants/Spacing';

/** Estado interno do formulário de endereço */
interface AddressForm {
  cep: string;
  rua: string;
  numero: string;
  bairro: string;
  municipio: string;
  responsavelNome: string;
  lat: number | null;
  lng: number | null;
  gpsAcuracia: number | null;
  origem: OrigemCoordenada | null;
  medidaEm: number | null;
}

export default function DadosIniciaisScreen() {
  const { theme } = useTheme();
  const [tentouAvancar, setTentouAvancar] = useState(false);
  const [semEndereco, setSemEndereco] = useState(false);
  const [referencia, setReferencia] = useState('');
  const [sairAberto, setSairAberto] = useState(false);
  const faltando = (valor: string) => (tentouAvancar && !valor.trim() ? 'Obrigatório' : undefined);
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const { trainingProfile } = useTraining();
  const activeProfile = trainingProfile || profile;
  const backFallback = trainingProfile ? '/(panel)/treinamento' : '/(panel)/inspecoes';
  const isMasterAdmin = ['master_admin', 'owner'].includes(activeProfile?.role || '');
  const params = useLocalSearchParams<{
    agendamentoId?: string;
    ruaPreenchida?: string;
    latPreenchida?: string;
    lngPreenchida?: string;
    municipioPreenchido?: string;
  }>();

  const latPre = params.latPreenchida ? parseFloat(params.latPreenchida) : null;
  const lngPre = params.lngPreenchida ? parseFloat(params.lngPreenchida) : null;
  const coordsPreenchidas = normalizeCoordinatePair(latPre, lngPre);

  const [form, setForm] = useState<AddressForm>({
    cep: '', rua: params.ruaPreenchida ?? '', numero: '', bairro: '',
    municipio: params.municipioPreenchido || activeProfile?.municipio || '',
    responsavelNome: '',
    lat: coordsPreenchidas?.latitude ?? null,
    lng: coordsPreenchidas?.longitude ?? null,
    gpsAcuracia: null,
    origem: null,
    medidaEm: null,
  });
  const [municipioOrigem, setMunicipioOrigem] = useState<'perfil' | 'gps' | 'cep' | 'manual'>('perfil');
  const [detectandoGps, setDetectandoGps] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [erroCep, setErroCep] = useState<string | null>(null);
  const cepRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const { isOnlineReal } = useConnectivity();
  const [aproximada, setAproximada] = useState(false);
  const [ajustando, setAjustando] = useState(false);
  const medicaoRef = useRef<Medicao | null>(null);
  const vezRef = useRef(0);
  // Digitado, vindo do CEP ou do agendamento: o endereço automático não troca.
  const municipioFixoRef = useRef(!!params.municipioPreenchido);

  useEffect(() => {
    if (!coordsPreenchidas) detectarGps();
    // Sair da tela encerra a escuta do GPS.
    return () => { vezRef.current += 1; medicaoRef.current?.cancelar(); };
  }, []);

  // Sincroniza municipio do profile quando carrega (caso profile chegue depois do mount)
  useEffect(() => {
    if (activeProfile?.municipio) {
      setForm(f => f.municipio ? f : { ...f, municipio: activeProfile.municipio });
    }
  }, [activeProfile?.municipio]);

  /** Reverse geocode via Nominatim (OpenStreetMap).
   * Tenta vários campos de bairro em ordem de prioridade para endereços BR.
   * zoom=16 retorna dados no nível de bairro (mais estável que zoom=18 no OSM BR).
   */
  const reverseGeocode = async (lat: number, lng: number) => {
    const vez = vezRef.current;
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1&zoom=16`,
        { headers: { 'Accept-Language': 'pt-BR', 'User-Agent': 'TCS-Vistoria/1.0 (+https://github.com/pedronxp/TCS)' } }
      );
      const json = await resp.json();
      const addr = json.address || {};

      // Rua: rejeitar valores genéricos que o Nominatim retorna no Brasil
      // (ex: "Logradouro", "Rua", "Avenida" sem nome real)
      const TERMOS_INVALIDOS_RUA = ['logradouro', 'rua', 'avenida', 'via', 'estrada', 'travessa', 'alameda', 'viela'];
      const ruaCandidata = addr.road || addr.pedestrian || addr.footway || addr.path || '';
      const rua = TERMOS_INVALIDOS_RUA.includes(ruaCandidata.toLowerCase().trim()) ? '' : ruaCandidata;

      // Bairro: no OSM Brasil, neighbourhood mapeia o bairro individual real.
      // suburb frequentemente retorna agrupamentos maiores (ex: "Zona Norte").
      // city_district e district são áreas administrativas, não bairros.
      const bairro =
        addr['neighbourhood'] ||
        addr['suburb'] ||
        addr['quarter'] ||
        addr['hamlet'] ||
        addr['village'] ||
        addr['city_district'] ||
        addr['district'] ||
        '';
      // Cidade/Município
      const cidade = addr.city || addr.town || addr.municipality || addr.county || '';

      // Resposta atrasada de um ponto que já não vale.
      if (vez !== vezRef.current) return;
      const trocaMunicipio = !!cidade && !municipioFixoRef.current;
      setForm(f => ({
        ...f,
        rua: f.rua || rua,
        bairro: f.bairro || bairro,
        // Preenche município detectado pelo GPS para todos os roles
        municipio: trocaMunicipio && !municipioFixoRef.current ? cidade : f.municipio,
      }));
      if (trocaMunicipio) setMunicipioOrigem('gps');
    } catch (_) {
      setGpsMessage('Não foi possível preencher o endereço automaticamente. Você pode informar os dados manualmente.');
    }
  };

  /** Mede a posição mostrando a precisão melhorar, e autocompleta o endereço. */
  const detectarGps = async () => {
    medicaoRef.current?.cancelar();
    medicaoRef.current = null;
    const vez = ++vezRef.current;
    const atual = () => vez === vezRef.current;
    setDetectandoGps(true);
    setGpsMessage(null);
    try {
      const permissao = await pedirPermissaoGps();
      if (!atual()) return;
      setAproximada(permissao.aproximada);
      if (!permissao.concedida) {
        setGpsMessage('Permissão de localização negada. Preencha o endereço manualmente para continuar.');
        return;
      }
      const aplicar = (leitura: LeituraGps, origem: OrigemCoordenada) => {
        setForm(f => ({ ...f, lat: leitura.latitude, lng: leitura.longitude, gpsAcuracia: leitura.accuracy, origem, medidaEm: leitura.timestamp }));
      };
      const medicao = medirPosicao({ aoMelhorar: leitura => { if (atual()) aplicar(leitura, 'gps'); } });
      medicaoRef.current = medicao;
      let leitura = await medicao.resultado;
      if (!atual()) return;
      medicaoRef.current = null;
      if (!leitura) {
        leitura = await ultimaPosicaoAceitavel();
        if (!atual()) return;
        if (!leitura) {
          setGpsMessage('Não foi possível obter o GPS agora. Tente de novo em céu aberto ou preencha o endereço manualmente.');
          return;
        }
        aplicar(leitura, 'ultima_posicao');
      }
      setDetectandoGps(false);
      await reverseGeocode(leitura.latitude, leitura.longitude);
    } finally {
      if (atual()) setDetectandoGps(false);
    }
  };

  /** Encerra a escuta e invalida o que ainda estiver a caminho. */
  const pararMedicao = () => {
    vezRef.current += 1;
    medicaoRef.current?.cancelar();
    medicaoRef.current = null;
    setDetectandoGps(false);
  };

  const confirmarAjuste = async ({ latitude, longitude }: { latitude: number; longitude: number }) => {
    setAjustando(false);
    const valido = normalizeCoordinatePair(latitude, longitude);
    if (!valido) return;
    setForm(f => ({ ...f, lat: valido.latitude, lng: valido.longitude, gpsAcuracia: null, origem: 'ajustado', medidaEm: null }));
    setGpsMessage(null);
    await reverseGeocode(valido.latitude, valido.longitude);
  };

  const precisao = form.gpsAcuracia;
  const impreciso = precisao !== null && precisao > PRECISAO_ATENCAO_M;
  const rodapeGps = !isOnlineReal && form.lat !== null
    ? 'Sem internet não dá para ajustar no mapa. O ponto do GPS continua sendo registrado.'
    : form.origem === 'ajustado'
      ? 'Ponto marcado à mão no mapa. Toque em Medir de novo para voltar ao GPS.'
      : form.origem === 'ultima_posicao'
        ? `O GPS não respondeu: esta é a última posição conhecida, de ${Math.max(1, Math.round((Date.now() - (form.medidaEm ?? Date.now())) / 60000))} min atrás.`
        : 'Use o GPS para registrar a posição e preencher o endereço. Quanto maior a precisão, melhor o registro técnico.';

  /** Busca endereço pelo CEP via ViaCEP */
  const buscarCep = async (cepOverride?: string) => {
    const cepLimpo = (cepOverride ?? form.cep).replace(/\D/g, '');
    if (cepLimpo.length !== 8) {
      setErroCep('CEP deve ter 8 dígitos.');
      return;
    }
    setErroCep(null);
    setBuscandoCep(true);
    try {
      const resp = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
      const json = await resp.json();
      if (json.erro) {
        setErroCep('CEP não encontrado');
      } else {
        const cidadeCep = json.localidade || '';
        setForm(f => ({
          ...f,
          rua: json.logradouro || f.rua,
          bairro: json.bairro || f.bairro,
          municipio: cidadeCep || f.municipio,
        }));
        if (cidadeCep) { municipioFixoRef.current = true; setMunicipioOrigem('cep'); }
      }
    } catch {
      setErroCep('Erro ao consultar CEP. Verifique sua conexão.');
    } finally {
      setBuscandoCep(false);
    }
  };

  const handleCepChange = (t: string) => {
    const limpo = t.replace(/\D/g, '').substring(0, 8);
    const formatado = limpo.length > 5 ? `${limpo.slice(0, 5)}-${limpo.slice(5)}` : limpo;
    setForm(f => ({ ...f, cep: formatado }));
    setErroCep(null);
    if (limpo.length === 8) buscarCep(formatado);
  };

  const avancar = () => {
    if (semEndereco) {
      if (!normalizeCoordinatePair(form.lat, form.lng)) {
        Alert.alert('Localização necessária', 'Sem endereço, a coordenada do GPS é obrigatória. Toque em Obter localização.');
        return;
      }
      if (!referencia.trim()) {
        setTentouAvancar(true);
        AccessibilityInfo.announceForAccessibility('Informe uma referência do local para continuar.');
        return;
      }
    } else if (!form.rua.trim() || !form.numero.trim() || !form.bairro.trim()) {
      // Erro no próprio campo (e a mesma mensagem de antes para o leitor de tela).
      setTentouAvancar(true);
      AccessibilityInfo.announceForAccessibility('Preencha Logradouro, Número e Bairro para continuar.');
      return;
    }
    const municipioCheck = validarMunicipio(form.municipio);
    if (!municipioCheck.valido) {
      Alert.alert('Município inválido', municipioCheck.erro || 'Município não identificado. Contate um administrador.');
      return;
    }
    const nomeCheck = validarNome(form.responsavelNome, 'Nome do solicitante ou responsável');
    if (!nomeCheck.valido) {
      Alert.alert('Nome inválido', nomeCheck.erro || 'Verifique o nome informado.');
      return;
    }
    // Sanitizar campos de texto livre antes de avançar
    const ruaLimpa = sanitizarTexto(form.rua).substring(0, 200);
    const bairroLimpo = sanitizarTexto(form.bairro).substring(0, 100);
    const responsavelLimpo = sanitizarTexto(form.responsavelNome).substring(0, 100);
    pararMedicao();
    // Passa os dados para a próxima etapa via params
    router.push({
      pathname: '/(panel)/inspecoes/selecao-formulario',
      params: {
        cep: semEndereco ? '' : form.cep,
        rua: semEndereco ? '' : ruaLimpa,
        numero: semEndereco ? '' : form.numero.trim().substring(0, 20),
        bairro: semEndereco ? '' : bairroLimpo,
        ...(semEndereco ? { referenciaLocal: sanitizarTexto(referencia).substring(0, MAX_REFERENCIA_LOCAL) } : {}),
        municipio: sanitizarTexto(form.municipio).substring(0, 80),
        responsavelNome: responsavelLimpo,
        lat: form.lat?.toString() ?? '',
        lng: form.lng?.toString() ?? '',
        ...(form.origem ? { coordOrigem: form.origem, coordPrecisao: form.gpsAcuracia?.toString() ?? '' } : {}),
        ...(params.agendamentoId ? { agendamentoId: params.agendamentoId } : {}),
      }
    });
  };

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <AppHeader
        title="Local e identificação"
        subtitle="Nova vistoria"
        onBack={() => safeBack(backFallback)}
        onClose={() => setSairAberto(true)}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <FlowProgress currentStep={1} totalSteps={3} label="Dados da ocorrência" />

        <View style={styles.locationBlock}>
          <InsetGroup header="Localização" style={styles.group} footer={rodapeGps}>
            {form.lat !== null && <InsetRow title="Latitude" value={`${form.lat.toFixed(6)}°`} />}
            {form.lat !== null && <InsetRow title="Longitude" value={`${form.lng?.toFixed(6)}°`} />}
            {form.origem === 'ajustado' && <InsetRow title="Origem" value="Ajustado no mapa" />}
            {form.origem === 'ultima_posicao' && <InsetRow title="Origem" value="Última posição conhecida" />}
            {precisao !== null && (
              <InsetRow
                title={detectandoGps ? 'Precisão (melhorando…)' : aproximada ? 'Precisão (aproximada)' : 'Precisão'}
                trailing={<Badge label={`±${Math.round(precisao)} m`} variant={impreciso || aproximada ? 'warning' : 'success'} size="sm" />}
              />
            )}
            {detectandoGps && precisao !== null && (
              <InsetRow
                title="Usar este ponto agora"
                tone="action"
                leading={<Feather name="check" size={20} color={theme.primaryText} />}
                onPress={() => medicaoRef.current?.usarAgora()}
                chevron={false}
              />
            )}
            <InsetRow
              title={detectandoGps ? (precisao === null ? 'Obtendo localização…' : 'Recomeçar a medição') : form.lat !== null ? 'Medir de novo' : 'Obter localização'}
              tone="action"
              leading={<Feather name="navigation" size={20} color={theme.primaryText} />}
              onPress={detectarGps}
              chevron={false}
            />
            {form.lat !== null && (
              <InsetRow
                title={isOnlineReal ? 'Ajustar no mapa' : 'Ajustar no mapa (sem internet)'}
                tone="action"
                leading={<Feather name="map" size={20} color={theme.primaryText} />}
                onPress={() => { pararMedicao(); setAjustando(true); }}
                disabled={!isOnlineReal}
                chevron={false}
              />
            )}
          </InsetGroup>

          {aproximada && (
            <StateBanner
              variant="warning"
              title="Localização aproximada"
              description={Platform.OS === 'ios'
                ? 'O aparelho informa só a região, não o ponto. Em Ajustes, abra este app, toque em Localização e ligue "Localização Precisa"; depois meça de novo.'
                : 'O aparelho informa só a região, não o ponto. Nas configurações do app, em Permissões > Localização, ligue "Usar localização precisa"; depois meça de novo.'}
            />
          )}
          {aproximada && (
            <Button label="Abrir configurações" variant="tinted" size="lg" onPress={() => { Linking.openSettings().catch(() => undefined); }} fullWidth />
          )}
          {!aproximada && !detectandoGps && impreciso && (
            <StateBanner
              variant="warning"
              title={`Precisão baixa (±${Math.round(precisao as number)} m)`}
              description="Vá para céu aberto e meça de novo, ou ajuste o ponto no mapa."
            />
          )}
          {gpsMessage && (
            <StateBanner variant="warning" title="Localização não confirmada" description={gpsMessage} />
          )}
          {ajustando && form.lat !== null && form.lng !== null && (
            <AjusteNoMapa
              ponto={{ latitude: form.lat, longitude: form.lng }}
              precisao={form.gpsAcuracia}
              onConfirmar={confirmarAjuste}
              onCancelar={() => setAjustando(false)}
            />
          )}
        </View>

        <InsetGroup
          header="Endereço"
          style={styles.group}
          footer={semEndereco
            ? 'Vale só para a Vistoria Geral. A coordenada do GPS é obrigatória.'
            : municipioOrigem === 'gps'
            ? 'Município detectado pelo GPS. Você pode corrigir.'
            : municipioOrigem === 'cep'
              ? 'Município preenchido pelo CEP. Você pode corrigir.'
              : municipioOrigem === 'perfil'
                ? 'Município preenchido com o do seu perfil. Você pode corrigir.'
                : 'Confira o endereço antes de avançar. O CEP é opcional, mas ajuda no preenchimento.'}
        >
          <InsetRow
            title="Local sem endereço (zona rural, estrada)"
            tone="action"
            leading={<Feather name={semEndereco ? 'check-square' : 'square'} size={20} color={theme.primaryText} />}
            onPress={() => { setSemEndereco(valor => !valor); setTentouAvancar(false); }}
            chevron={false}
            value={semEndereco ? 'Marcado' : undefined}
          />
          {semEndereco ? (
            <FormField
              variant="settings"
              valueAlign="start"
              quietPlaceholder
              label="Referência"
              accessibilityLabel="Referência do local"
              required
              maxLength={MAX_REFERENCIA_LOCAL}
              placeholder="Ex.: estrada rural, após a ponte"
              value={referencia}
              onChangeText={setReferencia}
              error={faltando(referencia)}
            />
          ) : (<>
            <FormField
              ref={cepRef}
              variant="settings"
              label="CEP"
              placeholder="00000-000"
              keyboardType="numeric"
              returnKeyType="search"
              maxLength={9}
              value={form.cep}
              onChangeText={handleCepChange}
              onSubmitEditing={() => buscarCep()}
              error={erroCep ?? undefined}
              valueAlign="start"
              quietPlaceholder
              trailing={(
                <Pressable
                  onPress={() => buscarCep()}
                  disabled={buscandoCep}
                  accessibilityRole="button"
                  accessibilityLabel="Buscar endereço pelo CEP"
                  hitSlop={8}
                >
                  <Text style={[TextStyles.body, { color: theme.primaryText, opacity: buscandoCep ? 0.5 : 1 }]}>{buscandoCep ? 'Buscando…' : 'Buscar'}</Text>
                </Pressable>
              )}
            />
            <FormField
              variant="settings"
              valueAlign="start"
              quietPlaceholder
              label="Logradouro"
              required
              placeholder="Rua, avenida ou travessa"
              value={form.rua}
              onChangeText={t => setForm(f => ({ ...f, rua: t }))}
              autoCapitalize="words"
              error={faltando(form.rua)}
            />
            <FormField
              variant="settings"
              valueAlign="start"
              quietPlaceholder
              label="Número"
              required
              placeholder="Nº ou s/n"
              value={form.numero}
              onChangeText={t => setForm(f => ({ ...f, numero: t }))}
              error={faltando(form.numero)}
            />
            <FormField
              variant="settings"
              valueAlign="start"
              quietPlaceholder
              label="Bairro"
              required
              placeholder="Bairro"
              value={form.bairro}
              onChangeText={t => setForm(f => ({ ...f, bairro: t }))}
              autoCapitalize="words"
              error={faltando(form.bairro)}
            />
          </>)}
          <FormField
            variant="settings"
            valueAlign="start"
            quietPlaceholder
            label="Município"
            required
            placeholder="Município da ocorrência"
            value={form.municipio}
            onChangeText={t => { municipioFixoRef.current = !!t.trim(); setForm(f => ({ ...f, municipio: t })); setMunicipioOrigem('manual'); }}
            autoCapitalize="words"
          />
        </InsetGroup>
        {municipioOrigem !== 'manual' && form.municipio && profile?.municipio && form.municipio !== profile.municipio && (
          <StateBanner
            variant="warning"
            title="Município diferente do perfil"
            description={`Seu perfil está vinculado a ${profile.municipio}. Esta vistoria será registrada em ${form.municipio}.`}
          />
        )}

        <InsetGroup header="Solicitante ou responsável" style={styles.group} footer="Será exibido no documento gerado. Não informe CPF ou outros documentos pessoais.">
          <FormField
            variant="settings"
            valueAlign="start"
            quietPlaceholder
            label="Nome"
            required
            placeholder="Nome completo"
            accessibilityLabel="Nome do solicitante ou responsável"
            value={form.responsavelNome}
            onChangeText={t => setForm(f => ({ ...f, responsavelNome: t }))}
            autoCapitalize="words"
            error={faltando(form.responsavelNome)}
          />
        </InsetGroup>

      </ScrollView>

      <View style={[styles.footer, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}>
        <Button
          label="Escolher formulário"
          size="lg"
          onPress={avancar}
          disabled={buscandoCep}
          fullWidth
        />
      </View>

      <ConfirmSheet
        visible={sairAberto}
        title="Sair da vistoria?"
        description="Os dados desta etapa serão descartados."
        onDismiss={() => setSairAberto(false)}
        actions={[
          { label: 'Descartar e sair', variant: 'danger', onPress: () => { setSairAberto(false); safeBack(backFallback); } },
          { label: 'Continuar preenchendo', variant: 'ghost', onPress: () => setSairAberto(false) },
        ]}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: Spacing[4], paddingTop: Spacing[2], paddingBottom: Spacing[8], gap: Spacing[4] },
  locationBlock: { gap: Spacing[3] },
  group: { marginHorizontal: 0 },
  footer: { borderTopWidth: 1, padding: Spacing[4] },
});
