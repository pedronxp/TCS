import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { cleanOldUpdates, downloadUpdate, installUpdate, isUpdateDownloaded, type DownloadProgress, type UpdateDownload } from '../services/AppUpdateInstaller';
import { checkAndroidAppUpdate, getInstalledAppVersion, hasAvailableUpdate, shouldForceUpdate } from '../utils/appUpdate';
import type { AppUpdateConfig, AppUpdateDecision } from '../utils/appUpdate';
import { logger } from '../utils/logger';
import { useConnectivity } from './ConnectivityContext';

const UPDATE_CACHE_KEY = '@app_update_config_android_v1';
const DISMISSED_KEY = '@app_update_dismissed_code';
const UPDATE_CHECK_TIMEOUT_MS = 6000;
/** Sem receber nada por este tempo, a tela avisa que o download parou e oferece outras saídas. */
const STALLED_MS = 10_000;
/** Download lento: pela média desta janela, faltariam mais que SLOW_REMAINING_MS para terminar. */
const SLOW_WINDOW_MS = 20_000;
const SLOW_REMAINING_MS = 5 * 60_000;
/** Para cancelar valer como sinal ruim, é preciso ter esperado um pouco. */
const MIN_SAMPLE_MS = 3_000;
/** Tamanho aproximado do APK, usado só quando ninguém informou o tamanho. */
const ASSUMED_APK_BYTES = 100_000_000;
/** Nova consulta enquanto o servidor não responde. */
const RETRY_MS = 60_000;
/** Nova consulta quando o servidor responde, mas a pessoa seguiu porque o download não desce. */
const CONTINUING_RETRY_MS = 5 * 60_000;

/** notInstalled: o arquivo está pronto, mas o instalador não abriu ou voltou sem instalar. */
export type AppUpdatePhase = 'idle' | 'downloading' | 'ready' | 'downloadError' | 'notInstalled';

export type DownloadPace = 'ok' | 'slow' | 'stalled';

/** O download em andamento, a versão a que ele pertence e a janela em que o ritmo é medido. */
interface DownloadJob {
  versionCode: number;
  cancelled: boolean;
  task: UpdateDownload | null;
  received: number;
  total: number;
  windowStart: number;
  windowReceived: number;
}

export interface AppUpdateContextValue {
  /** Falso até a primeira consulta terminar. */
  checked: boolean;
  checking: boolean;
  decision: AppUpdateDecision | null;
  /** A regra veio do aparelho porque o servidor não respondeu. */
  fromCache: boolean;
  /** Há versão nova e um APK para baixar. */
  available: boolean;
  bannerVisible: boolean;
  phase: AppUpdatePhase;
  progress: DownloadProgress;
  /** 'slow': levaria minutos demais; 'stalled': está aberto, mas não chega nada. */
  pace: DownloadPace;
  /** A pessoa cancelou o último download; 'weak' quando ele estava lento ou parado. */
  cancelled: 'ok' | 'weak' | null;
  /** A pessoa escolheu seguir sem atualizar agora. Vale até a próxima consulta ao servidor que der certo. */
  continuingOffline: boolean;
  sheetOpen: boolean;
  check: () => Promise<void>;
  download: () => Promise<void>;
  cancelDownload: () => void;
  install: () => Promise<void>;
  openInBrowser: () => Promise<void>;
  dismissBanner: () => void;
  continueOffline: () => void;
  openSheet: () => void;
  closeSheet: () => void;
}

const AppUpdateContext = createContext<AppUpdateContextValue | null>(null);
const NO_PROGRESS: DownloadProgress = { received: 0, total: 0 };

