import React, { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../utils/supabase';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { AppHeader, Badge, FormField, FormSheet, IconTile, InsetGroup, InsetRow, Segmented } from '../../components/ui';
import { TextStyles } from '../../constants/Typography';

type TicketStatus = 'open' | 'in_progress' | 'waiting_customer' | 'resolved' | 'closed';

const STATUS_LABEL: Record<string, string> = {
  open: 'Aberto',
  in_progress: 'Em atendimento',
  waiting_customer: 'Aguardando você',
  resolved: 'Resolvido',
  closed: 'Encerrado',
};
const STATUS_VARIANT: Record<string, 'info' | 'warning' | 'success' | 'neutral'> = {
  open: 'info',
  in_progress: 'warning',
  waiting_customer: 'warning',
  resolved: 'success',
  closed: 'neutral',
};

interface MeuTicket {
  id: string;
  public_code: string | null;
  subject: string;
  status: TicketStatus;
  created_at: string;
  updated_at: string;
}

export default function SuporteScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [tickets, setTickets] = useState<MeuTicket[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [formAberto, setFormAberto] = useState(false);
  const [aba, setAba] = useState<'andamento' | 'resolvidos'>('andamento');

  const subjectError = attempted && subject.trim().length < 5 ? 'Use pelo menos 5 caracteres.' : undefined;
  const descriptionError = attempted && description.trim().length < 10 ? 'Descreva o problema com pelo menos 10 caracteres.' : undefined;

  const carregarTickets = useCallback(async () => {
    setCarregando(true);
    try {
      const { data } = await supabase
        .from('support_tickets')
        .select('id, public_code, subject, status, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .limit(30);
      setTickets((data ?? []) as MeuTicket[]);
    } catch {
      /* lista opcional */
    } finally {
      setCarregando(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void carregarTickets(); }, [carregarTickets]));

  const submit = async () => {
    setAttempted(true);
    if (subject.trim().length < 5 || description.trim().length < 10) return;

    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('open_support_ticket', {
        p_category: 'app',
        p_subject: subject.trim(),
        p_description: description.trim(),
        p_priority: 'normal',
      });
      if (error) throw error;
      setFormAberto(false);
      Alert.alert(
        'Chamado aberto',
        `Protocolo ${data?.public_code || 'registrado'}. A equipe TCS analisará sua solicitação.`,
      );
      setSubject('');
      setDescription('');
      setAttempted(false);
      void carregarTickets();
    } catch (error: any) {
      Alert.alert('Não foi possível abrir o chamado', error?.message || 'Verifique sua conexão e tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  const resolvido = (t: MeuTicket) => t.status === 'resolved' || t.status === 'closed';
  const lista = tickets.filter(t => (aba === 'resolvidos' ? resolvido(t) : !resolvido(t)));
  const fecharFormulario = () => { setFormAberto(false); setAttempted(false); };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Suporte"
          subtitle="Atendimento técnico e operacional"
          onBack={() => router.back()}
          backLabel="Mais"
          large
          actionIcon="plus"
          actionLabel="Abrir novo chamado"
          onAction={() => setFormAberto(true)}
        />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={carregando} onRefresh={() => void carregarTickets()} tintColor={theme.primary} />}
      >
        {tickets.length > 0 ? (
          <>
            <Segmented<'andamento' | 'resolvidos'>
              accessibilityLabel="Filtrar chamados"
              value={aba}
              onChange={setAba}
              options={[{ value: 'andamento', label: 'Em andamento' }, { value: 'resolvidos', label: 'Resolvidos' }]}
              style={styles.segmented}
            />
            <InsetGroup
              header={`${lista.length} chamado${lista.length === 1 ? '' : 's'}`}
              footer={lista.length ? 'Toque em um chamado para ver a conversa e responder.' : undefined}
            >
              {lista.length === 0 ? (
                <View style={styles.vazio}>
                  <Text style={[TextStyles.body, { color: theme.textSecondary }]}>
                    {aba === 'resolvidos' ? 'Nenhum chamado resolvido.' : 'Nenhum chamado em andamento.'}
                  </Text>
                </View>
              ) : lista.map(t => (
                <Pressable
                  key={t.id}
                  accessibilityRole="button"
                  accessibilityLabel={[t.subject, STATUS_LABEL[t.status] ?? t.status, t.public_code].filter(Boolean).join(', ')}
                  accessibilityHint="Abre o chamado"
                  onPress={() => router.push({ pathname: '/(panel)/suporte/[id]', params: { id: t.id } })}
                  style={({ pressed }) => [styles.ticket, pressed && { backgroundColor: theme.sunken }]}
                >
                  <View style={styles.ticketCopy}>
                    <Text style={[TextStyles.body, { color: theme.text }]} numberOfLines={1}>{t.subject}</Text>
                    <View style={styles.ticketMeta}>
                      <Badge label={STATUS_LABEL[t.status] ?? t.status} variant={STATUS_VARIANT[t.status] ?? 'neutral'} size="sm" />
                      <Text style={[TextStyles.footnote, TextStyles.mono, { color: theme.textSecondary, flexShrink: 1 }]} numberOfLines={1}>
                        {[t.public_code, new Date(t.updated_at).toLocaleDateString('pt-BR')].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  </View>
                  <Feather name="chevron-right" size={20} color={theme.textTertiary} />
                </Pressable>
              ))}
            </InsetGroup>
          </>
        ) : null}

        <InsetGroup footer="A equipe TCS responde pelo próprio chamado. Ao abrir, você recebe um protocolo para acompanhar.">
          <InsetRow
            title="Abrir novo chamado"
            tone="action"
            chevron={false}
            leading={<IconTile icon="plus" />}
            onPress={() => setFormAberto(true)}
          />
        </InsetGroup>
      </ScrollView>

      <FormSheet
        visible={formAberto}
        title="Novo chamado"
        onCancel={fecharFormulario}
        onSubmit={() => void submit()}
        submitLabel="Enviar"
        submitting={busy}
        footer="Informe a tela, o que você tentou fazer e a mensagem apresentada. Não envie senhas nem códigos de acesso."
      >
        <View style={styles.form}>
          <FormField
            label="Assunto"
            required
            value={subject}
            onChangeText={value => setSubject(value.slice(0, 120))}
            placeholder="Ex.: problema ao sincronizar vistoria"
            error={subjectError}
            helperText={`${subject.length}/120 caracteres`}
            returnKeyType="next"
          />
          <FormField
            label="Detalhes"
            required
            value={description}
            onChangeText={value => setDescription(value.slice(0, 2000))}
            placeholder="Descreva o que aconteceu, quando ocorreu e o resultado esperado."
            error={descriptionError}
            helperText={`${description.length}/2000 caracteres`}
            multiline
            inputStyle={styles.description}
          />
        </View>
      </FormSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 8, gap: 20 },
  segmented: { marginHorizontal: 16 },
  ticket: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, minHeight: 60 },
  ticketCopy: { flex: 1, gap: 4 },
  ticketMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  vazio: { paddingHorizontal: 16, paddingVertical: 14 },
  form: { gap: 18 },
  description: { minHeight: 150, paddingTop: 12, textAlignVertical: 'top' },
});
