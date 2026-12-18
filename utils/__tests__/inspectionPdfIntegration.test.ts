/** Runs the actual Edge PDF generator with in-memory storage and a recording PDF engine. */
const mockDownloads: string[] = [];
const mockEmbedded: number[][] = [];
const mockText: string[] = [];
jest.mock('https://esm.sh/@supabase/supabase-js@2.100.0', () => ({
  createClient: () => ({ storage: { from: () => ({ download: async (path: string) => {
    mockDownloads.push(path);
    const marker = path.includes('primary') ? 11 : 22;
    return { data: { arrayBuffer: async () => new Uint8Array([marker]).buffer }, error: null };
  } }) } }),
}), { virtual: true });
jest.mock('https://esm.sh/pdf-lib@1.17.1', () => ({
  PDFDocument: { create: async () => {
    const pages: any[] = [];
    const image = () => ({ scaleToFit: () => ({ width: 100, height: 60 }) });
    return {
      embedFont: async () => ({ widthOfTextAtSize: (text: string) => text.length * 4 }),
      embedJpg: async (bytes: Uint8Array) => { mockEmbedded.push(Array.from(bytes)); return image(); },
      embedPng: async (bytes: Uint8Array) => { mockEmbedded.push(Array.from(bytes)); return image(); },
      addPage: () => { const page = { drawImage: jest.fn(), drawLine: jest.fn(), drawRectangle: jest.fn(), drawText: (text: string) => mockText.push(text) }; pages.push(page); return page; },
      getPageCount: () => pages.length, getPages: () => pages,
      setTitle: jest.fn(), setCreator: jest.fn(), setProducer: jest.fn(), setSubject: jest.fn(),
      save: async () => new Uint8Array([37, 80, 68, 70]),
    };
  } },
  StandardFonts: { Helvetica: 'regular', HelveticaBold: 'bold' }, rgb: (...value: number[]) => value,
}), { virtual: true });
jest.mock('../../supabase/functions/_shared/defesaCivilLogo', () => ({ DEFESA_CIVIL_LOGO_BASE64: 'data:image/jpeg;base64,TA==' }));
jest.mock('../../supabase/functions/_shared/exifGps', () => ({ readExifGeo: () => null, formatGeoForDocument: () => null }));

