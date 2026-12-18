import { hasAvailableUpdate, isInspectionInProgress, parseReleaseNotes, shouldForceUpdate } from '../appUpdateRules';

describe('app update rules', () => {
  it('bloqueia somente quando a atualizacao obrigatoria tem apkUrl e build instalado menor que o minimo', () => {
    expect(shouldForceUpdate(9, {
      enabled: true,
      mandatory: true,
      minRequiredVersionCode: 10,
      apkUrl: 'https://example.com/app.apk',
    })).toBe(true);

    expect(shouldForceUpdate(10, {
      enabled: true,
      mandatory: true,
      minRequiredVersionCode: 10,
      apkUrl: 'https://example.com/app.apk',
    })).toBe(false);
  });

  it('nao bloqueia quando configuracao esta desativada, nao obrigatoria ou sem link do APK', () => {
    expect(shouldForceUpdate(9, {
      enabled: false,
      mandatory: true,
      minRequiredVersionCode: 10,
      apkUrl: 'https://example.com/app.apk',
    })).toBe(false);

    expect(shouldForceUpdate(9, {
      enabled: true,
      mandatory: false,
      minRequiredVersionCode: 10,
      apkUrl: 'https://example.com/app.apk',
    })).toBe(false);

    expect(shouldForceUpdate(9, {
      enabled: true,
      mandatory: true,
      minRequiredVersionCode: 10,
      apkUrl: null,
    })).toBe(false);
  });

  it('identifica atualizacao disponivel sem tornar obrigatoria', () => {
    expect(hasAvailableUpdate(9, {
      enabled: true,
      latestVersionCode: 10,
    })).toBe(true);

    expect(hasAvailableUpdate(10, {
      enabled: true,
      latestVersionCode: 10,
    })).toBe(false);
  });
});

describe('novidades e vistoria aberta', () => {
  it('separa o tipo do texto de cada novidade', () => {
    expect(parseReleaseNotes('Novo: mapa.\n\ncorrecao: fotos.\nTexto solto')).toEqual([
      { kind: 'Novo', text: 'Mapa.' }, { kind: 'Correção', text: 'Fotos.' }, { kind: null, text: 'Texto solto' },
    ]);
    expect(parseReleaseNotes(null)).toEqual([]);
  });

  it('reconhece só as etapas da vistoria, não a lista nem o detalhe', () => {
    expect(isInspectionInProgress('/inspecoes/wizard')).toBe(true);
    expect(isInspectionInProgress('/inspecoes/foto')).toBe(true);
    expect(isInspectionInProgress('/inspecoes/ciencia')).toBe(true);
    // Sem rascunho em andamento: quem está só começando ou já terminou é bloqueado.
    for (const step of ['dados-iniciais', 'selecao-formulario', 'resultado', 'laudo', 'relatorio']) {
      expect(isInspectionInProgress(`/inspecoes/${step}`)).toBe(false);
    }
    expect(isInspectionInProgress('/inspecoes')).toBe(false);
    expect(isInspectionInProgress('/inspecoes/0b5c')).toBe(false);
  });
});
