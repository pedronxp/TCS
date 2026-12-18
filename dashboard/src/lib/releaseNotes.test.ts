import { describe, expect, it } from 'vitest';
import { compareVersions, formatApkSize, groupReleaseNotes, parseReleaseNotes, safeApkUrl } from './releaseNotes';

describe('notas de versão', () => {
  it('agrupa por prefixo escrito e mantém a ordem Novidades, Melhorias, Correções', () => {
    const entries = parseReleaseNotes([
      'Correção: Fotos e laudos de cidades com acento voltam a subir.',
      '- Novo: Lixeira no site.',
      'Melhoria: Mapa mais rápido.',
      '',
    ].join('\r\n'));
    expect(entries).toEqual([
      { text: 'Fotos e laudos de cidades com acento voltam a subir.', kind: 'fix' },
      { text: 'Lixeira no site.', kind: 'new' },
      { text: 'Mapa mais rápido.', kind: 'improvement' },
    ]);
    expect(groupReleaseNotes(entries).map((group) => [group.label, group.items.length])).toEqual([
      ['Novidades', 1],
      ['Melhorias', 1],
      ['Correções', 1],
    ]);
  });

  it('sem prefixo, classifica pelas palavras e aceita texto vazio', () => {
    expect(parseReleaseNotes('Corrigido o envio de fotos')[0].kind).toBe('fix');
    expect(parseReleaseNotes(null)).toEqual([]);
    expect(groupReleaseNotes([])).toEqual([]);
  });

  it('compara versões, formata o tamanho e só aceita endereço seguro', () => {
    expect(compareVersions('1.3.78', '1.3.16')).toBeGreaterThan(0);
    expect(compareVersions('1.3.9', '1.3.10')).toBeLessThan(0);
    expect(formatApkSize(null)).toBeNull();
    expect(formatApkSize(64 * 1024 * 1024)).toBe('64,0 MB');
    expect(safeApkUrl('https://github.com/x/y.apk')).toBe('https://github.com/x/y.apk');
    expect(safeApkUrl('http://x/y.apk')).toBeNull();
    expect(safeApkUrl('javascript:alert(1)')).toBeNull();
  });
});
