import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Text, TextInput, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { excluirVistorias } from '../services/InspectionDeletionService';
import { confirmSensitiveAction, senhaConfirmadaHaPouco } from '../services/SensitiveActionService';
import { Button } from './ui';
import { useReducedMotion } from './ui/useReducedMotion';

/** Exclui uma ou várias vistorias. A senha é pedida uma vez e vale por alguns minutos. */
export function ExcluirVistoriasModal({ ids, onClose, onExcluidas }: {
  /** Nulo: fechado. */
  ids: string[] | null;
  onClose: () => void;
  onExcluidas: (ids: string[]) => void | Promise<void>;
}) {
  const { theme } = useTheme();
  const reduzirMovimento = useReducedMotion();
  // O motivo fica para a próxima exclusão; a senha, nunca.
  const [motivo, setMotivo] = useState('');
  const [senha, setSenha] = useState('');
  const [precisaSenha, setPrecisaSenha] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const trava = useRef(false);
  const aberto = ids !== null;
  const total = ids?.length ?? 0;

  useEffect(() => {
    if (!aberto) return;
    setSenha(''); setErro(null); setPrecisaSenha(!senhaConfirmadaHaPouco());
  }, [aberto]);

  const incompleto = motivo.trim().length < 5 || (precisaSenha && !senha);
  const confirmar = async () => {
    if (trava.current || incompleto || !ids) return;
    trava.current = true; setOcupado(true); setErro(null);
    try {
      if (precisaSenha) await confirmSensitiveAction(senha);
      setPrecisaSenha(false);
      const resultado = await excluirVistorias(ids, motivo);
      if (resultado.excluidas.length) await onExcluidas(resultado.excluidas);
      if (resultado.pedirSenha) setPrecisaSenha(true);
      if (resultado.erro) setErro(resultado.excluidas.length ? `${resultado.excluidas.length} excluída(s). ${resultado.erro}` : resultado.erro);
      else onClose();
    } catch (causa) {
      setErro(causa instanceof Error ? causa.message : 'Não foi possível excluir. Tente novamente.');
    } finally { setSenha(''); trava.current = false; setOcupado(false); }
  };

  const campo = { color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12 };
  return (
    <Modal visible={aberto} transparent animationType={reduzirMovimento ? 'fade' : 'slide'} onRequestClose={() => { if (!ocupado) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: theme.overlay }}>
        <View style={{ backgroundColor: theme.surface, borderRadius: 20, padding: 20, gap: 12 }}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 20, fontWeight: '700' }}>{total === 1 ? 'Excluir vistoria' : `Excluir ${total} vistorias`}</Text>
          <Text style={{ color: theme.textSecondary }}>{total === 1 ? 'Ela vai' : 'Elas vão'} para a lixeira e {total === 1 ? 'sai' : 'saem'} do app, do site, do mapa e das contagens. Dá para restaurar pela lixeira do site.</Text>
          <TextInput accessibilityLabel="Motivo da exclusão" placeholder="Motivo (mínimo de 5 caracteres)" placeholderTextColor={theme.textSecondary} value={motivo} onChangeText={setMotivo} maxLength={500} multiline editable={!ocupado} style={[campo, { minHeight: 72 }]} />
          {precisaSenha
            ? <TextInput accessibilityLabel="Sua senha" placeholder="Sua senha" placeholderTextColor={theme.textSecondary} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="password" value={senha} onChangeText={setSenha} editable={!ocupado} style={campo} />
            : null}
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{precisaSenha ? 'Depois de confirmar, a senha não é pedida de novo por 5 minutos.' : 'Senha já confirmada há pouco.'}</Text>
          {erro ? <Text accessibilityRole="alert" style={{ color: theme.errorText }}>{erro}</Text> : null}
          <Button label={total === 1 ? 'Mover para a lixeira' : `Mover ${total} para a lixeira`} variant="danger" onPress={() => void confirmar()} loading={ocupado} disabled={ocupado || incompleto} fullWidth />
          <Button label="Cancelar" variant="ghost" onPress={onClose} disabled={ocupado} fullWidth />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
