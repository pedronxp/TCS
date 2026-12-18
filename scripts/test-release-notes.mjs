import assert from 'node:assert/strict';
import { buildNotes, notesFromCommits, parsePending } from './build-release-notes.mjs';

const pending = `<!-- Comentário
Novo: isto não conta
-->
- Novo: Lixeira no site.
Correcao: Fotos voltam a subir.
Texto solto sem prefixo
* melhoria: Mapa mais rápido.
`;
assert.deepEqual(parsePending(pending), ['Novo: Lixeira no site.', 'Correção: Fotos voltam a subir.', 'Melhoria: Mapa mais rápido.']);
assert.deepEqual(parsePending('<!-- só comentário -->\n'), []);

assert.deepEqual(notesFromCommits([
  'fix(painel): Formulários abre pela lista no celular (#180)',
  'chore(release): publish apk v1.3.78',
  'docs: ajusta texto',
  'feat(mapa)!: botão Enquadrar',
  'fix(painel): Formulários abre pela lista no celular (#181)',
  'test: cobre o caso',
]), ['Correção: Formulários abre pela lista no celular', 'Novo: Botão Enquadrar']);

assert.equal(buildNotes({ pendingText: pending, commitSubjects: () => { throw new Error('não deveria olhar os commits'); } }).source, 'pending');
const fallback = buildNotes({ pendingText: '<!-- vazio -->', commitSubjects: () => ['fix: algo'] });
assert.deepEqual(fallback, { source: 'commits', lines: ['Correção: Algo'] });
console.log('ok - notas de versão: pending.md tem prioridade, commits são a alternativa, ruído fica de fora');
