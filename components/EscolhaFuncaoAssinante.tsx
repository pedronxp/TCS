import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { TextStyles } from '../constants/Typography';
import { creaDoAssinante, FUNCOES_ASSINANTE, FuncaoAssinante, nomeDigitadoDeOutraPessoa } from '../utils/assinantesVistoria';

/** "Você assina como": decide em qual bloco do documento o traço do usuário sai. */
export function EscolhaFuncaoAssinante({ funcao, onChange, assinanteNome, respostasJson, crea, onCreaChange }: {
  funcao: FuncaoAssinante;
  onChange: (funcao: FuncaoAssinante) => void;
  assinanteNome: string;
  respostasJson?: string | null;
  /** Indefinido enquanto quem assina não digita o próprio CREA. */
  crea?: string;
  onCreaChange: (crea: string) => void;
}) {
  const { theme } = useTheme();
  let respostas: Record<string, unknown> = {};
  try { respostas = JSON.parse(respostasJson || '{}'); } catch { /* respostas inválidas */ }
  const outraPessoa = nomeDigitadoDeOutraPessoa(respostas, funcao, assinanteNome);

  return (
    <View style={styles.bloco} accessibilityRole="radiogroup" accessibilityLabel="Você assina como">
      <Text style={[styles.titulo, { color: theme.text }]}>Você assina como</Text>
      <View style={styles.opcoes}>
        {FUNCOES_ASSINANTE.map(opcao => {
          const marcada = opcao.id === funcao;
          return (
            <TouchableOpacity
              key={opcao.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: marcada }}
              accessibilityLabel={opcao.titulo}
              onPress={() => onChange(opcao.id)}
              style={[styles.opcao, { borderColor: marcada ? theme.primary : theme.border, backgroundColor: marcada ? theme.secondary : theme.background }]}
            >
              <Text style={[styles.texto, { color: marcada ? theme.primary : theme.text }]}>{opcao.titulo}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={[styles.aviso, { color: theme.textSecondary }]}>
        {outraPessoa
          ? `O bloco sai com o seu nome (${assinanteNome}). "${outraPessoa}", digitado na vistoria, não será usado.${funcao === 'engenheiro' ? ' Digite o seu CREA abaixo.' : ''}`
          : funcao === 'vistoriador'
            ? `Sua assinatura sai num bloco próprio, com o nome ${assinanteNome} e o seu cargo.`
            : `Sua assinatura sai só neste bloco, com o nome ${assinanteNome}.`}
      </Text>
      {funcao === 'engenheiro' && (
        <TextInput
          accessibilityLabel="CREA de quem assina"
          placeholder="CREA (opcional)"
          placeholderTextColor={theme.textSecondary}
          value={creaDoAssinante(respostas, assinanteNome, crea)}
          onChangeText={onCreaChange}
          maxLength={40}
          style={[styles.campo, { borderColor: theme.border, color: theme.text, backgroundColor: theme.background }]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { gap: 8 },
  titulo: { ...TextStyles.headline },
  opcoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opcao: { minHeight: 44, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, justifyContent: 'center' },
  texto: { ...TextStyles.subhead, fontWeight: '600' },
  aviso: { ...TextStyles.footnote },
  campo: { ...TextStyles.body, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
});
