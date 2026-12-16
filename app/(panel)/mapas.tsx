import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator,
  ScrollView, Platform, TextInput,
} from 'react-native';
import MapView, { Marker, Heatmap, PROVIDER_GOOGLE, PROVIDER_DEFAULT, MapType } from 'react-native-maps';
import { medirPosicao, pedirPermissaoGps } from '../../services/gpsService';
import type { Medicao } from '../../services/gpsService';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { useConnectivity } from '../../context/ConnectivityContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../utils/supabase';
import { getVistoriasByAgente, getVistoriasByMunicipio, getAllVistorias, getAllAgendamentos, getAgendamentosByMunicipio, getAgendamentosByAgente } from '../../utils/database';
import { logger } from '../../utils/logger';
import { tracarRota } from '../../utils/routingUtils';
import { hasValidCoordinates, normalizeCoordinatePair } from '../../utils/coordinateUtils';
import type { ValidCoordinates } from '../../utils/coordinateUtils';
import { TAB_BAR_HEIGHT } from '../../components/ui/TabBar';
import { tcDark } from '../../constants/tokens';
import { safeBack } from '../../utils/navigationUtils';
import { normalizarNivelRisco as normalizeNivel, resolverApresentacaoRisco, formatarPontuacaoRisco } from '../../utils/riscoUtils';
import { matchesInspectionForm } from '../../utils/inspectionFormFilter';
import { vistoriaClassificadaPeloVistoriador } from '../../utils/formulariosAssets';
import { Button, EmptyState, IconTile, LoadingState, OptionSheet, RiskBadge } from '../../components/ui';
import { FieldThemeProvider } from '../../context/FieldThemeProvider';
import { TabularNums, TextStyles } from '../../constants/Typography';
import { TCSTheme } from '../../constants/Colors';
import { descreverEndereco, referenciaDoLocal } from '../../utils/localVistoria';

interface VistoriaMarker {
  id: string;
  lat: number;
  lng: number;
  nivelRisco: string;
  endereco: string;
  agenteNome: string;
  dataVistoria: string | null;
  pontuacaoTotal: number | null;
  formularioId?: string | null;
  calculoRisco?: unknown;
}

interface AgendamentoMarker {
  id: string;
  lat: number;
  lng: number;
  titulo: string;
  endereco: string;
  dataAgendada: string;
  agenteNome: string;
  status: string;
}

type FilterKey    = 'todos' | 'muito_alto' | 'alto' | 'medio' | 'baixo';
type FilterPeriodo = '7d' | '30d' | 'todos';
type MapStyle     = 'padrao' | 'satelite' | 'relevo' | 'escuro';

const PERIODOS: { key: FilterPeriodo; label: string }[] = [
  { key: '7d',   label: '7 dias' },
  { key: '30d',  label: '30 dias' },
  { key: 'todos', label: 'Todos' },
];

const MAP_STYLES: { key: MapStyle; label: string; icon: string; desc: string; mapType: MapType }[] = [
  { key: 'padrao',   label: 'Padrão',   icon: 'map',      desc: 'Ruas e estradas', mapType: 'standard'  },
  { key: 'satelite', label: 'Satélite', icon: 'globe',    desc: 'Imagem aérea',   mapType: 'satellite' },
  { key: 'relevo',   label: 'Relevo',   icon: 'triangle', desc: 'Topografia',     mapType: 'terrain'   },
  { key: 'escuro',   label: 'Escuro',   icon: 'moon',     desc: 'Modo noturno',   mapType: 'standard'  },
];

// Mapa escuro no grafite neutro do tema (tokens), não no verde-musgo da direção "Graphite Esmeralda" rejeitada.
const DARK_MAP_STYLE = [
  { elementType: 'geometry',            stylers: [{ color: tcDark.surface }] },
  { elementType: 'labels.text.fill',    stylers: [{ color: tcDark.textSecondary }] },
  { elementType: 'labels.text.stroke',  stylers: [{ color: tcDark.surface }] },
  { featureType: 'road',  elementType: 'geometry',        stylers: [{ color: tcDark.sunken }] },
  { featureType: 'road',  elementType: 'geometry.stroke', stylers: [{ color: tcDark.border }] },
  { featureType: 'water', elementType: 'geometry',        stylers: [{ color: tcDark.primarySubtle }] },
  { featureType: 'poi',   elementType: 'geometry',        stylers: [{ color: tcDark.sunken }] },
  { featureType: 'transit', elementType: 'geometry',      stylers: [{ color: tcDark.sunken }] },
];

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'muito_alto', label: 'Risco alto' },
  { key: 'alto',  label: 'Risco médio' },
  { key: 'medio', label: 'Risco baixo' },
  { key: 'baixo', label: 'Sem risco' },
];

// Selos R1–R4 mostrados em cada chip (só apresentação; o filtro está em filteredMarkers).
const FILTER_CODES: Record<FilterKey, ('R1' | 'R2' | 'R3' | 'R4')[]> = {
  todos: [],
  muito_alto: ['R4'],
  alto: ['R3'],
  medio: ['R2'],
  baixo: ['R1'],
};

const FORMULARIO_LABELS: Record<string, string> = {
  inspecao_bueiro_drenagem_v1: 'Bueiro',
  risco_incendio_vegetacao_v1: 'Vegetação',
  risco_inundacao_v1: 'Alagamento',
  avaliacao_arvore_cbmmg_v1: 'Árvores',
};

function getRiscoColor(nivel: string, theme: TCSTheme): string {
  const n = normalizeNivel(nivel);
  if (n === 'r4') return theme.riscoR4;
  if (n === 'r3') return theme.riscoR3;
  if (n === 'r2') return theme.riscoR2;
  return theme.riscoR1;
}

