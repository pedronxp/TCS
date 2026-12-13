import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { useTraining } from '../../../context/TrainingContext';
import { useAuth } from '../../../context/AuthContext';
import { getTrainingVistoriasByAgente, VistoriaLocal } from '../../../utils/database';
import { claimPublicPreviewAttempt, getPublicPreviewAccess, PublicPreviewAccess } from '../../../services/PreviewAccessService';
import { AppHeader, Card, EmptyState, IconTile, InsetGroup, InsetRow, MetricCard, RISK_LABELS, RiskBadge, StateBanner, type RiskCode } from '../../../components/ui';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';

export default function TrainingDashboardScreen() {
  const { theme } = useTheme();
  const { session: authSession } = useAuth();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { session, trainingProfile, exit, isExpired, revalidate } = useTraining();
  const [history, setHistory] = useState<VistoriaLocal[]>([]);
  const [previewAccess, setPreviewAccess] = useState<PublicPreviewAccess | null>(null);
  const [startingInspection, setStartingInspection] = useState(false);
  const startingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkingSessionRef = useRef(false);

  useEffect(() => () => {
    if (startingTimerRef.current) clearTimeout(startingTimerRef.current);
  }, []);

  const loadHistory = useCallback(() => {
    if (!trainingProfile) return;
    setHistory(getTrainingVistoriasByAgente(trainingProfile.uid));
  }, [trainingProfile?.uid]);

  const entryRoute = session?.mode === 'preview'
    ? '/(auth)/preview'
    : authSession
      ? '/(panel)/treinamento/acesso'
      : '/(auth)/treinamento';

  useFocusEffect(useCallback(() => {
    let alive = true;

    const checkSession = async () => {
      if (checkingSessionRef.current) return;
      if (!session || !trainingProfile || isExpired()) {
        await exit();
        if (alive) router.replace(entryRoute as any);
        return;
      }

      checkingSessionRef.current = true;
      try {
        loadHistory();
        const ok = await revalidate();
        if (!ok) {
          if (alive) router.replace(entryRoute as any);
          return;
        }

        if (alive) {
          loadHistory();
          if (session.mode === 'preview') {
            void getPublicPreviewAccess(session.deviceId).then(setPreviewAccess).catch(() => null);
          }
        }
      } finally {
        checkingSessionRef.current = false;
      }
    };

    void checkSession();
    return () => { alive = false; };
  }, [session?.participantId, session?.mode, session?.deviceId, trainingProfile?.uid, loadHistory, revalidate, exit, isExpired, entryRoute]));

  const sair = () => {
    Alert.alert(
      session?.mode === 'preview' ? 'Sair do preview?' : 'Sair do treinamento?',
      session?.mode === 'preview'
        ? 'Você voltará à apresentação do TCS. As demonstrações permanecem somente neste aparelho.'
        : 'O acesso da turma será encerrado neste aparelho. As vistorias locais continuam salvas no histórico local enquanto o app mantiver os dados.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Sair', style: 'destructive', onPress: () => exit().finally(() => router.replace('/(auth)')) },
      ],
    );
  };

  const iniciarVistoria = async () => {
    if (startingInspection) return;
    if (!session || !trainingProfile || isExpired()) {
      void exit().finally(() => router.replace(entryRoute as any));
      return;
    }
    setStartingInspection(true);
    if (session.mode === 'preview') {
      try {
        const access = await claimPublicPreviewAttempt(session.deviceId);
        setPreviewAccess(access);
        if (!access.allowed) {
          Alert.alert('Preview concluído', 'O limite de 2 vistorias de demonstração já foi utilizado nesta rede ou aparelho.');
          setStartingInspection(false);
          return;
        }
      } catch {
        Alert.alert('Preview indisponível', 'Não foi possível validar a demonstração agora. Verifique a conexão e tente novamente.');
        setStartingInspection(false);
        return;
      }
    }
    router.push({
      pathname: '/(panel)/inspecoes/dados-iniciais',
      params: { treinamento: '1' },
    });
    if (startingTimerRef.current) clearTimeout(startingTimerRef.current);
    startingTimerRef.current = setTimeout(() => setStartingInspection(false), 1000);
    void revalidate().then(ok => {
      if (!ok) {
        return exit().finally(() => router.replace(entryRoute as any));
      }
      return undefined;
    });
  };

  const expira = session?.endsAt
    ? new Date(session.endsAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '--';
  const totalAlunos = session?.participantLimit || 1;
  const alunosConectados = session?.participantCount || 0;
  const progress = Math.min(100, Math.max(0, (alunosConectados / totalAlunos) * 100));
  const highRiskCount = history.filter(item => item.nivel_risco === 'r3' || item.nivel_risco === 'r4').length;

  if (!session || !trainingProfile) {
    return <View style={[styles.container, { backgroundColor: theme.background }]} />;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title={`Olá, ${session.participantName.split(' ')[0]}`}
          subtitle={session.mode === 'preview' ? 'Demonstração segura · dados locais' : `${session.className} · modo treinamento`}
          actionIcon="log-out"
          actionLabel={session.mode === 'preview' ? 'Sair do preview' : 'Sair do treinamento'}
          onAction={sair}
        />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]}>
        <StateBanner
          variant={session.mode === 'preview' ? 'info' : 'success'}
          title={session.mode === 'preview' ? 'Preview do TCS' : 'Aula ativa'}
          description={session.mode === 'preview'
            ? `${previewAccess?.remaining ?? Math.max(0, 2 - history.length)} tentativa(s) disponível(is). Nada será enviado à operação oficial.`
            : `Acesso disponível até ${expira}. Os dados permanecem somente neste aparelho.`}
        />

        {session.mode === 'training' && <Card>
          <View style={styles.statusHeader}>
            <View style={[styles.statusIcon, { backgroundColor: theme.successLight }]}>
              <Feather name="users" size={18} color={theme.success} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.statusTitle, { color: theme.text }]}>Participação da turma</Text>
              <Text style={[styles.statusSubtitle, { color: theme.textSecondary }]}>{alunosConectados} de {totalAlunos} participantes conectados</Text>
            </View>
          </View>
          <View style={[styles.progressBar, { backgroundColor: theme.cardBorder }]}>
            <View style={[styles.progressValue, { width: `${progress}%`, backgroundColor: theme.success }]} />
          </View>
          <View style={styles.statusMeta}>
            <Text style={[styles.metaText, { color: theme.textSecondary }]}>{Math.round(progress)}% da capacidade</Text>
            <Text style={[styles.metaText, { color: theme.success }]}>Dados locais</Text>
          </View>
        </Card>}

        <View style={styles.statsGrid}>
          <MetricCard value={history.length} label="Vistorias locais" tone="primary" style={styles.metricCard} />
          <MetricCard value={highRiskCount} label="Riscos R3/R4" tone="danger" style={styles.metricCard} />
        </View>

        <InsetGroup separatorInset={70} style={styles.group}>
          <InsetRow
            title="Nova Vistoria"
            subtitle={session.mode === 'preview' ? 'Conheça o fluxo completo de demonstração' : 'Fluxo completo com os formulários da turma'}
            leading={<IconTile icon="plus" size={42} />}
            chevron
            disabled={startingInspection}
            onPress={() => void iniciarVistoria()}
          />
        </InsetGroup>

        {history.length === 0 ? (
          <EmptyState
            icon="clipboard"
            title="Nenhuma vistoria local"
            description="As vistorias feitas no treinamento aparecerão aqui."
          />
        ) : (
          <InsetGroup header="Histórico local" separatorInset={64} style={styles.group}>
            {history.map(item => {
              const codigo = /^r[1-4]$/i.test(item.nivel_risco || '') ? String(item.nivel_risco).toUpperCase() as RiskCode : null;
              const endereco = [item.endereco_rua, item.endereco_numero].filter(Boolean).join(', ') || 'Endereço não informado';
              return (
                <InsetRow
                  key={item.id}
                  title={endereco}
                  subtitle={`${codigo ? `${RISK_LABELS[codigo]} · ` : ''}${item.pontuacao_total} pts · ${new Date(item.data_vistoria).toLocaleDateString('pt-BR')}`}
                  leading={codigo ? <RiskBadge code={codigo} /> : <IconTile icon="clipboard" color="gray" size={36} />}
                  onPress={() => router.push({
                    pathname: '/(panel)/inspecoes/resultado',
                    params: {
                      id: item.id,
                      nivelRisco: item.nivel_risco,
                      pontuacao: String(item.pontuacao_total ?? 0),
                      municipio: item.municipio,
                      treinamento: '1',
                    },
                  })}
                />
              );
            })}
          </InsetGroup>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginHorizontal: 0 },
  container: { flex: 1 },
  scroll: { padding: 20, gap: 14 },
  statusHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  statusIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTitle: { fontSize: 16, fontWeight: '900' },
  statusSubtitle: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  progressBar: { height: 7, borderRadius: 999, overflow: 'hidden' },
  progressValue: { height: 7, borderRadius: 999 },
  statusMeta: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 9 },
  metaText: { fontSize: 11, fontWeight: '800' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { flexGrow: 1, flexBasis: '46%' },
});
