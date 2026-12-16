import React, { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { tcRisk } from '../../constants/tokens';

/**
 * Fundo das telas de entrada, como nas pranchas Entrada-*: curvas de nível finas (topografia) sobre
 * um degradê. Desenhado aqui em poucas linhas, em vez de copiar os caminhos da prancha.
 */

type Peak = { x: number; y: number; r: number; rings: number; seed: number };

/** Curva fechada e suave em volta de um centro; o raio oscila pouco para parecer curva de nível. */
function contour(cx: number, cy: number, radius: number, seed: number): string {
  const steps = 36;
  const points: Array<[number, number]> = [];
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const wobble = 1 + 0.13 * Math.sin(3 * angle + seed) + 0.07 * Math.sin(5 * angle + seed * 1.7);
    points.push([cx + Math.cos(angle) * radius * wobble * 1.25, cy + Math.sin(angle) * radius * wobble * 0.8]);
  }
  // Quadráticas pelos pontos médios: curva sem quinas.
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(points[steps - 1], points[0]);
  let d = `M${start[0].toFixed(1)} ${start[1].toFixed(1)}`;
  for (let i = 0; i < steps; i += 1) {
    const p = points[i];
    const m = mid(p, points[(i + 1) % steps]);
    d += ` Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)}`;
  }
  return `${d}Z`;
}

function topoPaths(peaks: Peak[]): string[] {
  const paths: string[] = [];
  for (const peak of peaks) {
    for (let ring = 1; ring <= peak.rings; ring += 1) {
      paths.push(contour(peak.x, peak.y, peak.r * ring, peak.seed + ring * 0.35));
    }
  }
  return paths;
}

const LIGHT_PEAKS: Peak[] = [
  { x: 320, y: 70, r: 22, rings: 7, seed: 0.4 },
  { x: 40, y: 190, r: 20, rings: 5, seed: 2.1 },
];

const DARK_PEAKS: Peak[] = [
  { x: 320, y: 150, r: 24, rings: 9, seed: 0.4 },
  { x: 50, y: 420, r: 22, rings: 7, seed: 2.1 },
  { x: 260, y: 640, r: 26, rings: 6, seed: 4.2 },
];

function TopoLines({ peaks, color, opacity, height }: { peaks: Peak[]; color: string; opacity: number; height: number }) {
  const paths = useMemo(() => topoPaths(peaks), [peaks]);
  return (
    <Svg width="100%" height={height} viewBox={`0 0 390 ${height}`} preserveAspectRatio="xMidYMin slice" style={StyleSheet.absoluteFill}>
      {paths.map((d, index) => (
        <Path key={index} d={d} fill="none" stroke={color} strokeWidth={1} strokeOpacity={opacity} />
      ))}
    </Svg>
  );
}

/** Faixa clara do topo (Login, Cadastro, Recuperar, Nova senha, Concluir cadastro). */
export function AuthHeaderBackdrop({ tint, isDark }: { tint: string; isDark: boolean }) {
  return (
    <View style={styles.header} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="authFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={tint} stopOpacity={isDark ? 0.28 : 0.16} />
            <Stop offset="0.45" stopColor={tint} stopOpacity={isDark ? 0.12 : 0.07} />
            <Stop offset="1" stopColor={tint} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#authFade)" />
      </Svg>
      <TopoLines peaks={LIGHT_PEAKS} color={tint} opacity={isDark ? 0.2 : 0.15} height={320} />
    </View>
  );
}

/** Fundo azul-escuro da abertura (prancha Entrada-Abertura). Fica igual no claro e no escuro. */
export function OpeningHeroBackdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="openingSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1257C2" />
            <Stop offset="0.42" stopColor="#0B3A86" />
            <Stop offset="0.78" stopColor="#08245A" />
            <Stop offset="1" stopColor="#08245A" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#openingSky)" />
      </Svg>
      <TopoLines peaks={DARK_PEAKS} color="#FFFFFF" opacity={0.11} height={844} />
    </View>
  );
}

const HOUSES: Array<{ x: number; y: number; s: number }> = [
  { x: 86, y: 150, s: 1 },
  { x: 128, y: 132, s: 0.9 },
  { x: 176, y: 112, s: 1.05 },
  { x: 232, y: 96, s: 0.85 },
  { x: 282, y: 84, s: 0.95 },
];

const PINS: Array<{ x: number; y: number; color: string }> = [
  { x: 128, y: 112, color: tcRisk.r3.fill },
  { x: 176, y: 92, color: tcRisk.r2.fill },
  { x: 232, y: 76, color: tcRisk.r4.fill },
  { x: 282, y: 64, color: tcRisk.r1.fill },
];

/** Topo com folga acima do pino mais alto; a base encosta nos botões. */
const HILL_TOP = 48;
const HILL_HEIGHT = 182;
const HILL_MAX_HEIGHT = 280;

/**
 * Encosta com casas e marcadores R1–R4 na base da abertura. A altura acompanha a largura: com
 * altura fixa, aparelho mais largo que 390 pt cortava o telhado e o pino de cima. Passando de
 * `maxHeight` (tablet, topo da apresentação) o corte fica na base, que é lisa.
 */
export function OpeningHillside({ maxHeight = HILL_MAX_HEIGHT }: { maxHeight?: number }) {
  const { width } = useWindowDimensions();
  const height = Math.min(Math.round((width * HILL_HEIGHT) / 390), maxHeight);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
      <Svg width="100%" height={height} viewBox={`0 ${HILL_TOP} 390 ${HILL_HEIGHT}`} preserveAspectRatio="xMidYMin slice">
        <Path d="M0 230 L0 190 C60 170 110 150 170 120 C230 90 290 70 390 58 L390 230Z" fill="#164FA6" fillOpacity={0.55} />
        <Path d="M0 230 L0 206 C80 196 150 176 220 150 C290 124 340 118 390 112 L390 230Z" fill="#0E3F8C" />
        {HOUSES.map((house) => (
          <G key={`${house.x}`} transform={`translate(${house.x} ${house.y}) scale(${house.s})`}>
            <Rect x={-11} y={-12} width={22} height={16} rx={2} fill="#E9F1FF" fillOpacity={0.92} />
            <Path d="M-14 -11 L0 -24 L14 -11Z" fill="#BFD6FF" />
            <Rect x={-3} y={-6} width={6} height={10} rx={1} fill="#0A2D66" />
          </G>
        ))}
        {PINS.map((pin) => (
          <Circle key={`${pin.x}`} cx={pin.x} cy={pin.y} r={6} fill={pin.color} stroke="#FFFFFF" strokeWidth={2} />
        ))}
        <Path d="M0 230 L0 218 C120 214 240 200 390 176 L390 230Z" fill="#08245A" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { position: 'absolute', top: 0, left: 0, right: 0, height: 320, overflow: 'hidden' },
});
