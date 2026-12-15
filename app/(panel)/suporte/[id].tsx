import React, { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { safeBack } from '../../../utils/navigationUtils';
import { logger } from '../../../utils/logger';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { AppHeader, Badge, Button, Card, FormField, LoadingState, ErrorState, StateBanner } from '../../../components/ui';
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

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title={ticket?.public_code ?? 'Chamado'}
          subtitle={ticket?.subject}
          onBack={() => safeBack('/(panel)/suporte')}
        />
      </View>

      {carregando ? <LoadingState message="Abrindo chamado..." />
        : erro || !ticket ? <ErrorState message={erro ?? 'Chamado não encontrado.'} onRetry={id ? () => void carregar() : undefined} />
        : <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}>
        <View style={styles.statusLinha}>
          <Badge label={STATUS_LABEL[ticket.status] ?? ticket.status} variant={fechado ? 'success' : 'warning'} size="sm" />
          <Text style={[styles.data, TabularNums, { color: theme.textSecondary }]}>
            Aberto em {new Date(ticket.created_at).toLocaleDateString('pt-BR')}
          </Text>
        </View>

        {/* Abertura */}
        <View accessible style={[styles.bolha, styles.bolhaCliente, { backgroundColor: theme.primarySubtle }]}>
          <Text style={[styles.bolhaAutor, { color: theme.primaryText }]}>Você</Text>
          <Text style={[styles.bolhaTexto, { color: theme.text }]}>{ticket.description}</Text>
          <Text style={[styles.bolhaHora, { color: theme.textSecondary }]}>
            {new Date(ticket.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>

        {/* Timeline */}
        {historicoIndisponivel ? <StateBanner
          title="Histórico indisponível"
          description="O chamado está disponível. Tente carregar as atualizações novamente."
          variant="warning"
          actionLabel="Recarregar"
          onAction={() => void carregar()}
        /> : null}
        {eventos.filter(e => e.message).map(e => {
          const ehCliente = e.event_type === 'customer_reply' || e.actor_id === profile?.uid;
          return (
            <View
              key={e.id}
              accessible
              style={[
                styles.bolha,
                ehCliente
                  ? [styles.bolhaCliente, { backgroundColor: theme.primarySubtle }]
                  : [styles.bolhaSuporte, { backgroundColor: theme.surface }],
              ]}
            >
              <Text style={[styles.bolhaAutor, { color: ehCliente ? theme.primaryText : theme.textSecondary }]}>
                {EVENTO_LABEL[e.event_type] ?? 'Atualização'}
              </Text>
              <Text style={[styles.bolhaTexto, { color: theme.text }]}>{e.message}</Text>
              <Text style={[styles.bolhaHora, { color: theme.textSecondary }]}>
                {new Date(e.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          );
        })}

        {fechado ? (
          <StateBanner
            variant="success"
            title={`Chamado ${STATUS_LABEL[ticket.status].toLowerCase()}`}
            description="Se o problema voltar, responda abaixo para reabri-lo."
          />
        ) : null}

        <Card style={styles.formResposta}>
          <FormField
            label="Responder"
            value={resposta}
            onChangeText={setResposta}
            placeholder="Escreva sua mensagem para o suporte..."
            multiline
            inputStyle={{ minHeight: 80, textAlignVertical: 'top' }}
          />
          <Button
            label="Enviar resposta"
            onPress={() => void responder()}
            loading={enviando}
            disabled={resposta.trim().length < 2}
            fullWidth
            iconLeft={<Feather name="send" size={16} color={theme.onPrimary} />}
          />
        </Card>
      </ScrollView>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 12 },
  statusLinha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  data: { ...TextStyles.footnote },
  bolha: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, gap: 2, maxWidth: '88%' },
  bolhaCliente: { alignSelf: 'flex-end' },
  bolhaSuporte: { alignSelf: 'flex-start' },
  bolhaAutor: { ...TextStyles.footnote, fontWeight: FontWeight.semibold },
  bolhaTexto: { ...TextStyles.body },
  bolhaHora: { ...TextStyles.caption, ...TabularNums, marginTop: 2 },
  formResposta: { gap: 10, marginTop: 6 },
});
