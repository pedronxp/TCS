import { hasAvailableUpdate, followInspection, NO_INSPECTION, parseReleaseNotes, shouldForceUpdate } from '../appUpdateRules';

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

describe('novidades', () => {
  it('separa o tipo do texto de cada novidade', () => {
    expect(parseReleaseNotes('Novo: mapa.\n\ncorrecao: fotos.\nTexto solto')).toEqual([
      { kind: 'Novo', text: 'Mapa.' }, { kind: 'Correção', text: 'Fotos.' }, { kind: null, text: 'Texto solto' },
    ]);
    expect(parseReleaseNotes(null)).toEqual([]);
  });
});

describe('vistoria em andamento', () => {
  const step = (name: string) => `/inspecoes/${name}`;
  /** Percorre as rotas e devolve em quais delas a vistoria segura o bloqueio. */
  const walk = (paths: string[], blockingFrom: number) => {
    let flow = NO_INSPECTION;
    return paths.map((path, index) => {
      flow = followInspection(flow, path, index > blockingFrom);
      if (index === blockingFrom) flow = followInspection(flow, path, true); // a regra chega nesta tela
      return flow.active;
    });
  };

  it('a regra que chega no começo espera até a ciência, inclusive pela assinatura', () => {
    const paths = ['dados-iniciais', 'selecao-formulario'].map(step).concat('/assinatura', ['selecao-formulario', 'dados-iniciais', 'selecao-formulario', 'wizard', 'resultado', 'foto', 'resultado', 'relatorio', 'ciencia', 'resultado'].map(step), '/dashboard');
    expect(walk(paths, 0)).toEqual([...paths.slice(0, -1).map(() => true), false]);
  });

  it.each(['dados-iniciais', 'selecao-formulario', 'wizard'])('terminar uma não deixa emendar outra: %s', next => {
    expect(walk([step('wizard'), step('resultado'), step(next), step(next)], 0)).toEqual([true, true, false, false]);
  });

  it('com a regra já valendo, entrar no fluxo não segura o bloqueio', () => {
    expect(walk(['/dashboard', step('dados-iniciais'), '/inspecoes', step('resultado')], 0)).toEqual([false, false, false, false]);
    expect(walk(['/perfil', '/assinatura'], 1)).toEqual([false, false]);
  });
});
