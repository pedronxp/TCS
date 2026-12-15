import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../utils/supabase';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { AppHeader, Badge, Button, Card, FormField, InsetGroup, InsetRow, SectionHeader, StateBanner } from '../../components/ui';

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

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={{ paddingTop: insets.top }}>
        <AppHeader title="Suporte" subtitle="Atendimento técnico e operacional" onBack={() => router.back()} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={carregando} onRefresh={() => void carregarTickets()} tintColor={theme.primary} />}
      >
        {tickets.length > 0 && (
          <InsetGroup header="Meus chamados" style={styles.group}>
            {tickets.map(t => (
              <InsetRow
                key={t.id}
                title={t.subject}
                subtitle={`${t.public_code ?? '—'} · ${new Date(t.updated_at).toLocaleDateString('pt-BR')}`}
                trailing={<Badge label={STATUS_LABEL[t.status] ?? t.status} variant={STATUS_VARIANT[t.status] ?? 'neutral'} size="sm" />}
                chevron
                accessibilityHint="Abre o chamado"
                onPress={() => router.push({ pathname: '/(panel)/suporte/[id]', params: { id: t.id } })}
              />
            ))}
          </InsetGroup>
        )}

        <SectionHeader title="Como podemos ajudar?" subtitle="Envie o contexto do problema para facilitar a análise da equipe." />

        <StateBanner
          title="Inclua detalhes úteis"
          description="Informe a tela, o que você tentou fazer e a mensagem apresentada. Não envie senhas nem códigos de acesso."
        />

        <Card style={styles.formCard}>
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
          <Button
            label="Abrir chamado"
            onPress={() => void submit()}
            loading={busy}
            fullWidth
            size="lg"
            iconLeft={<Feather name="send" size={18} color={theme.onPrimary} />}
          />
        </Card>

        <View style={[styles.protocolNote, { borderColor: theme.border }]}>
          <Feather name="file-text" size={18} color={theme.primary} />
          <Text style={[styles.protocolText, { color: theme.textSecondary }]}>Após o envio, você receberá um protocolo para acompanhar o atendimento.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  group: { marginHorizontal: 0 },
  formCard: { gap: 18 },
  container: { flex: 1 },
  content: { padding: 20, gap: 16 },
  description: { minHeight: 150, paddingTop: 12, textAlignVertical: 'top' },
  protocolNote: { borderTopWidth: 1, paddingTop: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  protocolText: { flex: 1, fontSize: 12, lineHeight: 18 },
});
