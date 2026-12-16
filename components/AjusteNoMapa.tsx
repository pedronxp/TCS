import React, { useRef, useState } from 'react';
import { Modal, Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, PROVIDER_DEFAULT, PROVIDER_GOOGLE } from 'react-native-maps';
import Svg, { Circle as CirculoSvg, Path } from 'react-native-svg';
import simbolos from '../constants/simbolosVistoria.json';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { TextStyles } from '../constants/Typography';
import { Spacing } from '../constants/Spacing';
import { Button } from './ui';

interface Ponto { latitude: number; longitude: number }

const PINO = 40;
/** Abaixo disto o agente só abriu e confirmou: o ponto do GPS continua valendo. */
const MOVIMENTO_MINIMO_GRAUS = 0.00001;

/** Satélite com o pino fixo no centro: o mapa se move por baixo dele. */
export function AjusteNoMapa({ ponto, precisao, onConfirmar, onCancelar }: {
  ponto: Ponto;
  precisao: number | null;
  onConfirmar: (ajustado: Ponto) => void;
  onCancelar: () => void;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const inicial = useRef(ponto).current;
  const centro = useRef(ponto);
  const [movido, setMovido] = useState(false);

  return (
    <Modal visible animationType="slide" onRequestClose={onCancelar}>
      <View style={[styles.tela, { backgroundColor: theme.background }]}>
        <View style={styles.mapa}>
          <MapView
            style={StyleSheet.absoluteFill}
            provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
            mapType="satellite"
            rotateEnabled={false}
            pitchEnabled={false}
            initialRegion={{ ...inicial, latitudeDelta: 0.0015, longitudeDelta: 0.0015 }}
            onRegionChangeComplete={({ latitude, longitude }: Ponto) => {
              centro.current = { latitude, longitude };
              setMovido(Math.abs(latitude - inicial.latitude) > MOVIMENTO_MINIMO_GRAUS
                || Math.abs(longitude - inicial.longitude) > MOVIMENTO_MINIMO_GRAUS);
            }}
          >
            {precisao !== null && (
              <Circle center={inicial} radius={precisao} strokeColor={theme.primary} strokeWidth={2} fillColor="rgba(255,255,255,0.18)" />
            )}
          </MapView>
          <View style={styles.centro} pointerEvents="none">
            {/* A caixa tem duas alturas do pino e o desenho ocupa a de cima: a ponta cai no centro. */}
            <View style={styles.pino}>
              <Svg width={PINO * 0.8} height={PINO} viewBox="0 0 32 40">
                <Path d={simbolos._pino.corpo.d} fill={theme.riscoR4} />
                <CirculoSvg cx="16" cy="15" r="5" fill="#FFFFFF" />
              </Svg>
            </View>
          </View>
        </View>
        <View style={[styles.rodape, { paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}>
          <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>
            Mova o mapa até o pino ficar no local.{precisao !== null ? ` O círculo mostra a precisão do GPS (±${Math.round(precisao)} m).` : ''}
          </Text>
          <Button label="Usar este local" size="lg" fullWidth onPress={() => (movido ? onConfirmar(centro.current) : onCancelar())} />
          <Button label="Cancelar" size="lg" variant="ghost" fullWidth onPress={onCancelar} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1 },
  mapa: { flex: 1 },
  centro: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  pino: { height: PINO * 2, justifyContent: 'flex-start' },
  rodape: { padding: Spacing[4], gap: Spacing[2] },
});
