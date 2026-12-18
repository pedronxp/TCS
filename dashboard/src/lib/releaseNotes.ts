/** Notas de versão do aplicativo: leitura do texto gravado a cada APK e agrupamento para a tela. */

export type ChangeKind = 'new' | 'improvement' | 'fix' | 'security';

export interface ChangeEntry {
  text: string;
  kind: ChangeKind;
}

export const CHANGE_GROUP_LABELS: Record<ChangeKind, string> = {
  new: 'Novidades',
  improvement: 'Melhorias',
  fix: 'Correções',
  security: 'Segurança',
};

const GROUP_ORDER: ChangeKind[] = ['new', 'improvement', 'fix', 'security'];

/** Prefixos escritos nas notas ("Novo: ...", "Correção: ..."). Têm prioridade sobre a leitura por palavras. */
const EXPLICIT_PREFIXES: Array<[RegExp, ChangeKind]> = [
  [/^(novo|nova|novidade)\s*:\s*/i, 'new'],
  [/^(melhoria|ajuste)\s*:\s*/i, 'improvement'],
  [/^(correção|correcao|corrigido)\s*:\s*/i, 'fix'],
  [/^segurança\s*:\s*|^seguranca\s*:\s*/i, 'security'],
];

export function classifyChange(text: string): ChangeKind {
  const normalized = text.toLocaleLowerCase('pt-BR');
  if (/seguran|mfa|auth|permiss/.test(normalized)) return 'security';
  if (/corrig|correç|fix|falha|erro/.test(normalized)) return 'fix';
  if (/novo|nova|adicion|inclu/.test(normalized)) return 'new';
  return 'improvement';
}

export function parseReleaseNotes(changelog: string | null | undefined): ChangeEntry[] {
  return (changelog ?? '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean)
    .map((line) => {
      for (const [pattern, kind] of EXPLICIT_PREFIXES) {
        if (pattern.test(line)) return { text: line.replace(pattern, '').trim(), kind };
      }
      return { text: line, kind: classifyChange(line) };
    })
    .filter((entry) => entry.text.length > 0);
}

export function groupReleaseNotes(entries: ChangeEntry[]): Array<{ kind: ChangeKind; label: string; items: string[] }> {
  return GROUP_ORDER
    .map((kind) => ({
      kind,
      label: CHANGE_GROUP_LABELS[kind],
      items: entries.filter((entry) => entry.kind === kind).map((entry) => entry.text),
    }))
    .filter((group) => group.items.length > 0);
}

export function compareVersions(left: string, right: string): number {
  const parse = (value: string) => value.split(/[+-]/, 1)[0].split('.').map((part) => Number(part));
  const leftParts = parse(left);
  const rightParts = parse(right);
  for (let index = 0; index < 3; index += 1) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference) return difference;
  }
  return 0;
}

export function formatApkSize(bytes: number | null | undefined): string | null {
  if (!bytes || bytes <= 0) return null;
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes.toLocaleString('pt-BR', { minimumFractionDigits: megabytes < 100 ? 1 : 0, maximumFractionDigits: megabytes < 100 ? 1 : 0 })} MB`;
}

/** O botão de baixar só aceita endereço seguro. */
export function safeApkUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}
