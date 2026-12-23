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

const STARTING_STEPS = /\/inspecoes\/(dados-iniciais|selecao-formulario|wizard)\/?$/;
const FINISHING_STEPS = /\/inspecoes\/(foto|resultado|relatorio|laudo|ciencia)\/?$/;
/** Cadastro da assinatura do técnico, aberto no meio da seleção de formulário: não começa nem termina a vistoria. */
const SIGNATURE = /\/assinatura\/?$/;

export interface InspectionFlow {
  path: string;
  /** Há uma vistoria em andamento, e o bloqueio espera o fim dela. */
  active: boolean;
  /** Ela já passou do formulário: voltar às etapas iniciais é começar outra. */
  finishing: boolean;
}

export const NO_INSPECTION: InspectionFlow = { path: '', active: false, finishing: false };

/**
 * Acompanha a vistoria em andamento a cada mudança de rota, dos dados iniciais à ciência do morador.
 * Com a atualização obrigatória pendente (blocking), quem já estava dentro vai até o fim;
 * entrar no fluxo ou começar outra vistoria não conta como andamento, e o bloqueio aparece.
 */
export function followInspection(previous: InspectionFlow, path: string, blocking: boolean): InspectionFlow {
  const starting = STARTING_STEPS.test(path);
  const finishing = FINISHING_STEPS.test(path);
  if (SIGNATURE.test(path) && previous.active) return { ...previous, path };
  if (!starting && !finishing) return { path, active: false, finishing: false };
  const sameInspection = previous.active && !(starting && previous.finishing);
  return { path, active: sameInspection || !blocking, finishing };
}
