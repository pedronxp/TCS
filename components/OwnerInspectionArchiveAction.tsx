import React, { useRef, useState } from 'react';
import { Modal, Pressable, Text, TextInput, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { ownerActionError, ownerMutation } from '../services/OwnerAdministrationService';
import { confirmSensitiveAction } from '../services/SensitiveActionService';
import { generateUUID } from '../utils/uuid';
import { useReducedMotion } from './ui/useReducedMotion';

export function OwnerInspectionArchiveAction({ inspectionId, archived, onUpdated }: {
  inspectionId: string; archived: boolean; onUpdated: () => void | Promise<void>;
}) {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const operation = useRef('');
  const incomplete = reason.trim().length < 8 || password.length === 0;
  const execute = async () => {
    if (lock.current || incomplete) return;
    lock.current = true; setBusy(true); setError(null);
    try {
      await confirmSensitiveAction(password);
      await ownerMutation('set_owner_inspection_archived', { p_inspection_id: inspectionId, p_archived: !archived }, reason, operation.current);
      setVisible(false);
      await onUpdated();
    } catch (cause) { setError(ownerActionError(cause)); }
    finally { setPassword(''); lock.current = false; setBusy(false); }
  };
  const close = () => { setPassword(''); setVisible(false); };
  const action = (label: string, onPress: () => void, disabled = false) => <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{ padding: 14, opacity: disabled ? 0.5 : 1 }}><Text style={{ color: theme.text, fontWeight: '700' }}>{label}</Text></Pressable>;
  const input = { color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12 };
  return <View>
    {action(archived ? 'Restaurar vistoria' : 'Excluir vistoria', () => { operation.current = generateUUID(); setReason(''); setPassword(''); setError(null); setVisible(true); })}
    <Modal visible={visible} transparent animationType={reduzirMovimento ? 'fade' : 'slide'} onRequestClose={() => { if (!busy) close(); }}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: theme.overlay }}>
        <View style={{ backgroundColor: theme.surface, borderRadius: 20, padding: 20, gap: 12 }}>
          <Text style={{ color: theme.text, fontSize: 20, fontWeight: '700' }}>{archived ? 'Restaurar vistoria arquivada' : 'Excluir por arquivamento'}</Text>
          <Text style={{ color: theme.textSecondary }}>A exclusão é reversível. Documentos, evidências e histórico permanecem preservados. A ação exige sua senha e fica registrada.</Text>
          <TextInput accessibilityLabel="Motivo do arquivamento" placeholder="Motivo (mínimo de 8 caracteres)" value={reason} onChangeText={value => { if (value !== reason) operation.current = generateUUID(); setReason(value); }} maxLength={500} multiline editable={!busy} style={[input, { minHeight: 80 }]} />
          <TextInput accessibilityLabel="Sua senha" placeholder="Sua senha" secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="password" value={password} onChangeText={setPassword} editable={!busy} style={input} />
          {error ? <Text accessibilityRole="alert" style={{ color: theme.error }}>{error}</Text> : null}
          {action(busy ? 'Salvando...' : archived ? 'Confirmar restauração' : 'Confirmar exclusão reversível', () => void execute(), busy || incomplete)}
          {action('Cancelar', close, busy)}
        </View>
      </View>
    </Modal>
  </View>;
}
