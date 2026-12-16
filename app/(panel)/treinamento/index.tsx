import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../../../context/ThemeContext';
import { useTraining } from '../../../context/TrainingContext';
import { useAuth } from '../../../context/AuthContext';
import { getTrainingVistoriasByAgente, VistoriaLocal } from '../../../utils/database';
import { claimPublicPreviewAttempt, getPublicPreviewAccess, PublicPreviewAccess } from '../../../services/PreviewAccessService';
import { AppHeader, Badge, Button, EmptyState, IconTile, InsetGroup, InsetRow, MetricCard, RISK_LABELS, RiskBadge, type RiskCode } from '../../../components/ui';
import { Spacing } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';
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

  const preview = session.mode === 'preview';
  const restantes = previewAccess?.remaining ?? Math.max(0, 2 - history.length);
  const hora = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}>
        <AppHeader
          title="Treinamento"
          large
          subtitle={preview ? 'Demonstração · dados só neste aparelho' : [session.className, session.participantName].filter(Boolean).join(' · ')}
          actionIcon="log-out"
          actionLabel={preview ? 'Sair da demonstração' : 'Sair do treinamento'}
          onAction={sair}
        />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: Spacing[4] }]}>
        <View style={styles.selo}>
          <Badge label={preview ? 'Demonstração' : 'Modo treinamento'} variant="warning" size="sm" />
        </View>

        <InsetGroup>
          <View style={styles.aula}>
            <IconTile icon={preview ? 'play' : 'clock'} color={preview ? 'blue' : 'green'} size={36} />
            <View style={styles.aulaCopy}>
              <Text style={[TextStyles.body, { color: theme.text }]}>{preview ? 'Demonstração do TCS' : 'Aula ativa'}</Text>
              <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>
                {preview
                  ? `Restam ${restantes} de 2 · nada vai para a operação oficial`
                  : `Acesso até ${expira} · dados só neste aparelho`}
              </Text>
            </View>
          </View>
        </InsetGroup>

        {!preview ? (
          <View>
            <Text accessibilityRole="header" style={[TextStyles.title3, styles.secao, { color: theme.text }]}>Turma</Text>
            <InsetGroup>
              <View style={styles.turma}>
                <View style={styles.anel}>
                  {/* Anel com arco proporcional à ocupação da turma. */}
                  <Svg width={64} height={64} viewBox="0 0 64 64" style={StyleSheet.absoluteFill}>
                    <Circle cx={32} cy={32} r={28} stroke={theme.divider} strokeWidth={6} fill="none" />
                    {progress > 0 ? (
                      <Circle
                        cx={32}
                        cy={32}
                        r={28}
                        stroke={theme.success}
                        strokeWidth={6}
                        fill="none"
                        strokeLinecap="round"
                        strokeDasharray={`${(2 * Math.PI * 28 * progress) / 100} ${2 * Math.PI * 28}`}
                        transform="rotate(-90 32 32)"
                      />
                    ) : null}
                  </Svg>
                  <Text style={[TextStyles.subhead, styles.forte, { color: theme.text }]}>{`${Math.round(progress)}%`}</Text>
                </View>
                <View style={styles.turmaCopy}>
                  <Text style={[TextStyles.body, { color: theme.text }]}>
                    <Text style={[TextStyles.title3, styles.forte]}>{alunosConectados}</Text>{` de ${totalAlunos} conectados`}
                  </Text>
                  <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>Capacidade definida pelo instrutor</Text>
                </View>
              </View>
            </InsetGroup>
          </View>
        ) : null}

        <View style={styles.statsGrid}>
          <MetricCard value={history.length} unit="locais" label="Vistorias" icon="clipboard" tone="primary" style={styles.metricCard} />
          <MetricCard value={highRiskCount} unit="médio ou alto" label="R3 / R4" icon="alert-triangle" tone="purple" style={styles.metricCard} />
        </View>

        {history.length === 0 ? (
          <EmptyState
            icon="clipboard"
            title="Nenhuma vistoria local"
            description="As vistorias feitas no treinamento aparecem aqui."
          />
        ) : (
          <InsetGroup
            header={`Histórico local · ${history.length}`}
            footer="Vistorias de treinamento. Ficam neste aparelho e não entram na operação oficial."
            separatorInset={64}
          >
            {history.map(item => {
              const codigo = /^r[1-4]$/i.test(item.nivel_risco || '') ? String(item.nivel_risco).toUpperCase() as RiskCode : null;
              const endereco = [item.endereco_rua, item.endereco_numero].filter(Boolean).join(', ') || 'Endereço não informado';
              return (
                <InsetRow
                  key={item.id}
                  title={endereco}
                  subtitle={[codigo ? RISK_LABELS[codigo] : null, `${item.pontuacao_total ?? 0} pts`, hora(item.data_vistoria)].filter(Boolean).join(' · ')}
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

      {/* Ação principal fixa acima da barra de abas, como na prancha. */}
      <View style={[styles.rodape, { paddingBottom: bottomPad, backgroundColor: theme.background, borderTopColor: theme.divider }]}>
        <Button
          label="Nova vistoria"
          size="lg"
          fullWidth
          loading={startingInspection}
          disabled={startingInspection}
          onPress={() => void iniciarVistoria()}
          iconLeft={<Feather name="plus-circle" size={18} color={theme.onPrimary} />}
        />
        <Text style={[TextStyles.footnote, styles.centro, { color: theme.textSecondary }]}>
          {preview ? 'Conheça o fluxo completo de demonstração' : 'Fluxo completo com os formulários da turma'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingTop: Spacing[1], gap: Spacing[5] },
  selo: { flexDirection: 'row', paddingHorizontal: 20 },
  aula: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  aulaCopy: { flex: 1, gap: 2 },
  secao: { paddingHorizontal: 20, marginBottom: Spacing[2] },
  forte: { fontWeight: '600' },
  turma: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16 },
  anel: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  turmaCopy: { flex: 1, gap: 4 },
  statsGrid: { flexDirection: 'row', gap: 10, marginHorizontal: 16 },
  metricCard: { flex: 1 },
  rodape: { paddingHorizontal: 16, paddingTop: 12, gap: 6, borderTopWidth: StyleSheet.hairlineWidth },
  centro: { textAlign: 'center' },
});
