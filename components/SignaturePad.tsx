import React, { useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SignatureStroke } from '../types/documentAcknowledgement';
import { useTheme } from '../context/ThemeContext';
import { createSignatureRecorder, signaturePath } from '../utils/signatureCurve';

/** Traço pronto: memorizado, não redesenha enquanto outro é feito. */
const Traco = React.memo(function Traco({ points, width, height, color }: {
  points: SignatureStroke['points'];
  width: number;
  height: number;
  color: string;
}) {
  return (
    <Path
      d={signaturePath(points, width, height)}
      fill="none"
      stroke={color}
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
});

interface SignaturePadProps {
  value: SignatureStroke[];
  onChange: (strokes: SignatureStroke[]) => void;
  color?: string;
  borderColor?: string;
  backgroundColor?: string;
  textColor?: string;
  disabled?: boolean;
  onInteractionChange?: (active: boolean) => void;
}

export function SignaturePad({
  value,
  onChange,
  color,
  borderColor,
  backgroundColor,
  textColor,
  disabled = false,
  onInteractionChange,
}: SignaturePadProps) {
  const { theme } = useTheme();
  const resolvedColor = color ?? theme.text;
  const resolvedBorderColor = borderColor ?? theme.border;
  const resolvedBackgroundColor = backgroundColor ?? theme.surface;
  const resolvedTextColor = textColor ?? theme.textSecondary;
  const [size, setSize] = useState({ width: 1, height: 1 });
  /** Gesto em andamento: só este componente redesenha; o pai é avisado ao soltar. */
  const [emAndamento, setEmAndamento] = useState<SignatureStroke[]>([]);
  const strokesRef = useRef(value);
  strokesRef.current = value;
  const gestoRef = useRef<{
    recorder: ReturnType<typeof createSignatureRecorder>;
    origemX: number | null;
    origemY: number | null;
    dedo?: number | string;
  } | null>(null);
  const quadroRef = useRef<number | null>(null);
  const propsRef = useRef({ disabled, onChange, onInteractionChange, size });
  propsRef.current = { disabled, onChange, onInteractionChange, size };

  const cancelarQuadro = () => {
    if (quadroRef.current !== null) cancelAnimationFrame(quadroRef.current);
    quadroRef.current = null;
  };
  const agendarDesenho = () => {
    if (quadroRef.current !== null) return;
    quadroRef.current = requestAnimationFrame(() => {
      quadroRef.current = null;
      if (gestoRef.current) setEmAndamento(gestoRef.current.recorder.strokes());
    });
  };

  // A posição sai de pageX/pageY menos a origem da área: no Android, locationX
  // passa a ser relativo a outra view quando o dedo sai, e criava saltos.
  const pointFromEvent = (event: GestureResponderEvent) => {
    const { pageX, pageY, locationX, locationY } = event.nativeEvent;
    const gesto = gestoRef.current;
    const x = gesto?.origemX != null && Number.isFinite(pageX) ? pageX - gesto.origemX : locationX;
    const y = gesto?.origemY != null && Number.isFinite(pageY) ? pageY - gesto.origemY : locationY;
    return { x: x / propsRef.current.size.width, y: y / propsRef.current.size.height };
  };

  const concluir = () => {
    const gesto = gestoRef.current;
    if (!gesto) return;
    gestoRef.current = null;
    cancelarQuadro();
    gesto.recorder.end();
    const novos = gesto.recorder.strokes();
    if (novos.length) {
      const next = [...strokesRef.current, ...novos];
      strokesRef.current = next;
      propsRef.current.onChange(next);
    }
    propsRef.current.onInteractionChange?.(false);
  };

  const outroDedo = (event: GestureResponderEvent) => gestoRef.current?.dedo !== event.nativeEvent.identifier;

  // Criado uma vez: recriar no meio do gesto perderia o traço. Os valores atuais vêm das refs.
  const [responder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !propsRef.current.disabled,
    onMoveShouldSetPanResponder: () => !propsRef.current.disabled,
    onStartShouldSetPanResponderCapture: () => !propsRef.current.disabled,
    onMoveShouldSetPanResponderCapture: () => !propsRef.current.disabled,
    onPanResponderGrant: event => {
      propsRef.current.onInteractionChange?.(true);
      const { pageX, pageY, locationX, locationY, identifier } = event.nativeEvent;
      gestoRef.current = {
        recorder: createSignatureRecorder(strokesRef.current.length),
        origemX: Number.isFinite(pageX) ? pageX - locationX : null,
        origemY: Number.isFinite(pageY) ? pageY - locationY : null,
        dedo: identifier as number | string,
      };
      gestoRef.current!.recorder.start(pointFromEvent(event));
      agendarDesenho();
    },
    onPanResponderMove: event => {
      if (!gestoRef.current || outroDedo(event)) return;
      gestoRef.current.recorder.add(pointFromEvent(event));
      agendarDesenho();
    },
    onPanResponderRelease: event => {
      const gesto = gestoRef.current;
      // A soltura pode trazer um ponto que nenhum movimento entregou.
      if (gesto && !outroDedo(event)) {
        const point = pointFromEvent(event);
        if (point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1) gesto.recorder.add(point);
      }
      concluir();
    },
    onPanResponderTerminate: () => concluir(),
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  }));

  // O traço já está no valor: sai do desenho provisório quando o pai o devolve.
  useEffect(() => {
    if (!gestoRef.current) setEmAndamento([]);
  }, [value]);

  // Fechar a tela no meio do gesto não pode perder o traço.
  useEffect(() => () => concluir(), []);

  return (
    <View>
      <View
        accessible
        accessibilityLabel="Área para assinatura manuscrita"
        accessibilityHint="Desenhe a assinatura com o dedo dentro desta área"
        onLayout={event => setSize({
          width: Math.max(1, event.nativeEvent.layout.width),
          height: Math.max(1, event.nativeEvent.layout.height),
        })}
        style={[styles.canvas, { borderColor: resolvedBorderColor, backgroundColor: resolvedBackgroundColor }]}
        {...responder.panHandlers}
      >
        <Svg pointerEvents="none" width="100%" height="100%" viewBox={`0 0 ${size.width} ${size.height}`}>
          {value.map((stroke, index) => (
            <Traco key={index} points={stroke.points} width={size.width} height={size.height} color={resolvedColor} />
          ))}
          {emAndamento.map((stroke, index) => (
            <Traco key={value.length + index} points={stroke.points} width={size.width} height={size.height} color={resolvedColor} />
          ))}
        </Svg>
        {value.length === 0 && emAndamento.length === 0 && (
          <Text pointerEvents="none" style={[styles.placeholder, { color: resolvedTextColor }]}>Assine dentro da área</Text>
        )}
      </View>
      <View style={styles.actions}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Desfazer último traço"
          disabled={disabled || value.length === 0}
          onPress={() => onChange(value.slice(0, -1))}
          style={styles.actionButton}
        >
          <Text style={[styles.clearText, { color: value.length ? theme.text : resolvedTextColor }]}>Desfazer último traço</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Limpar assinatura"
          disabled={disabled || value.length === 0}
          onPress={() => onChange([])}
          style={styles.actionButton}
        >
          <Text style={[styles.clearText, { color: value.length ? theme.error : resolvedTextColor }]}>Limpar e refazer</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    height: 190,
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  placeholder: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 82,
    textAlign: 'center',
    fontSize: 13,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  actionButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 2 },
  clearText: { fontSize: 12, fontWeight: '700' },
});
