import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { canCoordinateOrganization } from '../../utils/subscription';
import { supabase } from '../../utils/supabase';
import { AppHeader, Badge, EmptyState, IconTile, InsetGroup, InsetRow, LoadingState } from '../../components/ui';
import { TextStyles } from '../../constants/Typography';
import { Spacing } from '../../constants/Spacing';

interface OrganizationMember {
  id: string;
  user_id: string;
  role: string;
  status: string;
  joined_at?: string | null;
}

interface ActiveSession {
  id: string;
  user_id: string;
  device_name?: string | null;
  platform?: string | null;
  status: string;
  last_heartbeat_at: string;
}

const capitalizar = (texto: string) => texto.replace(/(^|\s)\S/g, letra => letra.toUpperCase());

const PAPEL: Record<string, string> = {
  agent: 'Agente', supervisor: 'Supervisor', admin: 'Administrador', qe: 'Qualidade (QE)', owner: 'Responsável',
};
const SITUACAO: Record<string, string> = { active: 'Ativo', invited: 'Convite pendente', pending: 'Pendente', suspended: 'Suspenso', inactive: 'Inativo' };
const PLATAFORMA: Record<string, string> = { ios: 'iOS', android: 'Android', web: 'Web' };

function valida(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
const mesAno = (iso?: string | null) => valida(iso)?.toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' }) ?? null;
const dataHora = (iso?: string | null) => {
  const d = valida(iso);
  return d ? `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : null;
};

export default function CoordenacaoScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { context } = useSubscription();
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const allowed = canCoordinateOrganization(context?.membership?.role);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [{ data: memberData }, { data: sessionData }] = await Promise.all([
        supabase.from('organization_members').select('id,user_id,role,status,joined_at').order('created_at'),
        supabase.from('active_sessions').select('id,user_id,device_name,platform,status,last_heartbeat_at').eq('status', 'active').order('last_heartbeat_at', { ascending: false }),
      ]);
      setMembers((memberData || []) as OrganizationMember[]);
      setSessions((sessionData || []) as ActiveSession[]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  const createInvite = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('create_organization_invite', {
      p_role: 'agent',
      p_email: email.trim() || null,
      p_expires_in_hours: 72,
    });
    setBusy(false);
    if (error || !data?.allowed) {
      Alert.alert('Convite não criado', error?.message || data?.reason || 'Verifique vagas e assinatura.');
      return;
    }
    await Clipboard.setStringAsync(data.token);
    setEmail('');
    Alert.alert('Convite criado', `Código ${data.token} copiado. Ele expira em 72 horas.`);
    load();
  };

  const endSession = (id: string) => Alert.alert(
    'Encerrar sessão?',
    'O aparelho perderá o acesso assim que validar a sessão novamente.',
    [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Encerrar',
        style: 'destructive',
        onPress: async () => {
          await supabase.rpc('end_active_session', { p_session_id: id, p_reason: 'municipal_coordinator' });
          load();
        },
      },
    ],
  );

  if (!allowed) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <EmptyState
          icon="lock"
          title="Acesso restrito"
          description="Este módulo está disponível para responsáveis pela coordenação municipal."
          actionLabel="Voltar"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  if (loading) {
    return <View style={[styles.container, { backgroundColor: theme.background }]}><LoadingState message="Carregando coordenação..." /></View>;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Coordenação"
        subtitle={`${members.length} membro${members.length === 1 ? '' : 's'} · ${sessions.length} sess${sessions.length === 1 ? 'ão ativa' : 'ões ativas'}`}
        onBack={() => router.back()}
        backLabel="Mais"
        large
        style={{ paddingTop: insets.top }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={theme.primary} />}
      >
        <InsetGroup
          header="Convidar agente"
          footer="Sem e-mail, compartilhe o código manualmente. O convite vale por 72 horas e respeita as vagas do plano. Sessões encerradas perdem o acesso na próxima validação."
        >
          <View style={styles.emailRow}>
            <Text style={[TextStyles.body, styles.emailLabel, { color: theme.text }]}>E-mail</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Opcional"
              placeholderTextColor={theme.textTertiary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              accessibilityLabel="E-mail do agente (opcional)"
              style={[TextStyles.body, styles.emailInput, { color: theme.text }]}
            />
          </View>
          <InsetRow
            title={busy ? 'Criando convite…' : 'Criar e copiar convite'}
            tone="action"
            chevron={false}
            disabled={busy}
            onPress={createInvite}
          />
        </InsetGroup>

        <InsetGroup header={`Equipe · ${members.length}`} separatorInset={58}>
          {members.length === 0 ? (
            <EmptyState icon="users" title="Equipe vazia" description="Crie um convite para adicionar o primeiro agente." />
          ) : members.map((member) => {
            const ativo = member.status === 'active';
            const desde = mesAno(member.joined_at);
            return (
              <InsetRow
                key={member.id}
                title={PAPEL[member.role] ?? capitalizar(member.role)}
                subtitle={desde ? `Desde ${desde}` : undefined}
                leading={<IconTile icon="user" color="indigo" />}
                trailing={<Badge label={SITUACAO[member.status] ?? member.status} variant={ativo ? 'success' : 'warning'} size="sm" />}
              />
            );
          })}
        </InsetGroup>

        <InsetGroup
          header={`Sessões ativas · ${sessions.length}`}
          footer="Vistorias ainda não enviadas continuam guardadas no aparelho."
          separatorInset={58}
        >
          {sessions.length === 0 ? (
            <EmptyState icon="smartphone" title="Nenhuma sessão ativa" description="Os aparelhos autorizados aparecerão aqui." />
          ) : sessions.map((session) => (
            <InsetRow
              key={session.id}
              title={session.device_name || PLATAFORMA[session.platform ?? ''] || 'Aparelho'}
              subtitle={[PLATAFORMA[session.platform ?? ''] ?? null, dataHora(session.last_heartbeat_at)].filter(Boolean).join(' · ')}
              leading={<IconTile icon="smartphone" color="gray" />}
              trailing={(
                <Pressable
                  onPress={() => endSession(session.id)}
                  style={({ pressed }) => [styles.endButton, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Encerrar sessão ${session.device_name || ''}`.trim()}
                >
                  <Text style={[TextStyles.body, { color: theme.errorText }]}>Encerrar</Text>
                </Pressable>
              )}
            />
          ))}
        </InsetGroup>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: Spacing[2], paddingBottom: Spacing[8], gap: Spacing[5] },
  emailRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 16, gap: 12 },
  emailLabel: { width: 72 },
  emailInput: { flex: 1, paddingVertical: 10 },
  endButton: { minHeight: 44, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
});