describe('preserved PDF evidence integration', () => {
  let buildPdf: (inspection: Record<string, unknown>) => Promise<Uint8Array>;
  beforeAll(() => {
    (globalThis as any).Deno = { env: { get: () => 'test' }, serve: jest.fn() };
    // require keeps Deno-only remote import typings outside the mobile compiler.
    buildPdf = require('../../supabase/functions/generate-inspection-laudo/index').buildPdf;
  });
  afterAll(() => { delete (globalThis as any).Deno; });
  beforeEach(() => { mockDownloads.length = 0; mockEmbedded.length = 0; mockText.length = 0; });
  it('embeds primary and extras even when extras is an array', async () => {
    await buildPdf({ id: 'inspection', protocolo: 'TCS-1', fotoUrl: 'fotos:primary.jpg', fotosUrls: ['fotos:extra.jpg'] });
    expect(mockDownloads).toEqual(['primary.jpg', 'extra.jpg']);
    expect(mockEmbedded).toContainEqual([11]);
    expect(mockEmbedded).toContainEqual([22]);
    expect(mockText).toContain('REGISTRO FOTOGRÁFICO (2)');
  });
  it('does not repeat the primary when a legacy list also includes it', async () => {
    await buildPdf({ id: 'inspection', fotoUrl: 'fotos:primary.jpg', fotosUrls: ['fotos:primary.jpg'] });
    expect(mockDownloads).toEqual(['primary.jpg']);
    expect(mockEmbedded.filter(bytes => bytes[0] === 11)).toHaveLength(1);
  });

  // O texto gravado é o das escalas anteriores; o nome impresso é o atual.
  const rule = (id: string, respostaId: string, resposta: string, nivelMinimo: string) => ({
    id, label: id, respostaId, resposta, nivelMinimo, efeito: `Classifica o risco em no mínimo ${nivelMinimo.toUpperCase()}.`,
    descricao: 'A ausência de fundação observável deve ser classificada pelo agente em um dos quatro níveis: sem risco, risco baixo, médio ou alto.',
  });
  const printed = () => mockText.join(' ');
  it.each([
    ['baixo', 'Sem risco', 'Risco baixo'], ['medio', 'Risco baixo', 'Risco médio'],
    ['alto', 'Risco médio', 'Risco alto'], ['critico', 'Risco alto', 'Risco muito alto'], ['critico', 'Risco crítico', 'Risco muito alto'],
  ])('regra estrutural "%s" gravada como "%s" sai como "%s"', async (option, saved, current) => {
    for (const id of ['fundacao_inexistente', 'estrutura_pilares_vigas_inexistente', 'cobertura_inexistente']) {
      mockText.length = 0;
      await buildPdf({ id: 'i', nivelRisco: 'r4', calculoRisco: { regrasCondicionais: [rule(id, option, saved, 'r4')] } });
      expect(mockText).toContain(current);
      expect(mockText).not.toContain(saved);
      expect(printed()).toContain('em um dos quatro níveis: risco baixo, médio, alto ou muito alto.');
      expect(printed()).not.toContain('sem risco');
    }
  });
  it('a descrição da escala com "crítico" também sai com os nomes atuais', async () => {
    await buildPdf({ id: 'i', calculoRisco: { regrasCondicionais: [{ ...rule('fundacao_inexistente', 'critico', 'Risco crítico', 'r4'), descricao: 'Deve ser classificada pelo agente como risco baixo, médio, alto ou crítico.' }] } });
    expect(printed()).toContain('em um dos quatro níveis: risco baixo, médio, alto ou muito alto.');
    expect(printed()).not.toContain('crítico');
  });
  it('itens: traduz nível de risco e não mexe em outras respostas', async () => {
    await buildPdf({ id: 'i', calculoRisco: { itens: [
      { perguntaId: 'est_q1_inexistente_classificacao_risco', pergunta: 'Classificação', respostaId: 'critico', resposta: 'Risco alto' },
      { perguntaId: 'vg_risco', pergunta: 'Risco', respostaId: 'r3', resposta: 'R3 — Risco médio' },
      { perguntaId: 'desl2_q9', pergunta: 'Sinais', respostaId: 'q9_a', resposta: 'Sem risco aparente' },
      { perguntaId: 'alvo', pergunta: 'Alvo', respostaId: 'alto', resposta: 'Alto' },
    ], regrasCondicionais: [{ id: 'piso_vg_risco', label: 'Risco', respostaId: 'r3', resposta: 'R3 — Risco médio', efeito: 'Classifica o resultado em no mínimo R3.' }] } });
    expect(mockText).toContain('Risco muito alto');
    expect(mockText.filter(text => text === 'R3 - Risco alto')).toHaveLength(2);
    expect(mockText).toEqual(expect.arrayContaining(['Sem risco aparente', 'Alto']));
  });
  it('sem cálculo gravado, a classificação sai pelo nome e não pelo código interno', async () => {
    await buildPdf({ id: 'i', respostasJson: JSON.stringify({ est_q2_inexistente_classificacao_risco: 'critico', est_q1: 'inexistente' }) });
    expect(mockText).toEqual(expect.arrayContaining(['Risco muito alto', 'inexistente']));
  });
  it.each([['r3', 'R3'], ['critico', 'R4'], ['alto', 'R3'], ['nao_iminente', 'R1'], ['outro', 'OUTRO']])('classificação técnica "%s" sai como %s', async (saved, shown) => {
    await buildPdf({ id: 'i', nivelRisco: saved });
    expect(mockText).toContain(shown);
  });
});