export function AppUpdateProvider({ children }: { children: React.ReactNode }) {
  const supported = Platform.OS === 'android';
  const { isOnlineReal } = useConnectivity();
  const [checked, setChecked] = useState(!supported);
  const [checking, setChecking] = useState(false);
  const [decision, setDecision] = useState<AppUpdateDecision | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [dismissedCode, setDismissedCode] = useState<number | null>(null);
  const [phase, setPhase] = useState<AppUpdatePhase>('idle');
  const [progress, setProgress] = useState<DownloadProgress>(NO_PROGRESS);
  const [continuingOffline, setContinuingOffline] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const checkingRef = useRef(false);
  const [pace, setPace] = useState<DownloadPace>('ok');
  const [cancelled, setCancelled] = useState<'ok' | 'weak' | null>(null);
  const stallTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(stallTimer.current), []);
  const downloadRef = useRef<DownloadJob | null>(null);
  /** Limpeza do cache em andamento: o download espera por ela, e ela não começa com download ativo. */
  const cleanupRef = useRef<Promise<void>>(Promise.resolve());
  const targetRef = useRef<number | null>(null);

  const config = decision?.config ?? null;
  const targetCode = config?.latestVersionCode ?? null;
  const expectedBytes = config?.apkSizeBytes ?? null;
  const available = Boolean(decision?.hasUpdate && config?.apkUrl);
  targetRef.current = available ? targetCode : null;

  const check = useCallback(async () => {
    if (!supported || checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    try {
      const next = await withTimeout(checkAndroidAppUpdate(), UPDATE_CHECK_TIMEOUT_MS);
      // Erro de rede lança; config nula significa regra retirada no servidor.
      setDecision(next);
      setFromCache(false);
      setContinuingOffline(false);
      await (next.config
        ? AsyncStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(next.config))
        : AsyncStorage.removeItem(UPDATE_CACHE_KEY)
      ).catch(error => logger.warn('system', 'Regra de atualização não foi salva no aparelho', { erro: String(error) }));
    } catch {
      const cached = await readCachedDecision();
      setDecision(previous => cached ?? previous);
      setFromCache(true);
    } finally {
      checkingRef.current = false;
      setChecking(false);
      setChecked(true);
    }
  }, [supported]);

  useEffect(() => {
    if (!supported) return;
    AsyncStorage.getItem(DISMISSED_KEY).then(value => setDismissedCode(value ? Number(value) : null)).catch(() => null);
    void check();
    let previous: string | null | undefined = AppState.currentState;
    const sub = AppState.addEventListener('change', next => {
      if ((previous === 'background' || previous === 'inactive') && next === 'active') void check();
      previous = next;
    });
    return () => sub.remove();
  }, [check, supported]);

  // O toque na notificação abre a folha, com o app aberto, em segundo plano ou fechado.
  useEffect(() => {
    if (!supported) return;
    const handle = (response: Notifications.NotificationResponse | null) => {
      if (response?.notification.request.content.data?.tipo !== 'app_update') return;
      setSheetOpen(true);
      void check();
      Notifications.clearLastNotificationResponse();
    };
    try {
      handle(Notifications.getLastNotificationResponse());
    } catch (error) {
      logger.warn('notifications', 'Não foi possível ler a notificação que abriu o app', { erro: String(error) });
    }
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, [check, supported]);

  // A conexão voltou: consulta de novo. O estado inicial não conta, já há uma consulta na abertura.
  const wasOnline = useRef(isOnlineReal);
  useEffect(() => {
    if (isOnlineReal && !wasOnline.current) void check();
    wasOnline.current = isOnlineReal;
  }, [check, isOnlineReal]);

  // O teste de conexão pode falhar na volta da rede e não se repetir: a consulta se repete sozinha.
  useEffect(() => {
    if (!supported || !(fromCache || continuingOffline)) return;
    const timer = setInterval(() => void check(), fromCache ? RETRY_MS : CONTINUING_RETRY_MS);
    return () => clearInterval(timer);
  }, [check, continuingOffline, fromCache, supported]);

  // Reaproveita um APK já baixado desta versão e apaga os antigos.
  useEffect(() => {
    if (!supported || !checked) return;
    const keep = available ? targetCode : null;
    const job = downloadRef.current;
    if (job) {
      // Saiu outra versão durante o download: este arquivo não serve mais.
      if (job.versionCode !== keep) cancelJob(job);
      return;
    }
    let active = true;
    cleanupRef.current = cleanupRef.current.then(async () => {
      if (!active || downloadRef.current) return;
      try {
        const ready = keep !== null && await isUpdateDownloaded(keep, expectedBytes);
        if (active && !downloadRef.current) setPhase(ready ? 'ready' : 'idle');
        // O download que começar agora espera esta limpeza terminar.
        await cleanOldUpdates(ready ? keep : null);
      } catch (error) {
        logger.warn('system', 'Não foi possível conferir o APK baixado', { erro: String(error) });
      }
    });
    return () => { active = false; };
  }, [available, checked, expectedBytes, supported, targetCode]);

  const download = useCallback(async () => {
    if (!config?.apkUrl || downloadRef.current) return;
    const { apkUrl, latestVersionCode: versionCode, apkSizeBytes } = config;
    const job: DownloadJob = {
      versionCode, cancelled: false, task: null, received: 0, total: apkSizeBytes ?? 0, windowStart: Date.now(), windowReceived: 0,
    };
    downloadRef.current = job;
    setPhase('downloading');
    setCancelled(null);
    setProgress({ received: 0, total: apkSizeBytes ?? 0 });
    let lastStep = -1;
    let slow = false;
    const arrived = () => {
      clearTimeout(stallTimer.current);
      setPace(slow ? 'slow' : 'ok');
      stallTimer.current = setTimeout(() => setPace('stalled'), STALLED_MS);
    };
    const onProgress = (next: DownloadProgress) => {
      job.received = next.received;
      job.total = next.total;
      if (Date.now() - job.windowStart >= SLOW_WINDOW_MS) {
        slow = isTooSlow(job);
        job.windowStart = Date.now();
        job.windowReceived = next.received;
      }
      arrived();
      // O sistema avisa a cada bloco; a tela só precisa mudar a cada 1% (ou 1 MB, sem tamanho conhecido).
      const step = next.total > 0 ? Math.floor((next.received / next.total) * 100) : Math.floor(next.received / 1_000_000);
      if (step === lastStep) return;
      lastStep = step;
      setProgress(next);
    };
    arrived();
    try {
      await cleanupRef.current;
      if (!job.cancelled) job.task = downloadUpdate(apkUrl, versionCode, apkSizeBytes, onProgress);
      const done = await job.task?.finished;
      // Pronto só se ainda for a versão oferecida.
      // Cancelar um "Baixar de novo" não joga fora o arquivo que já estava completo.
      const ready = targetRef.current === versionCode && (done || await isUpdateDownloaded(versionCode, apkSizeBytes));
      setPhase(ready ? 'ready' : 'idle');
    } catch (error) {
      logger.warn('system', 'Falha ao baixar a atualização', { erro: String(error) });
      setPhase(targetRef.current === versionCode ? 'downloadError' : 'idle');
    } finally {
      clearTimeout(stallTimer.current);
      setPace('ok');
      downloadRef.current = null;
    }
  }, [config]);

  const cancelDownload = useCallback(() => {
    const job = downloadRef.current;
    if (!job) return;
    const weak = pace !== 'ok' || (Date.now() - job.windowStart >= MIN_SAMPLE_MS && isTooSlow(job));
    setCancelled(weak ? 'weak' : 'ok');
    cancelJob(job);
  }, [pace]);

  const install = useCallback(async () => {
    if (targetCode === null) return;
    try {
      if (!(await isUpdateDownloaded(targetCode, expectedBytes))) {
        // O Android pode limpar o cache: o arquivo precisa ser baixado de novo.
        setPhase('idle');
        return;
      }
      await installUpdate(targetCode);
    } catch (error) {
      logger.warn('system', 'Não foi possível abrir o instalador', { erro: String(error) });
    }
    // Instalar encerra o app. Se ele continua aberto, a versão não mudou: faltou espaço, permissão ou o arquivo está ruim.
    if (!downloadRef.current && targetRef.current === targetCode) setPhase('notInstalled');
  }, [expectedBytes, targetCode]);

  const openInBrowser = useCallback(async () => {
    if (config?.apkUrl) await Linking.openURL(config.apkUrl).catch(() => null);
  }, [config]);

  const dismissBanner = useCallback(() => {
    if (targetCode === null) return;
    setDismissedCode(targetCode);
    AsyncStorage.setItem(DISMISSED_KEY, String(targetCode)).catch(() => null);
  }, [targetCode]);

  const continueOffline = useCallback(() => {
    setSheetOpen(false);
    setCancelled(null);
    setContinuingOffline(true);
  }, []);
  const openSheet = useCallback(() => setSheetOpen(true), []);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  const value = useMemo<AppUpdateContextValue>(() => ({
    checked, checking, decision, fromCache, available, phase, progress, pace, cancelled, continuingOffline, sheetOpen,
    bannerVisible: available && (phase !== 'idle' || dismissedCode !== targetCode),
    check, download, cancelDownload, install, openInBrowser, dismissBanner, continueOffline, openSheet, closeSheet,
  }), [checked, checking, decision, fromCache, available, phase, progress, pace, cancelled, continuingOffline, sheetOpen, dismissedCode, targetCode,
    check, download, cancelDownload, install, openInBrowser, dismissBanner, continueOffline, openSheet, closeSheet]);

  return <AppUpdateContext.Provider value={value}>{children}</AppUpdateContext.Provider>;
}

/** Nulo fora do provedor (telas abertas isoladas em teste). */
export function useAppUpdate(): AppUpdateContextValue | null {
  return useContext(AppUpdateContext);
}

function isTooSlow({ received, total, windowStart, windowReceived }: DownloadJob): boolean {
  const arrived = received - windowReceived;
  const missing = (total || ASSUMED_APK_BYTES) - received;
  return arrived <= 0 || (missing / arrived) * (Date.now() - windowStart) > SLOW_REMAINING_MS;
}

function cancelJob(job: DownloadJob) {
  job.cancelled = true;
  job.task?.cancel();
}

async function readCachedDecision(): Promise<AppUpdateDecision | null> {
  try {
    const raw = await AsyncStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const config = JSON.parse(raw) as AppUpdateConfig;
    const installed = getInstalledAppVersion();
    return {
      installed,
      config,
      mustUpdate: shouldForceUpdate(installed.versionCode, config),
      hasUpdate: hasAvailableUpdate(installed.versionCode, config),
    };
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('update_check_timeout')), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
