import { lerCodigoSistemaCache, serializarClassificacaoCache } from '../formularioCache';

describe('código de sistema no cache de formulários (B2)', () => {
  it('preserva o código junto da classificação', () => {
    const json = serializarClassificacaoCache({ limites: [{ nivel: 'r1', max: 2 }] }, 'risco_estrutural');
    expect(lerCodigoSistemaCache(json)).toBe('risco_estrutural');
    expect(JSON.parse(json!).limites).toEqual([{ nivel: 'r1', max: 2 }]);
  });

  it('guarda o código mesmo sem classificação', () => {
    expect(lerCodigoSistemaCache(serializarClassificacaoCache(null, 'arvore'))).toBe('arvore');
  });

  it('não inventa código para modelo personalizado, cache antigo ou JSON inválido', () => {
    expect(serializarClassificacaoCache(null, null)).toBeNull();
    expect(lerCodigoSistemaCache('{"limites":[]}')).toBeNull();
    expect(lerCodigoSistemaCache('{')).toBeNull();
    expect(lerCodigoSistemaCache(undefined)).toBeNull();
  });
});
