import { Stack, useRouter, useSegments } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import { supabase } from '../utils/supabase';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { ConnectivityProvider } from '../context/ConnectivityContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { TrainingProvider, useTraining } from '../context/TrainingContext';
import { NotificationProvider, useNotifications } from '../context/NotificationContext';
import { ReportProvider } from '../context/ReportContext';
import { ConnectivityBanner } from '../components/ConnectivityBanner';
import { ForceUpdateGate } from '../components/ForceUpdateGate';
import { AppUpdateProvider } from '../context/AppUpdateContext';
import { AppUpdateSheet } from '../components/update/AppUpdateSheet';
import { PhotoStampHost } from '../components/PhotoStampHost';
import { LogBox } from 'react-native';
import { resolveRootRedirect } from '../utils/rootRouting';
import { SubscriptionProvider } from '../context/SubscriptionContext';
import { DocumentTermsProvider } from '../context/DocumentTermsContext';
import { ToastProvider } from '../components/ui';
import { SessionLifecycle } from '../services/SessionService';
import { OpeningBoot } from '../components/brand';
import {
  completeCustomerAuthCallback,
  markPasswordRecoverySession,
} from '../services/CustomerAuthService';

// Silencia erros internos do Expo Go no Android
LogBox.ignoreLogs(['Unable to activate keep awake']);

// Ping leve ao Supabase no boot — mantém o projeto ativo no plano gratuito
async function pingSupabase() {
  try {
    await supabase.auth.getSession();
  } catch { /* fire-and-forget */ }
}