function getRiscoShortLabel(nivel: string): string {
  const n = normalizeNivel(nivel);
  if (n === 'r4') return 'R4';
  if (n === 'r3') return 'R3';
  if (n === 'r2') return 'R2';
  return 'R1';
}

function getMarkerRiscoLabel(marker: VistoriaMarker): string {
  return resolverApresentacaoRisco({
    formularioId: marker.formularioId,
    pontuacao: marker.pontuacaoTotal,
    nivelRisco: marker.nivelRisco,
    calculoRisco: marker.calculoRisco,
  }).label;
}

function getMarkerRiscoShortLabel(marker: VistoriaMarker): string {
  if (marker.formularioId !== 'avaliacao_arvore_cbmmg_v1') return getRiscoShortLabel(marker.nivelRisco);
  return getMarkerRiscoLabel(marker) === 'RISCO IMINENTE' ? '!' : 'OK';
}

type InspectionMarkerIcon = keyof typeof Feather.glyphMap | 'fire';

// Formulários operacionais recebem um símbolo próprio para que a leitura do
// território não dependa apenas da cor do risco. Os demais mantêm o pin atual.
function getInspectionMarkerIcon(formularioId?: string | null): InspectionMarkerIcon | null {
  switch (formularioId) {
    case 'inspecao_bueiro_drenagem_v1': return 'grid';
    case 'risco_incendio_vegetacao_v1': return 'fire';
    case 'risco_inundacao_v1': return 'droplet';
    case 'avaliacao_arvore_cbmmg_v1': return 'git-branch';
    default: return null;
  }
}

// Tamanhos do marcador — visual neutro para não sumir no mapa do Android.
const PIN_WRAP_WIDTH  = Platform.OS === 'android' ? 52 : 44;
const PIN_WRAP_HEIGHT = Platform.OS === 'android' ? 78 : 68;
const PIN_HEAD        = Platform.OS === 'android' ? 42 : 34;
const PIN_CENTER      = Platform.OS === 'android' ? 17 : 14;
const PIN_TIP         = Platform.OS === 'android' ? 16 : 13;
const PIN_ACCENT      = Platform.OS === 'android' ? 11 : 8;
const ICON_SIZE       = Platform.OS === 'android' ? 18 : 15;
const MARKER_ANCHOR = { x: 0.5, y: 1 };
const MARKER_CENTER_OFFSET = { x: 0, y: 0 };
const USE_NATIVE_ANDROID_MARKERS = Platform.OS === 'android';

// Marcador customizado sem pinColor para manter renderização consistente no mapa nativo.
function MarkerPin({ color, label, icon }: { color: string; label: string; icon?: InspectionMarkerIcon | null }) {
  const { theme, isDark } = useTheme();
  // Amarelo precisa de contorno escuro sobre fundo claro.
  const outline = !isDark && color === theme.riscoR2 ? theme.riscoR2Outline : color;
  return (
    <View style={markerStyles.markerWrap}>
      <View style={[markerStyles.pinShadow, { shadowColor: theme.foreground }]}>
        <View style={[markerStyles.pinHead, { borderColor: outline, backgroundColor: theme.surface }]}>
          {icon
            ? icon === 'fire'
              ? <MaterialCommunityIcons name="fire" size={ICON_SIZE} color={outline} />
              : <Feather name={icon} size={ICON_SIZE} color={outline} />
            : <View style={[markerStyles.pinCenter, { backgroundColor: color, borderColor: theme.surface }]} />}
          <View style={[markerStyles.riskAccent, { backgroundColor: color, borderColor: theme.surface }]} />
        </View>
        <View style={[markerStyles.pinTip, { borderColor: outline, backgroundColor: theme.surface }]} />
      </View>
      <View style={[markerStyles.labelBadge, { backgroundColor: theme.surface, borderColor: theme.border, shadowColor: theme.foreground }]}>
        <Text style={[markerStyles.labelBadgeText, { color: theme.text }]}>{label}</Text>
      </View>
    </View>
  );
}

function AgendamentoPin({ color }: { color: string }) {
  const { theme } = useTheme();
  return (
    <View style={markerStyles.markerWrap}>
      <View style={[markerStyles.pinShadow, { shadowColor: theme.foreground }]}>
        <View style={[markerStyles.pinHead, { borderColor: color, backgroundColor: theme.surface }]}>
          <Feather name="calendar" size={ICON_SIZE} color={theme.text} />
          <View style={[markerStyles.riskAccent, { backgroundColor: color, borderColor: theme.surface }]} />
        </View>
        <View style={[markerStyles.pinTip, { borderColor: color, backgroundColor: theme.surface }]} />
      </View>
      <View style={[markerStyles.labelBadge, { backgroundColor: theme.surface, borderColor: theme.border, shadowColor: theme.foreground }]}>
        <Text style={[markerStyles.labelBadgeText, { color }]}>AG</Text>
      </View>
    </View>
  );
}

const markerStyles = StyleSheet.create({
  markerWrap: {
    width: PIN_WRAP_WIDTH,
    height: PIN_WRAP_HEIGHT,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  pinShadow: {
    alignItems: 'center',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 8,
  },
  pinHead: {
    width: PIN_HEAD,
    height: PIN_HEAD,
    borderRadius: PIN_HEAD / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  pinCenter: {
    width: PIN_CENTER,
    height: PIN_CENTER,
    borderRadius: PIN_CENTER / 2,
    borderWidth: 3,
  },
  riskAccent: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    width: PIN_ACCENT,
    height: PIN_ACCENT,
    borderRadius: PIN_ACCENT / 2,
    borderWidth: 1,
  },
  pinTip: {
    width: PIN_TIP,
    height: PIN_TIP,
    marginTop: -5,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: '45deg' }],
  },
  labelBadge: {
    minWidth: 32,
    height: 20,
    marginTop: -1,
    paddingHorizontal: 7,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 3,
    elevation: 5,
  },
  labelBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0,
  },
});

