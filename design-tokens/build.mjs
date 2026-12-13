#!/usr/bin/env node
/**
 * TCS · Design System builder (v5 "TCS Campo")
 *
 * Fonte única: design-tokens/tokens.json
 * Saídas:
 *   - constants/tokens.ts                  (constantes importadas pelo app: Colors/Spacing/Typography)
 *   - design-tokens/dist/tcs.css           (custom properties para o console web e o PDF)
 *   - docs/design-system/05-contraste.md   (auditoria de contraste gerada)
 *
 * Os pares de contraste são derivados das cores (não de uma lista manual).
 * O build falha se qualquer par ficar abaixo do mínimo WCAG 2.1 AA.
 *
 * Uso: node design-tokens/build.mjs [--check]
 *   --check  não escreve nada; falha se constants/tokens.ts estiver desatualizado.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(root, 'design-tokens/tokens.json');
const sourceText = readFileSync(sourcePath, 'utf8');
const tokens = JSON.parse(sourceText);
const sourceHash = createHash('sha256').update(sourceText.replace(/\r\n/g, '\n')).digest('hex');
const checkOnly = process.argv.includes('--check');

/* ---------- contraste ---------- */

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

const pairs = [];
const add = (theme, name, fg, bg, min) => pairs.push({ theme, name, fg, bg, min });

for (const themeName of ['light', 'dark']) {
  const c = tokens.color[themeName];
  for (const bg of ['canvas', 'surface', 'field']) {
    add(themeName, `text sobre ${bg}`, c.text, c[bg], 4.5);
    add(themeName, `textSecondary sobre ${bg}`, c.textSecondary, c[bg], 4.5);
    add(themeName, `textTertiary sobre ${bg}`, c.textTertiary, c[bg], 4.5);
  }
  add(themeName, 'text sobre sunken', c.text, c.sunken, 4.5);
  add(themeName, 'textSecondary sobre sunken', c.textSecondary, c.sunken, 4.5);
  add(themeName, 'primaryInk sobre surface', c.primaryInk, c.surface, 4.5);
  add(themeName, 'primaryInk sobre canvas', c.primaryInk, c.canvas, 4.5);
  add(themeName, 'primaryInk sobre primarySubtle', c.primaryInk, c.primarySubtle, 4.5);
  add(themeName, 'primary sobre surface (texto/ícone)', c.primary, c.surface, 4.5);
  add(themeName, 'onPrimary sobre primary', c.onPrimary, c.primary, 4.5);
  add(themeName, 'onPrimary sobre primaryPressed', c.onPrimary, c.primaryPressed, 4.5);
  for (const tone of ['success', 'warning', 'danger']) {
    add(themeName, `${tone}Ink sobre ${tone}Subtle`, c[`${tone}Ink`], c[`${tone}Subtle`], 4.5);
    add(themeName, `${tone}Ink sobre surface`, c[`${tone}Ink`], c.surface, 4.5);
    add(themeName, `${tone}Ink sobre canvas`, c[`${tone}Ink`], c.canvas, 4.5);
  }
  add(themeName, 'onDanger sobre danger', c.onDanger, c.danger, 4.5);
  add(themeName, 'onDanger sobre dangerPressed', c.onDanger, c.dangerPressed, 4.5);
  add(themeName, 'focus sobre surface (não texto)', c.focus, c.surface, 3);
  add(themeName, 'borderStrong sobre surface (não texto)', c.borderStrong, c.surface, 3);
  for (const [level, r] of Object.entries(tokens.color.risk)) {
    const t = r[themeName];
    add(themeName, `${level} ink sobre subtle`, t.ink, t.subtle, 4.5);
    add(themeName, `${level} ink sobre surface`, t.ink, c.surface, 4.5);
    add(themeName, `${level} contorno sobre surface (não texto)`, r.outline, c.surface, 3);
  }
}
for (const [level, r] of Object.entries(tokens.color.risk)) {
  add('ambos', `${level} onFill sobre fill`, r.onFill, r.fill, 4.5);
}

const rows = pairs.map((p) => {
  const ratio = contrastRatio(p.fg, p.bg);
  return { ...p, ratio: Number(ratio.toFixed(2)), pass: ratio >= p.min };
});
const failures = rows.filter((r) => !r.pass);

/* ---------- CSS (web/PDF) ---------- */