function RootNavigator() {
  const { isDark } = useTheme();
  const { session, profile, loading } = useAuth();
  const { session: trainingSession, loading: trainingLoading, isTrainingActive, isExpired, exit } = useTraining();
  const { lastResponse } = useNotifications();
  const segments = useSegments();
  const router = useRouter();
  const [appReady, setAppReady] = useState(false);
  // Ref para segments — leitura sempre fresca dentro de efeitos async (sem loop)
  const segmentsRef = useRef(segments);
  const processedAuthCallbacks = useRef(new Set<string>());
  segmentsRef.current = segments;
  const segmentsKey = segments.join('/');

  // Navegação ao tocar em notificação
  useEffect(() => {
    if (!lastResponse) return;
    const data = lastResponse.notification.request.content.data as Record<string, any>;
    const tipo = typeof data?.tipo === 'string' ? data.tipo : '';
    if (tipo === 'atribuicao' || tipo === 'vistoria_salva' || tipo === 'sync' || tipo === 'vistoria_deletada') {
      router.push('/(panel)/inspecoes');
    } else if (tipo === 'qe_resultado') {
      router.push(typeof data.vistoria_id === 'string' ? `/(panel)/inspecoes/${data.vistoria_id}` : '/(panel)/inspecoes');
    } else if (tipo === 'alto_risco' || tipo === 'atribuicao_nova' || tipo === 'documento_gerado') {
      router.push('/(panel)/inspecoes');
    } else if (tipo === 'qe_fila_nova') {
      router.push('/(panel)/qe');
    } else if (tipo === 'suporte_resposta') {
      router.push('/(panel)/suporte');
    } else if (tipo === 'cobranca') {
      router.push('/(panel)/assinatura');
    } else if (tipo === 'inatividade_org' || tipo === 'relatorio_mensal') {
      router.push('/(panel)/dashboard');
    } else if (tipo === 'qe_devolvida' || tipo === 'qe_aprovada') {
      const inner = (data as Record<string, any>)?.payload;
      const vistoriaId = typeof inner?.vistoria_id === 'string' ? inner.vistoria_id : null;
      router.push(vistoriaId ? `/(panel)/inspecoes/${vistoriaId}` : '/(panel)/inspecoes');
    } else if (tipo === 'comunicado' || tipo === 'aviso' || tipo === 'emergencia' || tipo === 'campanha') {
      router.push('/(panel)/avisos');
    } else if (tipo === 'token_gerado' || tipo === 'solicita_tokens' || tipo === 'token_expirando') {
      router.push('/(panel)/admin/tokens');
    }
  }, [lastResponse]);

  // Troca callback PKCE uma vez e mantém recuperação separada do login comum.
  useEffect(() => {
    const handleDeepLink = async (url: string | null) => {
      if (!url || processedAuthCallbacks.current.has(url)) return;
      if (!url.includes('auth/callback') && !url.includes('auth/reset-password')) return;
      processedAuthCallbacks.current.add(url);
      try {
        const result = await completeCustomerAuthCallback(url);
        if (result.recovery && result.session) {
          router.replace('/(auth)/reset-password');
        }
      } catch {
        // Código expirado/reutilizado não cria sessão nem nova identidade.
      }
    };

    Linking.getInitialURL().then(handleDeepLink);
    const sub = Linking.addEventListener('url', (e) => handleDeepLink(e.url));
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, recoverySession) => {
        if (event !== 'PASSWORD_RECOVERY' || !recoverySession) return;
        // Chamadas assíncronas dentro do callback de auth podem bloquear
        // requisições seguintes do Supabase; a recuperação roda fora dele.
        setTimeout(() => {
          if (!active) return;
          void markPasswordRecoverySession(recoverySession)
            .then(() => {
              if (active) router.replace('/(auth)/reset-password');
            })
            .catch(() => {
              // A sessão continua válida e o usuário pode solicitar novo link.
            });
        }, 0);
      },
    );
    return () => {
      active = false;
      sub.remove();
      subscription.unsubscribe();
    };
  }, [router]);

  // Lê o flag de apresentação uma vez no mount e mantém o projeto ativo.
  // Permissões sensíveis são solicitadas apenas no contexto da funcionalidade.
  useEffect(() => {
    pingSupabase();
    AsyncStorage.getItem('@onboarding_done').then(() => {
      setAppReady(true);
    });
  }, []);

  // Roteamento automático — lê AsyncStorage fresco a cada disparo para evitar
  // estado stale do onboardingDone quando o usuário acabou de concluir o onboarding
  useEffect(() => {
    if (loading || trainingLoading || !appReady) return;

    let cancelled = false;
    AsyncStorage.getItem('@onboarding_done').then(val => {
      // Ignore an async routing decision started for a route that is no longer
      // active. This prevents a stale storage read from undoing a newer route.
      if (cancelled) return;
      const done = val === '1';
      const segs = segmentsRef.current;          // sempre atualizado via ref
      const isAuthenticated = !!session && profile?.isApproved === true;
      const hasPendingCustomerSession = !!session && !isAuthenticated;
      const hasExpiredTrainingSession = !!trainingSession && isExpired();
      const hasTrainingSession = !!trainingSession && isTrainingActive && !hasExpiredTrainingSession;
      const redirect = resolveRootRedirect({
        segments: segs as string[],
        onboardingDone: done,
        isAuthenticated,
        hasPendingCustomerSession,
        hasTrainingSession,
        hasExpiredTrainingSession,
        trainingSessionMode: trainingSession?.mode ?? null,
      });

      // Encerra cache local se a sessao de treinamento expirou.
      if (hasExpiredTrainingSession) {
        exit().catch(() => null);
      }

      if (redirect) router.replace(redirect);
    });

    return () => {
      cancelled = true;
    };
  }, [session, profile, loading, trainingLoading, trainingSession, isTrainingActive, appReady, segmentsKey, isExpired, exit]);

  if (loading || trainingLoading || !appReady) {
    return <OpeningBoot />;
  }

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(panel)" />
      </Stack>
      <ConnectivityBanner />
    </>
  );
}

export default function RootLayout() {
  return (
    <ConnectivityProvider>
      <ThemeProvider>
        <AuthProvider>
          <SubscriptionProvider>
            <SessionLifecycle />
            <DocumentTermsProvider>
              <TrainingProvider>
                <ReportProvider>
                  <NotificationProvider>
                    <AppUpdateProvider>
                      <ForceUpdateGate>
                        <ToastProvider>
                          <RootNavigator />
                          <PhotoStampHost />
                          <AppUpdateSheet />
                        </ToastProvider>
                      </ForceUpdateGate>
                    </AppUpdateProvider>
                  </NotificationProvider>
                </ReportProvider>
              </TrainingProvider>
            </DocumentTermsProvider>
          </SubscriptionProvider>
        </AuthProvider>
      </ThemeProvider>
    </ConnectivityProvider>
  );
}