// Mapa é tela de campo: sempre no tema claro (00-fonte-de-verdade §2). O estilo "Escuro" continua como escolha do usuário.
export default function MapasScreen() {
  return (
    <FieldThemeProvider>
      <MapasContent />
    </FieldThemeProvider>
  );
}

function MapasContent() {
  const { theme, isDark } = useTheme();
  const { isOnlineReal } = useConnectivity();
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  // Altura real da BottomNavBar + barra de navegação do sistema
  const bottomNavH = TAB_BAR_HEIGHT + insets.bottom;
  const mapRef = useRef<MapView>(null);
  const medicaoRef = useRef<Medicao | null>(null);
  const currentRegionRef = useRef<any>(null); // região atual do mapa (atualizada pelo onRegionChangeComplete)
  const isInitialLoadRef = useRef(true);
  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false); // primeira carga concluída — recargas NÃO desmontam o mapa
  const timer1Ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timer2Ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markerRenderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [loading, setLoading]           = useState(true);
  const [loadError, setLoadError]       = useState<string | null>(null);
  const [markers, setMarkers]           = useState<VistoriaMarker[]>([]);
  const [agendamentos, setAgendamentos] = useState<AgendamentoMarker[]>([]);
  const [filter, setFilter]             = useState<FilterKey>('todos');
  const [formularioFilter, setFormularioFilter] = useState('todos');
  const [busca, setBusca] = useState('');
  const [filtroPeriodo, setFiltroPeriodo] = useState<FilterPeriodo>('todos');
  const [mapStyle, setMapStyle]         = useState<MapStyle>('padrao');
  const [showStyleModal, setShowStyleModal] = useState(false);
  const [showHeatmap, setShowHeatmap]   = useState(false);
  const [selectedMarker, setSelectedMarker] = useState<VistoriaMarker | null>(null);
  const [selectedAgendamento, setSelectedAgendamento] = useState<AgendamentoMarker | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [tracksMarkerChanges, setTracksMarkerChanges] = useState(true);
  const [mapVisible, setMapVisible] = useState(true);

  const clearMapTimers = useCallback(() => {
    if (timer1Ref.current) clearTimeout(timer1Ref.current);
    if (timer2Ref.current) clearTimeout(timer2Ref.current);
    if (markerRenderTimerRef.current) clearTimeout(markerRenderTimerRef.current);
    timer1Ref.current = null;
    timer2Ref.current = null;
    markerRenderTimerRef.current = null;
  }, []);

  // Chave estável do perfil: recarrega só se uid/papel/município mudarem de fato.
  // Antes o objeto `profile` inteiro era dependência — qualquer refresh do AuthContext
  // reiniciava a carga, desmontava o MapView inteiro e causava o "pisca" do mapa.
  const profileKey = profile ? `${profile.uid}|${profile.role}|${profile.municipio ?? ''}` : 'anon';

  useEffect(() => {
    mountedRef.current = true;
    loadMarkers();
    return () => {
      mountedRef.current = false;
      clearMapTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileKey, isOnlineReal, clearMapTimers]);

  // Localização do usuário: apenas na abertura da tela (initialRegion só vale no mount).
  useEffect(() => {
    getUserLocation();
    return () => medicaoRef.current?.cancelar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getUserLocation = async () => {
    if (!(await pedirPermissaoGps()).concedida || !mountedRef.current) return;
    let centralizado = false;
    medicaoRef.current?.cancelar();
    medicaoRef.current = medirPosicao({
      // O mapa centraliza na primeira leitura e só refina o ponto depois.
      aoMelhorar: ({ latitude, longitude }) => {
        if (!mountedRef.current) return;
        setUserLocation({ lat: latitude, lng: longitude });
        if (centralizado) return;
        centralizado = true;
        mapRef.current?.animateToRegion({ latitude, longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 }, 1000);
      },
    });
  };

  const goToUserLocation = () => {
    if (!userLocation) return;
    mapRef.current?.animateToRegion({
      latitude: userLocation.lat, longitude: userLocation.lng,
      latitudeDelta: 0.01, longitudeDelta: 0.01,
    }, 800);
  };

  const fitToMarkers = (list?: VistoriaMarker[]) => {
    const vCoords = (list ?? filteredMarkers)
      .map(m => normalizeCoordinatePair(m.lat, m.lng))
      .filter((coord): coord is ValidCoordinates => !!coord);
    const aCoords = agendamentos
      .map(a => normalizeCoordinatePair(a.lat, a.lng))
      .filter((coord): coord is ValidCoordinates => !!coord);
    const all = [...vCoords, ...aCoords];
    if (all.length === 0) return;
    if (all.length === 1) {
      mapRef.current?.animateToRegion({
        latitude: all[0].latitude, longitude: all[0].longitude,
        latitudeDelta: 0.008, longitudeDelta: 0.008,
      }, 800);
      return;
    }
    (mapRef.current as any)?.fitToCoordinates(all, {
      edgePadding: { top: 160, right: 50, bottom: 220, left: 50 }, animated: true,
    });
  };

  const refreshMarkerRendering = () => {
    setTracksMarkerChanges(true);
    if (markerRenderTimerRef.current) clearTimeout(markerRenderTimerRef.current);
    markerRenderTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setTracksMarkerChanges(false);
    }, 1400);
  };

  useFocusEffect(useCallback(() => {
    mountedRef.current = true;
    setMapVisible(true);
    refreshMarkerRendering();
    return () => {
      clearMapTimers();
      setSelectedMarker(null);
      setSelectedAgendamento(null);
      setTracksMarkerChanges(false);
      setMapVisible(false);
      currentRegionRef.current = null;
    };
  }, [clearMapTimers]));

  const loadMarkers = async () => {
    if (!profile) {
      setMarkers([]);
      setAgendamentos([]);
      setLoading(false);
      return;
    }
    // Tela cheia de loading SÓ na primeira carga; recargas (rede, refresh manual)
    // atualizam os marcadores com o mapa já montado — sem flicker.
    if (!hasLoadedRef.current) setLoading(true);
    setLoadError(null);
    refreshMarkerRendering();
    try {
      const isAdmin = ['admin', 'master_admin', 'owner', 'supervisor'].includes(profile.role);

      if (isOnlineReal) {
        let query = supabase
          .from('vistorias')
          .select('id, latitude, longitude, nivelRisco, endereco, agenteNome, dataVistoria, pontuacaoTotal, formularioId, calculoRisco')
          .not('latitude', 'is', null)
          .not('longitude', 'is', null);

        if (!isAdmin) {
          query = query.eq('agenteUid', profile.uid);
        } else if (profile.municipio && !['master_admin', 'owner'].includes(profile.role)) {
          query = query.eq('municipio', profile.municipio);
        }

        const { data, error } = await query.limit(500);
        if (error) {
          throw error;
        }

        if (data) {
          if (!mountedRef.current) return;
          const loaded: VistoriaMarker[] = data
            .filter((v: any) => hasValidCoordinates(v.latitude, v.longitude))
            .map((v: any) => ({
              id: v.id,
              lat: Number(v.latitude),
              lng: Number(v.longitude),
              nivelRisco: v.nivelRisco || 'r1',
              endereco: v.endereco || 'Endereço não informado',
              agenteNome: v.agenteNome || '—',
              dataVistoria: v.dataVistoria,
              pontuacaoTotal: v.pontuacaoTotal,
              formularioId: v.formularioId,
              calculoRisco: v.calculoRisco,
            }));
          setMarkers(loaded);

          // Carregar agendamentos pendentes com coordenadas
          let loadedAgend: AgendamentoMarker[] = [];
          try {
            let agendQuery = supabase
              .from('agendamentos')
              .select('id, titulo, endereco, data_agendada, agente_nome, status, lat, lng')
              .eq('status', 'pendente')
              .not('lat', 'is', null)
              .not('lng', 'is', null);
            if (!isAdmin) {
              // Agente vê agendamentos atribuídos a ele OU sem atribuição no seu município
              agendQuery = agendQuery
                .or(`agente_uid.eq.${profile.uid},agente_uid.is.null`)
                .eq('municipio', profile.municipio);
            } else if (profile.municipio && !['master_admin', 'owner'].includes(profile.role)) {
              agendQuery = agendQuery.eq('municipio', profile.municipio);
            }
            const { data: agendData } = await agendQuery.limit(200);
            if (agendData) {
              loadedAgend = agendData.filter((a: any) => hasValidCoordinates(a.lat, a.lng)).map((a: any) => ({
                id: a.id,
                lat: Number(a.lat),
                lng: Number(a.lng),
                titulo: a.titulo,
                endereco: a.endereco || '',
                dataAgendada: a.data_agendada,
                agenteNome: a.agente_nome || 'Sem atribuição',
                status: a.status,
              }));
              setAgendamentos(loadedAgend);
            }
          } catch { /* agendamentos opcionais */ }

          if (!mountedRef.current) return;
          // Considera vistorias e agendamentos para o enquadramento inicial
          const allPoints = [
            ...loaded.map(m => ({ lat: m.lat, lng: m.lng })),
            ...loadedAgend.map(a => ({ lat: a.lat, lng: a.lng })),
          ];
          if (allPoints.length > 0) {
            if (isInitialLoadRef.current) {
              // Carga inicial: anima para o centróide com zoom de bairro fixo
              isInitialLoadRef.current = false;
              timer1Ref.current = setTimeout(() => {
                if (!mountedRef.current) return;
                const centLat = allPoints.reduce((s, m) => s + m.lat, 0) / allPoints.length;
                const centLng = allPoints.reduce((s, m) => s + m.lng, 0) / allPoints.length;
                mapRef.current?.animateToRegion({
                  latitude: centLat,
                  longitude: centLng,
                  latitudeDelta: 0.06,
                  longitudeDelta: 0.06,
                }, 800);
              }, 1200);
            } else {
              // Refresh manual: micro-jiggle para forçar recálculo visual do mapa.
              timer1Ref.current = setTimeout(() => {
                if (!mountedRef.current) return;
                const r = currentRegionRef.current;
                if (r && normalizeCoordinatePair(r.latitude, r.longitude)) {
                  mapRef.current?.animateToRegion(
                    { ...r, latitude: r.latitude + 0.0002 }, 80
                  );
                  timer2Ref.current = setTimeout(() => {
                    if (!mountedRef.current) return;
                    mapRef.current?.animateToRegion(r, 80);
                  }, 200);
                }
              }, 300);
            }
          }
          return;
        }
      }

      // Offline: SQLite
      const locais = ['master_admin', 'owner'].includes(profile.role)
        ? getAllVistorias()
        : isAdmin
          ? getVistoriasByMunicipio(profile.municipio)
          : getVistoriasByAgente(profile.uid);

      const offlineMarkers: VistoriaMarker[] = locais
        .filter((v: any) => hasValidCoordinates(v.latitude, v.longitude))
        .map((v: any) => ({
          id: v.id,
          lat: Number(v.latitude),
          lng: Number(v.longitude),
          nivelRisco: v.nivel_risco || 'r1',
          endereco: descreverEndereco(v.endereco_rua, v.endereco_numero, v.endereco_bairro, referenciaDoLocal(v.respostas_json)),
          agenteNome: v.agente_nome || '—',
          dataVistoria: v.data_vistoria,
          pontuacaoTotal: v.pontuacao_total,
          formularioId: v.formulario_id,
          calculoRisco: v.calculo_json,
        }));
      setMarkers(offlineMarkers);

      // Agendamentos offline (SQLite) — master_admin vê tudo; status pendente apenas
      const agendLocais = ['master_admin', 'owner'].includes(profile.role)
        ? getAllAgendamentos()
        : isAdmin
          ? getAgendamentosByMunicipio(profile.municipio ?? '')
          : getAgendamentosByAgente(profile.uid, profile.municipio);
      const offlineAgend: AgendamentoMarker[] = agendLocais
        .filter((a: any) => hasValidCoordinates(a.lat, a.lng) && a.status === 'pendente')
        .map((a: any) => ({
          id: a.id,
          lat: Number(a.lat),
          lng: Number(a.lng),
          titulo: a.titulo,
          endereco: a.endereco || '',
          dataAgendada: a.data_agendada,
          agenteNome: a.agente_nome || 'Sem atribuição',
          status: a.status,
        }));
      setAgendamentos(offlineAgend);

      // Enquadramento inicial offline
      if (isInitialLoadRef.current) {
        const offlinePoints = [
          ...offlineMarkers.map(m => ({ lat: m.lat, lng: m.lng })),
          ...offlineAgend.map(a => ({ lat: a.lat, lng: a.lng })),
        ];
        if (offlinePoints.length > 0) {
          isInitialLoadRef.current = false;
          timer1Ref.current = setTimeout(() => {
            if (!mountedRef.current) return;
            const centLat = offlinePoints.reduce((s, m) => s + m.lat, 0) / offlinePoints.length;
            const centLng = offlinePoints.reduce((s, m) => s + m.lng, 0) / offlinePoints.length;
            mapRef.current?.animateToRegion({
              latitude: centLat, longitude: centLng,
              latitudeDelta: 0.06, longitudeDelta: 0.06,
            }, 800);
          }, 1200);
        }
      }
    } catch (e) {
      logger.error('vistoria', 'Erro ao carregar marcadores do mapa', { erro: String(e) });
      if (mountedRef.current) {
        setLoadError('Não foi possível carregar as vistorias online. Tente atualizar o mapa.');
      }
    } finally {
      hasLoadedRef.current = true;
      if (mountedRef.current) setLoading(false);
    }
  };

  // Busca só no que já está carregado: endereço e agente.
  const termoBusca = busca.trim().toLowerCase();
  const filteredMarkers = markers.filter(m => {
    if (termoBusca && !`${m.endereco} ${m.agenteNome}`.toLowerCase().includes(termoBusca)) return false;
    if (!matchesInspectionForm(m.formularioId, formularioFilter)) return false;
    const n = normalizeNivel(m.nivelRisco);
    if (filter === 'muito_alto' && n !== 'r4') return false;
    if (filter === 'alto' && n !== 'r3') return false;
    if (filter === 'medio' && n !== 'r2') return false;
    if (filter === 'baixo' && n !== 'r1') return false;
    if (filtroPeriodo !== 'todos' && m.dataVistoria) {
      const dias = filtroPeriodo === '7d' ? 7 : 30;
      if (new Date(m.dataVistoria) < new Date(Date.now() - dias * 86400000)) return false;
    }
    return true;
  });

  // Contagem por nível nos chips: respeita formulário e período, não o próprio filtro de risco.
  const contagemChips = markers.reduce<Record<FilterKey, number>>((acc, m) => {
    if (!matchesInspectionForm(m.formularioId, formularioFilter)) return acc;
    if (filtroPeriodo !== 'todos' && m.dataVistoria) {
      const dias = filtroPeriodo === '7d' ? 7 : 30;
      if (new Date(m.dataVistoria) < new Date(Date.now() - dias * 86400000)) return acc;
    }
    const n = normalizeNivel(m.nivelRisco);
    acc.todos += 1;
    if (n === 'r4') acc.muito_alto += 1; else if (n === 'r3') acc.alto += 1; else if (n === 'r2') acc.medio += 1; else if (n === 'r1') acc.baixo += 1;
    return acc;
  }, { todos: 0, muito_alto: 0, alto: 0, medio: 0, baixo: 0 });

  useEffect(() => {
    if (filteredMarkers.length === 0 && agendamentos.length === 0) return;
    refreshMarkerRendering();
  }, [filteredMarkers.length, agendamentos.length, filter, formularioFilter, filtroPeriodo, showHeatmap, termoBusca]);

  const currentStyleConfig = MAP_STYLES.find(s => s.key === mapStyle)!;
  const initialRegion = userLocation
    ? { latitude: userLocation.lat, longitude: userLocation.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 }
    : { latitude: -15.7801, longitude: -47.9292, latitudeDelta: 30, longitudeDelta: 30 };

  const heatmapPoints = filteredMarkers.map(m => {
    const n = normalizeNivel(m.nivelRisco);
    return {
      latitude: m.lat, longitude: m.lng,
      weight: n === 'r4' ? 1 : n === 'r3' ? 0.8 : n === 'r2' ? 0.5 : 0.3,
    };
  });
  const shouldRenderPins = !showHeatmap || Platform.OS !== 'android';
  const topInset = insets.top || (Platform.OS === 'android' ? 28 : 44);
  const filtersTop = topInset + (Platform.OS === 'android' ? 88 : 78);

  if (loading) {
    return (
      <View style={[styles.fullCenter, { backgroundColor: theme.background }]}>
        <LoadingState message="Carregando mapa operacional..." />
      </View>
    );
  }

  if (!isOnlineReal && filteredMarkers.length === 0 && agendamentos.length === 0) {
    return (
      <View style={[styles.fullCenter, { backgroundColor: theme.background }]}>
        <EmptyState
          icon="wifi-off"
          title="Mapa indisponível offline"
          description="Nenhuma vistoria ou tarefa com coordenadas está salva neste aparelho."
          actionLabel="Voltar ao painel"
          onAction={() => safeBack('/(panel)/dashboard')}
        />
      </View>
    );
  }

  if (loadError && filteredMarkers.length === 0 && agendamentos.length === 0) {
    return (
      <View style={[styles.fullCenter, { backgroundColor: theme.background }]}>
        <EmptyState
          icon="alert-circle"
          title="Não foi possível carregar o mapa"
          description={loadError}
          actionLabel="Tentar novamente"
          onAction={loadMarkers}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {mapVisible && (
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
          mapType={currentStyleConfig.mapType}
          customMapStyle={mapStyle === 'escuro' || (isDark && mapStyle === 'padrao') ? DARK_MAP_STYLE : undefined}
          initialRegion={initialRegion}
          showsUserLocation
          showsMyLocationButton={false}
          onRegionChangeComplete={(region: any) => {
            if (!mountedRef.current) return;
            if (!normalizeCoordinatePair(region?.latitude, region?.longitude)) return;
            currentRegionRef.current = region;
          }}
        >
          {shouldRenderPins && filteredMarkers.map(m => {
            const icon = getInspectionMarkerIcon(m.formularioId);
            return USE_NATIVE_ANDROID_MARKERS && !icon ? (
              <Marker
                key={m.id}
                coordinate={{ latitude: m.lat, longitude: m.lng }}
                onPress={() => { setSelectedAgendamento(null); setSelectedMarker(m); }}
                pinColor={getRiscoColor(m.nivelRisco, theme)}
                title={getMarkerRiscoLabel(m)}
                description={m.endereco}
              />
            ) : (
              <Marker
                key={m.id}
                coordinate={{ latitude: m.lat, longitude: m.lng }}
                onPress={() => { setSelectedAgendamento(null); setSelectedMarker(m); }}
                anchor={MARKER_ANCHOR}
                centerOffset={MARKER_CENTER_OFFSET}
                tracksViewChanges={tracksMarkerChanges}
              >
                <MarkerPin color={getRiscoColor(m.nivelRisco, theme)} label={getMarkerRiscoShortLabel(m)} icon={icon} />
              </Marker>
            );
          })}

          {agendamentos.map(a => (
            USE_NATIVE_ANDROID_MARKERS ? (
              <Marker
                key={`agend-${a.id}`}
                coordinate={{ latitude: a.lat, longitude: a.lng }}
                onPress={() => { setSelectedMarker(null); setSelectedAgendamento(a); }}
                pinColor={theme.primary}
                title="Agendamento"
                description={a.titulo}
              />
            ) : (
              <Marker
                key={`agend-${a.id}`}
                coordinate={{ latitude: a.lat, longitude: a.lng }}
                onPress={() => { setSelectedMarker(null); setSelectedAgendamento(a); }}
                anchor={MARKER_ANCHOR}
                centerOffset={MARKER_CENTER_OFFSET}
                tracksViewChanges={tracksMarkerChanges}
              >
                <AgendamentoPin color={theme.primary} />
              </Marker>
            )
          ))}

          {showHeatmap && Platform.OS === 'android' && (
            <Heatmap
              points={heatmapPoints}
              radius={40}
              opacity={0.7}
              gradient={{
                colors: [theme.riscoR1, theme.riscoR2, theme.riscoR4],
                startPoints: [0.2, 0.5, 1.0],
                colorMapSize: 256,
              }}
            />
          )}
        </MapView>
      )}

      {/* Header flutuante */}
      <View style={[styles.headerOverlay, { paddingTop: topInset + 8 }]}>
        <TouchableOpacity
          style={[styles.floatBtn, { backgroundColor: theme.surface }]}
          onPress={() => safeBack('/(panel)/dashboard')}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
        >
          <Feather name="arrow-left" color={theme.text} size={20} />
        </TouchableOpacity>

        <View style={[styles.headerInfo, styles.searchField, { backgroundColor: theme.surface }]}>
          <Feather name="search" size={16} color={theme.textSecondary} />
          <TextInput
            value={busca}
            onChangeText={setBusca}
            placeholder="Buscar endereço ou agente"
            placeholderTextColor={theme.textTertiary}
            accessibilityLabel="Buscar no mapa por endereço ou agente"
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {busca ? (
            <TouchableOpacity onPress={() => setBusca('')} accessibilityRole="button" accessibilityLabel="Limpar busca" hitSlop={8}>
              <Feather name="x-circle" size={16} color={theme.textTertiary} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          style={[styles.floatBtn, { backgroundColor: theme.surface }]}
          onPress={loadMarkers}
          accessibilityRole="button"
          accessibilityLabel="Atualizar mapa"
        >
          <Feather name="refresh-cw" color={theme.text} size={18} />
        </TouchableOpacity>
      </View>

      {/* Filtros */}
      <View style={[styles.filtersOverlay, { top: filtersTop }]}>
        <View style={styles.filterRail}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersContent}>
            {FILTERS.map(f => {
              const selected = filter === f.key;
              return (
                <TouchableOpacity
                  key={f.key}
                  style={[styles.chip, { backgroundColor: selected ? theme.primary : theme.surface }]}
                  onPress={() => setFilter(f.key)}
                  accessibilityRole="button"
                  accessibilityLabel={`${f.label}: ${contagemChips[f.key]}`}
                  accessibilityState={{ selected }}
                >
                  <View style={styles.chipInner}>
                    {FILTER_CODES[f.key].length === 1 ? (
                      <View style={[styles.chipDot, { backgroundColor: theme[`risco${FILTER_CODES[f.key][0]}` as 'riscoR1'] }]} />
                    ) : null}
                    <Text style={[styles.chipText, { color: selected ? theme.onPrimary : theme.text }]}>
                      {FILTER_CODES[f.key].length === 1 ? FILTER_CODES[f.key][0] : 'Todos'} <Text style={[TabularNums, { opacity: 0.8 }]}>{contagemChips[f.key]}</Text>
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            <View style={[styles.filterDivider, { backgroundColor: theme.border }]} />

            {PERIODOS.map(p => (
              <TouchableOpacity
                key={p.key}
                style={[
                  styles.chip,
                  filtroPeriodo === p.key
                    ? { backgroundColor: theme.primary }
                    : { backgroundColor: theme.surface },
                ]}
                onPress={() => setFiltroPeriodo(p.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: filtroPeriodo === p.key }}
              >
                <Text style={[styles.chipText, { color: filtroPeriodo === p.key ? theme.onPrimary : theme.text }]}>
                  {p.label}
                </Text>
              </TouchableOpacity>
            ))}

            <View style={[styles.filterDivider, { backgroundColor: theme.border }]} />
            <TouchableOpacity
              style={[styles.chip, formularioFilter === 'todos' ? { backgroundColor: theme.primary } : { backgroundColor: 'transparent' }]}
              onPress={() => setFormularioFilter('todos')}
              accessibilityRole="button"
              accessibilityState={{ selected: formularioFilter === 'todos' }}
            >
              <Text style={[styles.chipText, { color: formularioFilter === 'todos' ? theme.onPrimary : theme.text }]}>Todos os formulários</Text>
            </TouchableOpacity>
            {Array.from(new Set(markers.map(marker => marker.formularioId).filter((id): id is string => Boolean(id)))).map(id => (
              <TouchableOpacity
                key={id}
                style={[styles.chip, formularioFilter === id ? { backgroundColor: theme.primary } : { backgroundColor: 'transparent' }]}
                onPress={() => setFormularioFilter(id)}
                accessibilityRole="button"
                accessibilityState={{ selected: formularioFilter === id }}
              >
                <Text style={[styles.chipText, { color: formularioFilter === id ? theme.onPrimary : theme.text }]}>
                  {FORMULARIO_LABELS[id] ?? 'Outros'}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </View>

      {/* FABs direita */}
      <View style={[styles.fabGroup, { top: filtersTop + 56, backgroundColor: theme.surface }]}>
        <TouchableOpacity
          style={styles.fab}
          onPress={goToUserLocation}
          accessibilityRole="button"
          accessibilityLabel="Ir para minha localização"
        >
          <Feather name="navigation" size={20} color={theme.primary} />
        </TouchableOpacity>
        {(filteredMarkers.length > 0 || agendamentos.length > 0) && (
          <TouchableOpacity
            style={styles.fab}
            onPress={() => fitToMarkers()}
            accessibilityRole="button"
            accessibilityLabel="Enquadrar todos os pontos"
          >
            <Feather name="maximize-2" size={20} color={theme.primary} />
          </TouchableOpacity>
        )}
        {Platform.OS === 'android' && (
          <TouchableOpacity
            style={[styles.fab, showHeatmap && { backgroundColor: theme.primary }]}
            onPress={() => setShowHeatmap(h => !h)}
            accessibilityRole="button"
            accessibilityLabel="Mapa de calor"
            accessibilityState={{ selected: showHeatmap }}
          >
            <Feather name="zap" size={20} color={showHeatmap ? theme.onPrimary : theme.textSecondary} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setShowStyleModal(true)}
          accessibilityRole="button"
          accessibilityLabel="Estilo do mapa"
        >
          <Feather name={currentStyleConfig.icon as any} size={20} color={theme.primary} />
        </TouchableOpacity>
      </View>

      {/* Popup de agendamento selecionado */}
      {selectedAgendamento && (
        <View style={[styles.markerPopup, { backgroundColor: theme.surface, bottom: bottomNavH + 8 }]}>
          <View style={styles.popupHead}>
            <IconTile icon="calendar" />
            <Text style={[styles.popupTag, { color: theme.text }]}>AGENDADO</Text>
            <TouchableOpacity
              onPress={() => setSelectedAgendamento(null)}
              style={styles.popupClose}
              accessibilityRole="button"
              accessibilityLabel="Fechar"
            >
              <Feather name="x" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.popupEndereco, { color: theme.text }]} numberOfLines={2}>
            {selectedAgendamento.titulo}
          </Text>
          <Text style={[styles.popupAgente, { color: theme.textSecondary }]}>
            {selectedAgendamento.agenteNome} · {new Date(selectedAgendamento.dataAgendada).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </Text>
          <View style={styles.popupActions}>
            <Button
              label="Ver agendamento →"
              haptic={false}
              onPress={() => { setSelectedAgendamento(null); router.push(`/(panel)/agendamentos/${selectedAgendamento.id}`); }}
              style={styles.popupBtn}
            />
            <Button
              label="Traçar Rota"
              variant="secondary"
              iconLeft={<Feather name="navigation" size={14} color={theme.primaryInk} />}
              onPress={() => tracarRota(selectedAgendamento.lat, selectedAgendamento.lng)}
              style={styles.popupBtn}
            />
          </View>
        </View>
      )}

      {/* Popup do marcador selecionado */}
      {selectedMarker && (
        <View style={[styles.markerPopup, { backgroundColor: theme.surface, bottom: bottomNavH + 8 }]}>
          <View style={[styles.popupHandle, { backgroundColor: theme.border }]} />
          <View style={styles.popupHead}>
            {/* A árvore (CBMMG) tem rótulo próprio, sem código R1–R4. */}
            {selectedMarker.formularioId !== 'avaliacao_arvore_cbmmg_v1' && (
              <RiskBadge code={getRiscoShortLabel(selectedMarker.nivelRisco) as 'R1' | 'R2' | 'R3' | 'R4'} size={28} />
            )}
            <Text style={[styles.popupTag, { color: theme.text }]}>{getMarkerRiscoLabel(selectedMarker)}</Text>
            {selectedMarker.pontuacaoTotal != null && !vistoriaClassificadaPeloVistoriador(selectedMarker.formularioId, selectedMarker.calculoRisco) && (
              <Text style={[TextStyles.footnote, TabularNums, { color: theme.textSecondary }]}>{formatarPontuacaoRisco(selectedMarker.pontuacaoTotal)} pts</Text>
            )}
            <TouchableOpacity
              onPress={() => setSelectedMarker(null)}
              style={styles.popupClose}
              accessibilityRole="button"
              accessibilityLabel="Fechar"
            >
              <Feather name="x" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.popupEndereco, { color: theme.text }]} numberOfLines={2}>
            {selectedMarker.endereco}
          </Text>
          <Text style={[styles.popupAgente, { color: theme.textSecondary }]}>
            {selectedMarker.agenteNome} · {selectedMarker.dataVistoria
              ? new Date(selectedMarker.dataVistoria).toLocaleDateString('pt-BR')
              : '—'}
          </Text>
          <View style={styles.popupActions}>
            <Button
              label="Traçar Rota"
              variant="tinted"
              size="lg"
              iconLeft={<Feather name="navigation" size={16} color={theme.primaryText} />}
              onPress={() => tracarRota(selectedMarker.lat, selectedMarker.lng)}
              style={styles.popupBtn}
            />
            <Button
              label="Ver detalhes"
              size="lg"
              haptic={false}
              onPress={() => { setSelectedMarker(null); router.push(`/(panel)/inspecoes/${selectedMarker.id}`); }}
              style={styles.popupBtn}
            />
          </View>
        </View>
      )}

      {/* Estilo do mapa */}
      <OptionSheet
        visible={showStyleModal}
        title="Estilo do Mapa"
        options={MAP_STYLES.map(s => ({
          key: s.key,
          title: s.label,
          subtitle: s.desc,
          icon: s.icon as React.ComponentProps<typeof Feather>['name'],
          selected: s.key === mapStyle,
        }))}
        onSelect={key => { setMapStyle(key as MapStyle); setShowStyleModal(false); }}
        onDismiss={() => setShowStyleModal(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  fullCenter: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, padding: 32 },
  loadingText: { ...TextStyles.subhead, marginTop: 8 },

  headerOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0,
    paddingBottom: 8, paddingHorizontal: 12,
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  floatBtn: {
    width: 44, height: 44, borderRadius: 10,
    justifyContent: 'center', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.14, shadowRadius: 5, elevation: 4,
  },
  headerInfo: {
    flex: 1, paddingHorizontal: 12, paddingVertical: 2, borderRadius: 22,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.14, shadowRadius: 5, elevation: 4,
  },
  searchField: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  searchInput: { flex: 1, minHeight: 40, fontSize: 16, padding: 0 },

  filtersOverlay: { position: 'absolute', top: 118, left: 0, right: 0, paddingHorizontal: 12 },
  filterRail: {},
  filtersContent: {
    alignItems: 'center',
    gap: 8,
    paddingRight: 10,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 22,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.12, shadowRadius: 3, elevation: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipInner: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  chipDot: { width: 10, height: 10, borderRadius: 5 },
  chipText: { ...TextStyles.footnote, fontWeight: '600' },
  filterDivider: { width: 1, height: 22, alignSelf: 'center', marginHorizontal: 4 },

  fabGroup: { position: 'absolute', right: 16, borderRadius: 12, overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.15, shadowRadius: 4, elevation: 3 },
  fab: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },

  markerPopup: {
    position: 'absolute', bottom: 32, left: 16, right: 16,
    borderRadius: 16, padding: 16,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(128,128,128,0.35)',
  },
  popupHandle:    { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: -6, marginBottom: 10 },
  popupHead:      { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  popupTag:       { flexShrink: 1, ...TextStyles.subhead, fontWeight: '600' },
  popupClose:     { marginLeft: 'auto', width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10, marginTop: -8 },
  popupEndereco:  { ...TextStyles.title3, marginBottom: 4 },
  popupAgente:    { ...TextStyles.footnote, marginBottom: 10 },
  popupActions:   { flexDirection: 'row', gap: 8 },
  popupBtn:       { flex: 1, paddingHorizontal: 8 },
});
