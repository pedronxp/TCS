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

/** installError: o arquivo está pronto, mas o instalador do Android não abriu. */
export type AppUpdatePhase = 'idle' | 'downloading' | 'ready' | 'downloadError' | 'installError';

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
  /** A pessoa escolheu seguir sem internet, mesmo com atualização obrigatória. Vale até a conexão voltar. */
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
  const downloadRef = useRef<UpdateDownload | null>(null);

  const config = decision?.config ?? null;
  const targetCode = config?.latestVersionCode ?? null;
  const available = Boolean(decision?.hasUpdate && config?.apkUrl);

  const check = useCallback(async () => {
    if (!supported || checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    try {
      const next = await withTimeout(checkAndroidAppUpdate(), UPDATE_CHECK_TIMEOUT_MS);
      // Erro de rede lança; config nula significa regra retirada no servidor.
      if (next.config) await AsyncStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(next.config));
      else await AsyncStorage.removeItem(UPDATE_CACHE_KEY);
      setDecision(next);
      setFromCache(false);
    } catch {
      setDecision(await readCachedDecision());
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

  useEffect(() => {
    if (!isOnlineReal || !continuingOffline) return;
    // A conexão voltou: consulta de novo antes de voltar a bloquear.
    void check().then(() => setContinuingOffline(false));
  }, [check, continuingOffline, isOnlineReal]);

  // Reaproveita um APK já baixado desta versão e apaga os antigos.
  useEffect(() => {
    if (!supported || !checked || downloadRef.current) return;
    let active = true;
    const keep = available ? targetCode : null;
    void (async () => {
      try {
        const ready = keep !== null && await isUpdateDownloaded(keep);
        if (!active || downloadRef.current) return;
        setPhase(ready ? 'ready' : 'idle');
        await cleanOldUpdates(keep);
      } catch (error) {
        logger.warn('system', 'Não foi possível conferir o APK baixado', { erro: String(error) });
      }
    })();
    return () => { active = false; };
  }, [available, checked, supported, targetCode]);

  const download = useCallback(async () => {
    if (!config?.apkUrl || downloadRef.current) return;
    setPhase('downloading');
    setProgress({ received: 0, total: config.apkSizeBytes ?? 0 });
    let lastStep = -1;
    const task = downloadUpdate(config.apkUrl, config.latestVersionCode, config.apkSizeBytes, next => {
      // O sistema avisa a cada bloco; a tela só precisa mudar a cada 1% (ou 1 MB, sem tamanho conhecido).
      const step = next.total > 0 ? Math.floor((next.received / next.total) * 100) : Math.floor(next.received / 1_000_000);
      if (step === lastStep) return;
      lastStep = step;
      setProgress(next);
    });
    downloadRef.current = task;
    try {
      setPhase(await task.finished ? 'ready' : 'idle');
    } catch (error) {
      logger.warn('system', 'Falha ao baixar a atualização', { erro: String(error) });
      setPhase('downloadError');
    } finally {
      downloadRef.current = null;
    }
  }, [config]);

  const cancelDownload = useCallback(() => downloadRef.current?.cancel(), []);

  const install = useCallback(async () => {
    if (targetCode === null) return;
    try {
      if (!(await isUpdateDownloaded(targetCode))) {
        // O Android pode limpar o cache: o arquivo precisa ser baixado de novo.
        setPhase('idle');
        return;
      }
      await installUpdate(targetCode);
      setPhase('ready');
    } catch (error) {
      logger.warn('system', 'Não foi possível abrir o instalador', { erro: String(error) });
      setPhase('installError');
    }
  }, [targetCode]);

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
    setContinuingOffline(true);
  }, []);
  const openSheet = useCallback(() => setSheetOpen(true), []);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  const value = useMemo<AppUpdateContextValue>(() => ({
    checked, checking, decision, fromCache, available, phase, progress, continuingOffline, sheetOpen,
    bannerVisible: available && (phase !== 'idle' || dismissedCode !== targetCode),
    check, download, cancelDownload, install, openInBrowser, dismissBanner, continueOffline, openSheet, closeSheet,
  }), [checked, checking, decision, fromCache, available, phase, progress, continuingOffline, sheetOpen, dismissedCode, targetCode,
    check, download, cancelDownload, install, openInBrowser, dismissBanner, continueOffline, openSheet, closeSheet]);

  return <AppUpdateContext.Provider value={value}>{children}</AppUpdateContext.Provider>;
}

/** Nulo fora do provedor (telas abertas isoladas em teste). */
export function useAppUpdate(): AppUpdateContextValue | null {
  return useContext(AppUpdateContext);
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