const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const css = [];
for (const themeName of ['light', 'dark']) {
  const selector = themeName === 'light' ? ':root' : '[data-theme="dark"]';
  const lines = Object.entries(tokens.color[themeName]).map(([k, v]) => `  --tc-${kebab(k)}: ${v};`);
  for (const [level, r] of Object.entries(tokens.color.risk)) {
    if (themeName === 'light') {
      lines.push(`  --tc-${level}-fill: ${r.fill};`, `  --tc-${level}-on-fill: ${r.onFill};`, `  --tc-${level}-outline: ${r.outline};`);
    }
    lines.push(`  --tc-${level}-subtle: ${r[themeName].subtle};`, `  --tc-${level}-ink: ${r[themeName].ink};`);
  }
  if (themeName === 'light') {
    for (const [k, v] of Object.entries(tokens.radius)) lines.push(`  --tc-radius-${k}: ${v}px;`);
    for (const [k, v] of Object.entries(tokens.space)) lines.push(`  --tc-space-${k}: ${v}px;`);
  }
  css.push(`${selector} {\n${lines.join('\n')}\n}`);
}
const cssOut = `/* TCS · Design System ${tokens.version} — gerado. NÃO EDITE. Fonte: design-tokens/tokens.json */\n${css.join('\n\n')}\n`;

/* ---------- TypeScript (app) ---------- */

const json = (v) => JSON.stringify(v, null, 2);
const tsOut = `/**
 * TCS · Design System ${tokens.version} ("${tokens.name}") — constantes geradas.
 *
 * NÃO EDITE ESTE ARQUIVO. Fonte: design-tokens/tokens.json
 * Gerado por: node design-tokens/build.mjs
 * Importado por constants/Colors.ts, constants/Spacing.ts e constants/Typography.ts.
 */

export const TOKENS_VERSION = ${json(tokens.version)};
export const TOKENS_SOURCE_SHA256 = ${json(sourceHash)};

export const tcLight = ${json(tokens.color.light)} as const;

export const tcDark = ${json(tokens.color.dark)} as const;

export const tcRisk = ${json(tokens.color.risk)} as const;

export const tcTile = ${json(Object.fromEntries(Object.entries(tokens.color.tile).filter(([k]) => !k.startsWith('$'))))} as const;

export type TcTileColor = keyof typeof tcTile;

export const tcFont = ${json(tokens.font)} as const;

export const tcFontSize = ${json(tokens.fontSize)} as const;

export const tcType = ${json(tokens.type)} as const;

export const tcSpace = ${json(tokens.space)} as const;

export const tcRadius = ${json(tokens.radius)} as const;

export const tcSize = ${json(tokens.size)} as const;

export const tcElevation = ${json(tokens.elevation)} as const;

export const tcMotion = ${json(tokens.motion)} as const;

export const tcFontScale = ${json(tokens.fontScale)} as const;

export type TcRiskLevel = keyof typeof tcRisk;
`;

/* ---------- relatório ---------- */

const report = [
  '# Auditoria de contraste — TCS Design System',
  '',
  `Gerado por \`design-tokens/build.mjs\` a partir de \`design-tokens/tokens.json\` (versão ${tokens.version}, "${tokens.name}"). Não edite à mão.`,
  '',
  'Mínimos WCAG 2.1 AA: 4,5:1 para texto; 3:1 para elementos que não são texto (contornos, foco, preenchimento de risco).',
  '',
  '| Tema | Par | Primeiro plano | Fundo | Razão | Mínimo | Estado |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...rows.map((r) => `| ${r.theme} | ${r.name} | \`${r.fg}\` | \`${r.bg}\` | ${r.ratio}:1 | ${r.min}:1 | ${r.pass ? 'aprovado' : 'FALHA'} |`),
  '',
  'Observação: o preenchimento amarelo de R2 (`#F2C230`) não atinge 3:1 sobre branco; por isso todo bloco R2 em fundo claro leva o contorno `outline` (`#A67C00`), que é o que está auditado acima.',
  '',
].join('\n');

if (checkOnly) {
  const current = readFileSync(resolve(root, 'constants/tokens.ts'), 'utf8').replace(/\r\n/g, '\n');
  if (current !== tsOut) {
    console.error('constants/tokens.ts está desatualizado. Rode: node design-tokens/build.mjs');
    process.exit(1);
  }
} else {
  writeFileSync(resolve(root, 'constants/tokens.ts'), tsOut);
  mkdirSync(resolve(root, 'design-tokens/dist'), { recursive: true });
  writeFileSync(resolve(root, 'design-tokens/dist/tcs.css'), cssOut);
  writeFileSync(resolve(root, 'docs/design-system/05-contraste.md'), report);
  console.log('saídas: constants/tokens.ts · design-tokens/dist/tcs.css · docs/design-system/05-contraste.md');
}

if (failures.length) {
  console.error('\ncontraste abaixo do mínimo:');
  for (const f of failures) console.error(`  - [${f.theme}] ${f.name}: ${f.ratio}:1 (mínimo ${f.min}:1)`);
  process.exit(1);
}
console.log(`contraste: ${rows.length}/${rows.length} pares aprovados`);
