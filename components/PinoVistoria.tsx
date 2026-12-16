/** Pinos do mapa, desenhados a partir de constants/simbolosVistoria.json. */
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Marker } from 'react-native-maps';
import Svg, { Ellipse, G, Path } from 'react-native-svg';
import simbolos from '../constants/simbolosVistoria.json';
import type { TipoVistoria } from '../utils/tipoVistoria';

const PINO = simbolos._pino;
/** Maior que o desenho (32x42): ~40x52, com 44 pt de largura para o toque. */
const ESCALA = 1.25;
const LARGURA = 44;
const ALTURA = 42 * ESCALA;
const PONTA_Y = PINO.ancora.y * ESCALA;

export function Simbolo({ tipo, cor, tamanho }: { tipo: TipoVistoria | 'agendamento'; cor: string; tamanho: number }) {
  return (
    <Svg width={tamanho} height={tamanho} viewBox="0 0 24 24">
      <Tracos tipo={tipo} cor={cor} />
    </Svg>
  );
}

function Tracos({ tipo, cor }: { tipo: TipoVistoria | 'agendamento'; cor: string }) {
  return (
    <>
      {simbolos[tipo].paths.map((p, i) => p.fill
        ? <Path key={i} d={p.d} fill={cor} />
        : <Path key={i} d={p.d} fill="none" stroke={cor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />)}
    </>
  );
}

export function PinoVistoria({ tipo, cor, corSimbolo, selecionado = false }: {
  tipo: TipoVistoria | 'agendamento';
  cor: string;
  corSimbolo: string;
  selecionado?: boolean;
}) {
  const fator = selecionado ? PINO.selecionado.escala : 1;
  return (
    <View style={{ width: LARGURA * fator, height: ALTURA * fator, alignItems: 'center' }}>
      <Svg width={32 * ESCALA * fator} height={ALTURA * fator} viewBox={PINO.viewBox}>
        <Ellipse cx={PINO.sombra.cx} cy={PINO.sombra.cy} rx={PINO.sombra.rx} ry={PINO.sombra.ry} fill="#000" opacity={PINO.sombra.opacidade} />
        {/* Contorno por fora: o preenchimento cobre a metade de dentro do traço. */}
        <Path d={PINO.corpo.d} fill="none" stroke="#FFFFFF" strokeWidth={PINO.contorno.largura * 2} />
        <Path d={PINO.corpo.d} fill={cor} />
        {selecionado && <Path d={PINO.selecionado.anel.d} fill="none" stroke="#FFFFFF" strokeWidth={PINO.selecionado.anel.largura} />}
        <G transform={`translate(${PINO.simbolo.x} ${PINO.simbolo.y}) scale(${PINO.simbolo.tamanho / 24})`}>
          <Tracos tipo={tipo} cor={corSimbolo} />
        </G>
      </Svg>
    </View>
  );
}

const GRUPO = simbolos._grupo;

/** Círculo sem ponta, com a quantidade: cor do maior risco do grupo. */
export function PinoGrupo({ quantidade, cor, corTexto }: { quantidade: number; cor: string; corTexto: string }) {
  const escala = GRUPO.escala_por_quantidade.find(f => f.ate === null || quantidade <= f.ate)?.escala ?? 1;
  const lado = 50 * escala;
  return (
    <View style={{ width: Math.max(lado, 44), height: Math.max(lado, 44), alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={lado} height={lado} viewBox={GRUPO.viewBox} style={{ position: 'absolute' }}>
        <Path d={GRUPO.halo.d} fill={cor} opacity={GRUPO.halo.opacidade} />
        <Path d={GRUPO.corpo.d} fill={cor} stroke="#FFFFFF" strokeWidth={GRUPO.contorno.largura} />
      </Svg>
      <Text allowFontScaling={false} style={{ color: corTexto, fontSize: GRUPO.texto.tamanho * escala, fontWeight: '700' }}>
        {quantidade > 99 ? '99+' : quantidade}
      </Text>
    </View>
  );
}

/** Onde a ponta fica dentro da vista: Android usa `anchor`, o mapa da Apple usa `centerOffset`. */
export const ANCORA_PINO = { x: 0.5, y: PONTA_Y / ALTURA };
export const DESLOCAMENTO_PINO = { x: 0, y: -(PONTA_Y - ALTURA / 2) };

/**
 * Marcador que só redesenha enquanto a vista é montada: deixar
 * `tracksViewChanges` ligado trava o mapa no Android com muitos pontos.
 */
export function MarcadorMapa({ children, ...props }: React.ComponentProps<typeof Marker>) {
  const [redesenhar, setRedesenhar] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setRedesenhar(false), 700);
    return () => clearTimeout(timer);
  }, []);
  return <Marker {...props} tracksViewChanges={redesenhar}>{children}</Marker>;
}
