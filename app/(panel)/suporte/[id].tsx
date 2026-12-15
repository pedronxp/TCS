import React, { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { safeBack } from '../../../utils/navigationUtils';
import { logger } from '../../../utils/logger';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { AppHeader, LoadingState, ErrorState, StateBanner } from '../../../components/ui';
import { FontWeight, TabularNums, TextStyles } from '../../../constants/Typography';

const STATUS_LABEL: Record<string, string> = {
  open: 'Aberto',
  in_progress: 'Em atendimento',
  waiting_customer: 'Aguardando você',
  resolved: 'Resolvido',
  closed: 'Encerrado',
};

const EVENTO_LABEL: Record<string, string> = {
  message: 'Suporte TCS',
  customer_reply: 'Você',
  status: 'Atualização de status',
  priority: 'Prioridade alterada',
  assignee: 'Atendente designado',
};

interface Ticket {
  id: string;
  public_code: string | null;
  subject: string;
  description: string;
  status: string;
  created_at: string;
}

interface Evento {
  id: string;
  event_type: string;
  message: string | null;
  actor_id: string | null;
  created_at: string;
  metadata: any;
}

export default function SuporteTicketScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [historicoIndisponivel, setHistoricoIndisponivel] = useState(false);
  const [resposta, setResposta] = useState('');
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    if (typeof id !== 'string' || !id.trim()) {
      setErro('Chamado não encontrado.');
      setCarregando(false);
      return;
    }
    setCarregando(true);
    setErro(null);
    setHistoricoIndisponivel(false);
    setTicket(null);
    setEventos([]);
    try {
      const { data: tk, error: tkErr } = await supabase
        .from('support_tickets')
        .select('id, public_code, subject, description, status, created_at')
        .eq('id', id)
        .single();
      if (tkErr) throw tkErr;

      setTicket(tk as Ticket);
      try {
        const { data: ev, error: evErr } = await supabase.rpc('my_ticket_events', { p_ticket_id: id });
        if (evErr) throw evErr;
        setEventos((ev ?? []) as Evento[]);
      } catch (error) {
        logger.warn('system', 'Falha na leitura do histórico de suporte', { code: (error as { code?: string } | null)?.code });
        setHistoricoIndisponivel(true);
      }
    } catch (error) {
      logger.warn('system', 'Falha na leitura do chamado', { code: (error as { code?: string } | null)?.code });
      setErro('Não foi possível abrir o chamado.');
    } finally {
      setCarregando(false);
    }
  }, [id]);

  useEffect(() => { void carregar(); }, [carregar]);

  const responder = async () => {
    if (resposta.trim().length < 2) return;
    setEnviando(true);
    try {
      const { error } = await supabase.rpc('reply_support_ticket', {
        p_ticket_id: id,
        p_message: resposta.trim(),
      });
      if (error) throw error;
      setResposta('');
      await carregar();
    } catch (e: any) {
      Alert.alert('Erro', e?.message || 'Não foi possível enviar a resposta.');
    } finally {
      setEnviando(false);
    }
  };

  const fechado = ticket?.status === 'resolved' || ticket?.status === 'closed';

  const quando = (iso: string) => {
    const d = new Date(iso);
    const dia = d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace(/\.$/, '');
    return `${dia} · ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  };
  const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const bolha = (key: string, ehCliente: boolean, texto: string, iso: string, autor?: string) => (
    <View key={key} style={styles.mensagem}>
      <Text style={[styles.quando, { color: theme.textSecondary }]}>{quando(iso)}</Text>
      {!ehCliente && autor ? <Text style={[styles.autor, { color: theme.textSecondary }]}>{autor}</Text> : null}
      <View
        accessible
        accessibilityLabel={`${ehCliente ? 'Você' : autor ?? 'Suporte TCS'}: ${texto}`}
        style={[
          styles.bolha,
          ehCliente
            ? [styles.bolhaCliente, { backgroundColor: theme.primary }]
            : [styles.bolhaSuporte, { backgroundColor: theme.sunken }],
        ]}
      >
        <Text style={[styles.bolhaTexto, { color: ehCliente ? theme.onPrimary : theme.text }]}>{texto}</Text>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title={ticket?.public_code ?? 'Chamado'}
          subtitle={ticket ? STATUS_LABEL[ticket.status] ?? ticket.status : undefined}
          onBack={() => safeBack('/(panel)/suporte')}
          backLabel="Suporte"
        />
      </View>

      {carregando ? <LoadingState message="Abrindo chamado..." />
        : erro || !ticket ? <ErrorState message={erro ?? 'Chamado não encontrado.'} onRetry={id ? () => void carregar() : undefined} />
        : <>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.topo}>
            <View style={[styles.marca, { backgroundColor: theme.primary }]}>
              <Text style={[styles.marcaTexto, { color: theme.onPrimary }]} maxFontSizeMultiplier={1.2}>TCS</Text>
            </View>
            <Text style={[styles.topoTitulo, { color: theme.text }]}>Suporte TCS</Text>
            <Text style={[styles.topoAssunto, { color: theme.textSecondary }]}>{ticket.subject}</Text>
            <Text style={[styles.topoData, TabularNums, { color: theme.textSecondary }]}>
              Aberto em {new Date(ticket.created_at).toLocaleDateString('pt-BR')}
            </Text>
          </View>

          {/* Abertura */}
          {bolha('abertura', true, ticket.description, ticket.created_at)}

          {historicoIndisponivel ? <StateBanner
            title="Histórico indisponível"
            description="O chamado está disponível. Tente carregar as atualizações novamente."
            variant="warning"
            actionLabel="Recarregar"
            onAction={() => void carregar()}
          /> : null}

          {eventos.filter(e => e.message).map(e => {
            if (e.event_type !== 'message' && e.event_type !== 'customer_reply') {
              return (
                <Text key={e.id} style={[styles.evento, { color: theme.textSecondary }]}>
                  {`${e.event_type === 'status' ? 'Status alterado para' : EVENTO_LABEL[e.event_type] ?? 'Atualização'} ${e.message} · ${hora(e.created_at)}`}
                </Text>
              );
            }
            const ehCliente = e.event_type === 'customer_reply' || e.actor_id === profile?.uid;
            return bolha(e.id, ehCliente, e.message ?? '', e.created_at, EVENTO_LABEL[e.event_type] ?? 'Suporte TCS');
          })}

          {fechado ? (
            <StateBanner
              variant="success"
              title={`Chamado ${STATUS_LABEL[ticket.status].toLowerCase()}`}
              description="Se o problema voltar, responda abaixo para reabri-lo."
            />
          ) : null}
        </ScrollView>

        <View style={[styles.composer, { paddingBottom: Math.max(bottomPad, 8), borderTopColor: theme.divider, backgroundColor: theme.background }]}>
          <View style={[styles.campo, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <TextInput
              value={resposta}
              onChangeText={setResposta}
              placeholder="Mensagem"
              placeholderTextColor={theme.textTertiary}
              multiline
              accessibilityLabel="Responder ao suporte"
              style={[styles.input, { color: theme.text }]}
            />
            <Pressable
              onPress={() => void responder()}
              disabled={enviando || resposta.trim().length < 2}
              accessibilityRole="button"
              accessibilityLabel="Enviar resposta"
              accessibilityState={{ disabled: enviando || resposta.trim().length < 2, busy: enviando }}
              style={[styles.enviar, { backgroundColor: resposta.trim().length >= 2 ? theme.primary : theme.sunken }]}
            >
              <Feather name="arrow-up" size={18} color={resposta.trim().length >= 2 ? theme.onPrimary : theme.textSecondary} />
            </Pressable>
          </View>
        </View>
      </>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14 },
  topo: { alignItems: 'center', gap: 4, paddingVertical: 8 },
  marca: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  marcaTexto: { ...TextStyles.headline, fontWeight: FontWeight.bold },
  topoTitulo: { ...TextStyles.headline },
  topoAssunto: { ...TextStyles.subhead, textAlign: 'center' },
  topoData: { ...TextStyles.footnote },
  mensagem: { gap: 4 },
  quando: { ...TextStyles.caption, ...TabularNums, textAlign: 'center', marginBottom: 4 },
  autor: { ...TextStyles.caption, marginLeft: 14 },
  bolha: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9, maxWidth: '82%' },
  bolhaCliente: { alignSelf: 'flex-end' },
  bolhaSuporte: { alignSelf: 'flex-start' },
  bolhaTexto: { ...TextStyles.body },
  evento: { ...TextStyles.caption, ...TabularNums, textAlign: 'center' },
  composer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingTop: 8 },
  campo: { flexDirection: 'row', alignItems: 'flex-end', borderWidth: 1, borderRadius: 20, paddingLeft: 14, paddingRight: 4, paddingVertical: 4, minHeight: 40 },
  input: { ...TextStyles.body, flex: 1, maxHeight: 120, paddingVertical: 6 },
  enviar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
