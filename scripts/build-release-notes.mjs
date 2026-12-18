// Monta as novidades de um APK: release-notes/pending.md ou, se vazio, os commits desde a versão anterior.
// Uso: node scripts/build-release-notes.mjs <versão> <arquivo-de-saída>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PREFIX = /^(novo|melhoria|correção|correcao)\s*:\s*(.+)$/i;
const NORMALIZED = { novo: 'Novo', melhoria: 'Melhoria', 'correção': 'Correção', correcao: 'Correção' };
const MAX_LINES = 20;

/** Linhas de pending.md: ignora comentários HTML, títulos e linhas sem prefixo conhecido. */
export function parsePending(text) {
  const withoutComments = String(text ?? '').replace(/<!--[\s\S]*?-->/g, '');
  const lines = [];
  for (const raw of withoutComments.split(/\r?\n/)) {
    const line = raw.replace(/^\s*[-*•]\s*/, '').trim();
    const match = PREFIX.exec(line);
    if (match) lines.push(`${NORMALIZED[match[1].toLowerCase()]}: ${match[2].trim()}`);
  }
  return lines;
}

/** Alternativa: títulos de commits feat/fix/perf viram linhas. O resto (chore, docs, test...) fica de fora. */
export function notesFromCommits(subjects) {
  const kinds = { feat: 'Novo', fix: 'Correção', perf: 'Melhoria' };
  const seen = new Set();
  const lines = [];
  for (const subject of subjects) {
    const match = /^(feat|fix|perf)(?:\([^)]*\))?!?:\s*(.+)$/i.exec(subject.trim());
    if (!match) continue;
    const text = match[2].replace(/\s*\(#\d+\)\s*$/, '').replace(/…$/, '').trim();
    if (!text) continue;
    const line = `${kinds[match[1].toLowerCase()]}: ${text.charAt(0).toUpperCase()}${text.slice(1)}`;
    if (!seen.has(line)) {
      seen.add(line);
      lines.push(line);
    }
  }
  return lines;
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function commitSubjectsSinceLastRelease() {
  const last = git(['log', '--grep=^chore(release): publish apk', '--format=%H', '-n', '1']);
  const range = last ? [`${last}..HEAD`] : ['-n', '30'];
  const out = git(['log', ...range, '--no-merges', '--format=%s']);
  return out ? out.split(/\r?\n/) : [];
}

export function buildNotes({ pendingText, commitSubjects }) {
  const pending = parsePending(pendingText);
  if (pending.length) return { source: 'pending', lines: pending.slice(0, MAX_LINES) };
  return { source: 'commits', lines: notesFromCommits(commitSubjects()).slice(0, MAX_LINES) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [version, outFile] = process.argv.slice(2);
  if (!version || !outFile) {
    console.error('Uso: node scripts/build-release-notes.mjs <versão> <arquivo-de-saída>');
    process.exit(2);
  }
  const pendingPath = path.join('release-notes', 'pending.md');
  const pendingText = fs.existsSync(pendingPath) ? fs.readFileSync(pendingPath, 'utf8') : '';
  const result = buildNotes({ pendingText, commitSubjects: commitSubjectsSinceLastRelease });
  fs.writeFileSync(outFile, `${result.lines.join('\n')}\n`);
  if (result.source === 'pending') {
    // Guarda o texto desta versão e zera o arquivo para a próxima.
    fs.writeFileSync(path.join('release-notes', `v${version}.md`), `${result.lines.join('\n')}\n`);
    const header = pendingText.match(/<!--[\s\S]*?-->/)?.[0] ?? '';
    fs.writeFileSync(pendingPath, header ? `${header}\n` : '');
  }
  // O workflow só avisa no celular quando as notas foram escritas para quem usa (pending.md).
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `source=${result.source}\n`);
  console.log(`Notas da versão ${version} (${result.source}): ${result.lines.length} linha(s)`);
}
