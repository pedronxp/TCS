// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { coordenadaValida, corKml, escaparXml, gerarKml, type KmlVistoria } from './kml';

const base: KmlVistoria = {
  lat: -1.45,
  lng: -48.5,
  nivelRisco: 'r3',
  protocolo: 'TCS-CAT-2026-000001',
  endereco: 'Rua das Flores, 10 <fundos> & "anexo"',
  municipio: 'Belém',
  agenteNome: 'Vistoriador Fictício',
  dataVistoria: '2026-03-05',
};

const ler = (kml: string) => {
  const doc = new DOMParser().parseFromString(kml, 'application/xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  return doc;
};
const pastas = (doc: Document) => Array.from(doc.querySelectorAll('Folder > name')).map((n) => n.textContent);

describe('gerarKml', () => {
  it('grava coordenada como longitude,latitude e cor em aabbggrr', () => {
    const { kml } = gerarKml({ vistorias: [base] });
    const doc = ler(kml);
    expect(doc.querySelector('coordinates')?.textContent).toBe('-48.5,-1.45,0');
    expect(corKml('#1E7A4A')).toBe('ff4a7a1e');
    expect(doc.querySelector('Style[id="r3"] color')?.textContent).toBe('ff1065df');
  });

  it('separa uma pasta por nível, mais "Sem classificação", só com o que existe', () => {
    const { kml, vistorias } = gerarKml({
      vistorias: [base, { ...base, nivelRisco: 'r1' }, { ...base, nivelRisco: null }, { ...base, nivelRisco: 'r4' }],
    });
    expect(vistorias).toBe(4);
    expect(pastas(ler(kml))).toEqual(['R1 — Risco baixo (1)', 'R3 — Risco alto (1)', 'R4 — Risco muito alto (1)', 'Sem classificação (1)']);
  });

  it('nomeia pelo protocolo e nunca pelo id técnico', () => {
    const nomes = (protocolo: string | null) => ler(gerarKml({ vistorias: [{ ...base, protocolo }] }).kml)
      .querySelector('Placemark > name')?.textContent;
    expect(nomes('TCS-CAT-2026-000001')).toBe('TCS-CAT-2026-000001');
    expect(nomes(null)).toBe('Protocolo pendente');
    expect(nomes('  ')).toBe('Protocolo pendente');
    expect(nomes('3f2b8c1e-1111-2222-3333-444455556666')).toBe('Protocolo pendente');
  });

  it('escapa o texto no XML e no balão', () => {
    const doc = ler(gerarKml({ vistorias: [base] }).kml);
    const balao = doc.querySelector('Placemark description')!.textContent!;
    expect(balao).toContain('Rua das Flores, 10 &lt;fundos&gt; &amp; &quot;anexo&quot;');
    expect(balao).toContain('<b>Risco:</b> R3 — Risco alto');
    expect(balao).toContain('<b>Data:</b> 05/03/2026');
    expect(balao).toContain('<b>Vistoriador:</b> Vistoriador Fictício');
    expect(escaparXml('a\u0001b')).toBe('ab');
  });

  it('deixa fora e conta coordenadas inválidas', () => {
    const resultado = gerarKml({
      vistorias: [base, { ...base, lat: Number.NaN }, { ...base, lat: 91 }, { ...base, lng: 200 }, { ...base, lat: 0, lng: 0 }],
    });
    expect(resultado.vistorias).toBe(1);
    expect(resultado.semCoordenada).toBe(4);
    expect(coordenadaValida(null, 1)).toBe(false);
  });

  it('só cria a pasta de agendamentos quando a camada é enviada, sem o título livre', () => {
    const agendamento = { lat: -1, lng: -48, endereco: 'Av. Um', municipio: null, agenteNome: null, dataAgendada: null };
    expect(pastas(ler(gerarKml({ vistorias: [base] }).kml))).not.toContain('Agendamentos (1)');
    const com = gerarKml({ vistorias: [], agendamentos: [{ ...agendamento, titulo: 'Dona Maria' } as never] });
    expect(pastas(ler(com.kml))).toEqual(['Agendamentos (1)']);
    expect(com.kml).not.toContain('Maria');
  });

  it('não corta listas grandes', () => {
    const muitas = Array.from({ length: 2500 }, () => base);
    expect(gerarKml({ vistorias: muitas }).vistorias).toBe(2500);
  });
});

describe('tipo da vistoria no .kml', () => {
  it('vai no nome e na descrição', () => {
    const { kml: xml } = gerarKml({ vistorias: [{ lat: -1, lng: -48, nivelRisco: 'r1', protocolo: null, endereco: null, municipio: null, agenteNome: null, dataVistoria: null, tipo: 'Deslizamento' }], agendamentos: [] });
    expect(xml).toContain('Protocolo pendente · Deslizamento</name>');
    expect(xml).toContain('Tipo');
  });
});

describe('escolhas da exportação', () => {
  const outra = { ...base, tipo: 'Deslizamento', municipio: null, nivelRisco: 'r1' as const };

  it('leva só as informações marcadas', () => {
    const { kml } = gerarKml({ vistorias: [{ ...base, tipo: 'Vistoria geral' }], campos: new Set(['risco']) });
    const doc = ler(kml);
    expect(doc.querySelector('Placemark > name')?.textContent).toBe('Vistoria');
    expect(doc.querySelector('Placemark > description')?.textContent).toBe('<b>Risco:</b> R3 — Risco alto');
    for (const oculto of ['TCS-CAT', 'Flores', 'Belém', 'Fictício', '2026', 'Vistoria geral']) expect(kml).not.toContain(oculto);
  });

  it('separa as pastas por tipo ou por município', () => {
    const vistorias = [{ ...base, tipo: 'Vistoria geral' }, outra];
    expect(pastas(ler(gerarKml({ vistorias, agrupar: 'tipo' }).kml))).toEqual(['Deslizamento (1)', 'Vistoria geral (1)']);
    expect(pastas(ler(gerarKml({ vistorias, agrupar: 'municipio' }).kml))).toEqual(['Belém (1)', 'Sem município (1)']);
  });
});
