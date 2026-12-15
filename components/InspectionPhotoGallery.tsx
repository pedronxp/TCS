import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, PanResponder, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { MAX_INSPECTION_PHOTOS } from '../utils/inspectionPhotos';

export interface InspectionPhotoItem {
  id: string;
  uri: string;
  busy?: boolean;
  detail?: string | null;
  error?: boolean;
  /** Situação do arquivo: sincronizado (verde) ou só neste aparelho (âmbar). Sem valor, não mostra ponto. */
  status?: 'synced' | 'local';
}

export interface InspectionPhotoGalleryProps {
  photos: InspectionPhotoItem[];
  totalCount?: number;
  busy?: boolean;
  onAdd?: () => void;
  onRemove?: (id: string) => void;
  onReplace?: (id: string) => void;
  onRetry?: (id: string) => void;
}

/** Standalone viewer also used by read-only inspection screens. */
export function InspectionPhotoViewer({ uri, onClose }: { uri: string | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 });
  const current = useRef(transform);
  const origin = useRef({ scale: 1, x: 0, y: 0, distance: 0 });
  const lastTap = useRef(0);
  const pinching = useRef(false);
  const clamp = (value: number, bound: number) => Math.max(-bound, Math.min(bound, value));
  const update = (scale: number, x = 0, y = 0) => {
    const safe = Math.max(1, Math.min(4, scale));
    const next = { scale: safe, x: clamp(x, width * (safe - 1) / 2), y: clamp(y, height * .65 * (safe - 1) / 2) };
    current.current = next; setTransform(next);
  };
  const distance = (touches: readonly { pageX: number; pageY: number }[]) => touches.length < 2 ? 0 : Math.hypot(touches[1].pageX - touches[0].pageX, touches[1].pageY - touches[0].pageY);
  const gestures = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: event => {
      origin.current = { ...current.current, distance: distance(event.nativeEvent.touches) };
      pinching.current = origin.current.distance > 0;
    },
    onPanResponderMove: (event, gesture) => {
      const d = distance(event.nativeEvent.touches);
      if (d) {
        pinching.current = true;
        if (!origin.current.distance) origin.current = { ...current.current, distance: d };
        update(origin.current.scale * d / origin.current.distance, origin.current.x, origin.current.y);
      } else if (current.current.scale > 1) update(current.current.scale, origin.current.x + gesture.dx, origin.current.y + gesture.dy);
    },
    onPanResponderRelease: (_, gesture) => {
      if (pinching.current) { lastTap.current = 0; return; }
      if (Math.abs(gesture.dx) + Math.abs(gesture.dy) > 8) return;
      const now = Date.now();
      if (now - lastTap.current < 300) { update(current.current.scale > 1 ? 1 : 2); lastTap.current = 0; }
      else lastTap.current = now;
    },
    onPanResponderTerminationRequest: () => false,
  }), [width, height]);
  const close = () => { update(1); onClose(); };
  return <Modal visible={Boolean(uri)} transparent animationType="fade" onRequestClose={close} onShow={() => update(1)}>
    <View style={styles.viewer}>
      <View style={[styles.viewerHeader, { paddingTop: Math.max(insets.top, 16) }]}>
        <Text style={styles.viewerText}>Foto da vistoria</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fechar foto" onPress={close} style={styles.viewerButton}><Feather name="x" size={26} color="#fff" /></TouchableOpacity>
      </View>
      <View style={styles.viewport} {...gestures.panHandlers}>
        {uri && <Image accessibilityLabel="Foto ampliada" source={{ uri }} resizeMode="contain" style={{ width, height: height * .65, transform: [{ translateX: transform.x }, { translateY: transform.y }, { scale: transform.scale }] }} />}
      </View>
      <View style={[styles.viewerControls, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Text style={styles.viewerHint}>Use dois dedos ou toque duas vezes para ampliar</Text>
        <View style={styles.actions}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Diminuir zoom" onPress={() => update(current.current.scale - .5)} style={styles.viewerButton}><Feather name="minus" color="#fff" size={24} /></TouchableOpacity>
          <Text style={styles.viewerText}>{Math.round(transform.scale * 100)}%</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Aumentar zoom" onPress={() => update(current.current.scale + .5)} style={styles.viewerButton}><Feather name="plus" color="#fff" size={24} /></TouchableOpacity>
        </View>
      </View>
    </View>
  </Modal>;
}

export function InspectionPhotoGallery({ photos, totalCount = photos.length, busy = false, onAdd, onRemove, onReplace, onRetry }: InspectionPhotoGalleryProps) {
  const { theme } = useTheme();
  const [opened, setOpened] = useState<string | null>(null);
  const dotColor = (photo: InspectionPhotoItem) => photo.error ? theme.error : photo.status === 'synced' ? theme.success : photo.status === 'local' ? theme.warning : null;
  return <View style={styles.gallery}>
    <Text style={[styles.count, { color: theme.textSecondary }]}>{totalCount} de {MAX_INSPECTION_PHOTOS} fotos · toque para visualizar</Text>
    <View style={styles.grid}>
      {photos.map((photo, index) => {
        const dot = dotColor(photo);
        return <View key={photo.id} style={[styles.tile, { backgroundColor: theme.surface, borderColor: photo.error ? theme.error : theme.border }]}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Visualizar foto ${index + 1}`}
            accessibilityHint={photo.detail ?? undefined}
            onPress={() => setOpened(photo.uri)}
          >
            <Image source={{ uri: photo.uri }} resizeMode="cover" style={styles.thumbnail} />
            {dot ? <View accessible={false} style={[styles.statusDot, { backgroundColor: dot, borderColor: theme.surface }]} /> : null}
            {photo.busy ? <View style={styles.busyVeil}><ActivityIndicator color="#fff" /></View> : null}
          </TouchableOpacity>
          <View style={styles.tileActions}>
            {photo.error && onRetry ? <TouchableOpacity disabled={busy || photo.busy} onPress={() => onRetry(photo.id)} accessibilityRole="button" accessibilityLabel={`Reenviar foto ${index + 1}`} style={styles.iconAction}><Feather name="refresh-cw" size={18} color={theme.error} /></TouchableOpacity> : null}
            {onReplace ? <TouchableOpacity disabled={busy || photo.busy} onPress={() => onReplace(photo.id)} accessibilityRole="button" accessibilityLabel={`Substituir foto ${index + 1}`} style={styles.iconAction}><Feather name="camera" size={18} color={theme.primaryText} /></TouchableOpacity> : null}
            {onRemove ? <TouchableOpacity disabled={busy || photo.busy} onPress={() => onRemove(photo.id)} accessibilityRole="button" accessibilityLabel={`Remover foto ${index + 1}`} style={styles.iconAction}><Feather name="trash-2" size={18} color={theme.errorText} /></TouchableOpacity> : null}
          </View>
        </View>;
      })}
      {onAdd && totalCount < MAX_INSPECTION_PHOTOS ? <TouchableOpacity disabled={busy} onPress={onAdd} accessibilityRole="button" accessibilityLabel="Adicionar foto" style={[styles.tile, styles.addTile, { borderColor: theme.border, backgroundColor: theme.surface }]}>
        {busy ? <ActivityIndicator color={theme.primary} /> : <Feather name="plus" size={28} color={theme.primaryText} />}
        <Text style={[styles.addText, { color: theme.primaryText }]}>{photos.length ? `Foto ${photos.length + 1}` : 'Tirar foto'}</Text>
      </TouchableOpacity> : null}
    </View>
    {photos.some(photo => photo.detail) ? <View style={styles.details}>
      {photos.map((photo, index) => photo.detail ? <Text key={photo.id} style={[styles.detail, { color: theme.textSecondary }]}>Foto {index + 1}: {photo.detail}</Text> : null)}
    </View> : null}
    <InspectionPhotoViewer key={opened ?? 'closed'} uri={opened} onClose={() => setOpened(null)} />
  </View>;
}

const styles = StyleSheet.create({
  gallery: { gap: 12 },
  count: { fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // Três colunas: 3 × 31% + 2 × 8 de espaço cabe em qualquer largura de celular.
  tile: { width: '31.5%', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  thumbnail: { width: '100%', aspectRatio: 1, backgroundColor: '#171717' },
  statusDot: { position: 'absolute', top: 6, right: 6, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  busyVeil: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  tileActions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  iconAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  addTile: { borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 4, aspectRatio: 0.8 },
  addText: { fontSize: 13, fontWeight: '600' },
  details: { gap: 2 },
  detail: { fontSize: 13 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 12 },
  viewer: { flex: 1, backgroundColor: '#111' }, viewerHeader: { paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  viewerText: { color: '#fff', fontSize: 16 }, viewerButton: { padding: 12, minHeight: 48, minWidth: 48 }, viewport: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  previewHint: { position: 'absolute', right: 12, bottom: 12 },
  viewerControls: { alignItems: 'center', gap: 8 }, viewerHint: { color: '#ddd', fontSize: 13, paddingHorizontal: 16 },
});
