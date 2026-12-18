export interface AppUpdateConfig {
  platform: string;
  enabled: boolean;
  mandatory: boolean;
  latestVersion: string;
  latestVersionCode: number;
  minRequiredVersionCode: number;
  apkUrl: string | null;
  message: string | null;
  /** Novidades desta versão, uma por linha ('Novo: …'). Nulo enquanto o servidor não tiver o texto. */
  releaseNotes: string | null;
  apkSizeBytes: number | null;
}

export interface InstalledAppVersion {
  version: string;
  versionCode: number;
}

export interface AppUpdateDecision {
  mustUpdate: boolean;
  hasUpdate: boolean;
  installed: InstalledAppVersion;
  config: AppUpdateConfig | null;
}

export function shouldForceUpdate(
  installedVersionCode: number,
  config: Pick<AppUpdateConfig, 'enabled' | 'mandatory' | 'minRequiredVersionCode' | 'apkUrl'> | null,
): boolean {
  if (!config?.enabled || !config.mandatory) return false;
  if (!config.apkUrl) return false;
  return installedVersionCode < Number(config.minRequiredVersionCode ?? 0);
}

export function hasAvailableUpdate(
  installedVersionCode: number,
  config: Pick<AppUpdateConfig, 'enabled' | 'latestVersionCode'> | null,
): boolean {
  if (!config?.enabled) return false;
  return installedVersionCode < Number(config.latestVersionCode ?? 0);
}

export type ReleaseNoteKind = 'Novo' | 'Melhoria' | 'Correção';
export interface ReleaseNote { kind: ReleaseNoteKind | null; text: string }

const NOTE_KINDS: Record<string, ReleaseNoteKind> = { novo: 'Novo', melhoria: 'Melhoria', 'correção': 'Correção', correcao: 'Correção' };

/** Separa 'Novo: texto' em tipo e texto. Linha sem prefixo conhecido aparece inteira, sem tipo. */
export function parseReleaseNotes(notes: string | null | undefined): ReleaseNote[] {
  return String(notes ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const match = /^(novo|melhoria|correção|correcao)\s*:\s*(.+)$/i.exec(line);
    const text = match ? match[2] : line;
    return { kind: match ? NOTE_KINDS[match[1].toLowerCase()] : null, text: text.charAt(0).toUpperCase() + text.slice(1) };
  });
}

export function formatMegabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;
}

const INSPECTION_STEPS = /\/inspecoes\/(wizard|foto|ciencia)\/?$/;

/**
 * Etapas com trabalho em andamento: preencher o formulário, fotografar e colher a ciência.
 * A escolha de formulário e o resultado ficam fora, senão dava para emendar vistorias sem nunca atualizar.
 */
export function isInspectionInProgress(pathname: string): boolean {
  return INSPECTION_STEPS.test(pathname);
}
