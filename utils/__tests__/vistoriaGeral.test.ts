import fs from 'fs';
import path from 'path';
import {
  ASSETS,
  flattenPerguntas,
  perguntaEstaVisivel,
  vistoriaClassificadaPeloVistoriador,
} from '../formulariosAssets';
import { alternarSelecaoMultipla, lerSelecaoMultipla, textoDaSelecaoMultipla } from '../respostaMultipla';
import { calcularRiscoFormulario } from '../riscoUtils';
import { buildLaudoHtml, LaudoData } from '../laudoPdfBuilder';
import { descreverEndereco, referenciaDoLocal } from '../localVistoria';

jest.mock('expo-file-system', () => ({ File: class {}, Paths: { cache: { uri: 'file:///cache' } } }));

const modelo = ASSETS.vistoria_geral_v1 as any;
const perguntas = flattenPerguntas(modelo);
const pergunta = (id: string) => perguntas.find(item => item.id === id)!;

const base: LaudoData = {
  id: 'exemplo', nivelRisco: 'r2', pontuacaoTotal: 3, municipio: 'Cidade Exemplo',
  endereco: 'Rua das Flores Fictícias, 100', dataVistoria: '2026-12-16T12:00:00.000Z',
  agenteNome: 'Agente Exemplo', formularioId: 'vistoria_geral_v1',
};

describe('modelo vistoria_geral_v1', () => {
  it('tem um parecer só, assinantes opcionais e risco; sem recomendação', () => {
    expect(perguntas.map(item => item.id)).toEqual([
      'vg_ocorrencias', 'vg_ocorrencias_outros', 'vg_parecer', 'vg_foto',
      'vg_engenheiro_nome', 'vg_engenheiro_crea', 'vg_coordenador_nome', 'vg_risco',
    ]);
    expect(perguntas.filter(item => item.obrigatoria).map(item => item.id)).toEqual(['vg_parecer', 'vg_risco']);
    expect(pergunta('vg_parecer').textoLongo).toBe(true);
    expect(pergunta('vg_ocorrencias').multiplaSelecao).toBe(true);
    expect(pergunta('vg_ocorrencias').opcoes).toHaveLength(16);
    expect(perguntas.filter(item => !item.auxiliarCalculo).map(item => item.id)).toEqual(['vg_risco']);
  });

  it.each(['r1', 'r2', 'r3', 'r4'])('a escolha %s vira o nível gravado', nivel => {
    const calculo = calcularRiscoFormulario({
      perguntas, respostas: { vg_ocorrencias: 'incendio,desalojada', vg_risco: nivel },
      limites: modelo.classificacao.limites, formularioId: 'vistoria_geral_v1', tipoCalculo: modelo.tipoCalculo,
    });
    expect(calculo.nivelRisco).toBe(nivel);
  });

  it('reconhece o modelo publicado no servidor (UUID) pelo snapshot', () => {
    const snapshot = JSON.stringify({ formularioId: 'uuid', formularioSystemCode: 'vistoria_geral_v1' });
    expect(vistoriaClassificadaPeloVistoriador('uuid', snapshot)).toBe(true);
    expect(vistoriaClassificadaPeloVistoriador('vistoria_deslizamento_v3', null)).toBe(false);
  });

  it('a migração cadastra o mesmo JSON do aplicativo', () => {
    const sql = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261216130000_seed_vistoria_geral.sql'), 'utf8');
    const payload = sql.match(/'(\{.*\})'::jsonb/)![1].replace(/''/g, "'");
    expect(JSON.parse(payload)).toEqual(modelo);
  });
});

describe('seleção múltipla', () => {
  const opcoes = pergunta('vg_ocorrencias').opcoes;

  it('marca, desmarca e lê na ordem do modelo', () => {
    const duas = alternarSelecaoMultipla(alternarSelecaoMultipla('', 'queimada', opcoes), 'inundacao', opcoes);
    expect(duas).toBe('inundacao,queimada');
    expect(alternarSelecaoMultipla(duas, 'queimada', opcoes)).toBe('inundacao');
    expect(alternarSelecaoMultipla('inundacao', 'inundacao', opcoes)).toBe('');
    expect(lerSelecaoMultipla(undefined)).toEqual([]);
    expect(textoDaSelecaoMultipla(duas, opcoes)).toBe('Inundação; Queimada');
  });

  it('não muda o formato nem a visibilidade dos modelos antigos', () => {
    for (const [codigo, asset] of Object.entries(ASSETS)) {
      if (codigo === 'vistoria_geral_v1') continue;
      expect(flattenPerguntas(asset).some(item => 'multiplaSelecao' in item)).toBe(false);
    }
    const condicional = { ...pergunta('vg_foto'), mostrarQuando: { perguntaId: 'q', respostaIds: ['nao_viavel'] } };
    expect(perguntaEstaVisivel(condicional, { q: 'nao_viavel' })).toBe(true);
    expect(perguntaEstaVisivel(condicional, { q: 'nao' })).toBe(false);
    expect(perguntaEstaVisivel(condicional, {})).toBe(false);
  });
});

const BRASAO = 'data:image/webp;base64,UklGRg==';
const traco = [{ points: [{ x: 0.1, y: 0.5 }, { x: 0.4, y: 0.3 }, { x: 0.8, y: 0.6 }] }];
const respostas = (extra: Record<string, string> = {}) => JSON.stringify({ vg_parecer: 'Parecer fictício.', vg_risco: 'r2', ...extra });
const corpo = (html: string) => html.slice(html.indexOf('<body>'));
const bloco = (html: string, funcao: string) => corpo(html).match(new RegExp(`<div class="assinatura" data-funcao="${funcao}">([\\s\\S]*?)</div></div>`))?.[0] ?? '';

describe('PDF da vistoria geral', () => {
  it('segue o papel: cabeçalho, identificação, todas as ocorrências, parecer em parágrafos, sem risco', async () => {
    const html = await buildLaudoHtml({
      ...base, bairro: 'Bairro Modelo', responsavelNome: 'Solicitante Exemplo', latitude: -10, longitude: -50,
      protocolo: 'TCS-XXX-2026-000001',
      respostasJson: respostas({
        vg_ocorrencias: 'ameaca_escor_pedra,inundacao,outros', vg_ocorrencias_outros: 'Queda de poste',
        vg_parecer: 'Primeiro parágrafo <b>.\n\nSegundo parágrafo.',
      }),
    });
    const texto = corpo(html);
    for (const trecho of [
      'Defesa Civil de Cidade Exemplo', 'Atendente:</strong> Agente Exemplo', 'Solicitante:</strong> Solicitante Exemplo',
      'Endereço:</strong> Rua das Flores Fictícias, 100 - Bairro Modelo', '-10.00000 e -50.00000', 'Data:</strong>',
      '( X ) Ameaça de escorregamento de:', '( X ) Pedra', '( X ) Inundação', '( X ) Outros: Queda de poste',
      '<p class="paragrafo inteiro">Primeiro parágrafo &lt;b&gt;.</p>', '<p class="paragrafo inteiro">Segundo parágrafo.</p>',
    ]) expect(texto).toContain(trecho);
    expect(texto.match(/\( X \)/g)).toHaveLength(4);
    expect(texto.match(/class="(opcao|marcada)"/g)).toHaveLength(20);
    expect(texto).not.toMatch(/R[1-4]\b|[Rr]isco|Pontua|pontos|pts|Recomendação|Classificação/);
  });

  it('usa o brasão e os textos informados; sem eles, o padrão e nenhuma frase', async () => {
    const padrao = await buildLaudoHtml({ ...base, respostasJson: respostas() });
    expect(corpo(padrao)).not.toContain('class="frase"');
    expect(corpo(padrao)).not.toContain('class="orgao"');
    const proprio = await buildLaudoHtml({
      ...base, respostasJson: respostas(),
      identidade: { crestDataUri: BRASAO, title: 'Defesa Civil Exemplo', motto: 'Frase fictícia', agencyLine: 'Prefeitura Exemplo – COMPDEC' },
    });
    for (const trecho of [BRASAO, 'Defesa Civil Exemplo', '“Frase fictícia”', 'Prefeitura Exemplo – COMPDEC']) expect(proprio).toContain(trecho);
    const invalido = await buildLaudoHtml({ ...base, respostasJson: respostas(), identidade: { crestDataUri: 'https://exemplo.invalid/x.png' } });
    expect(invalido).not.toContain('exemplo.invalid');
  });

  it('não corta um parecer longo', async () => {
    const longo = Array.from({ length: 200 }, (_, i) => `Parágrafo ${i + 1} ${'x'.repeat(80)}`).join('\n');
    const html = await buildLaudoHtml({ ...base, respostasJson: respostas({ vg_parecer: longo }) });
    expect(html.match(/<p class="paragrafo( inteiro)?">/g)).toHaveLength(200);
    expect(html).toContain('Parágrafo 200 ');
  });

  const nomes = { vg_engenheiro_nome: 'Engenheira Fictícia', vg_engenheiro_crea: 'UF-000000', vg_coordenador_nome: 'Coordenador Fictício' };
  const assinado = (assinanteFuncao: LaudoData['assinanteFuncao'], assinanteNome = 'Agente Exemplo') => buildLaudoHtml({
    ...base, respostasJson: respostas(nomes), agentSignatureStrokes: traco, assinanteFuncao, assinanteNome,
  });

  const funcoes = (html: string) => [...corpo(html).matchAll(/data-funcao="(\w+)"/g)].map(item => item[1]);

  it.each(['engenheiro', 'coordenador'] as const)('quem assina como %s: só os dois blocos, traço só no dele', async funcao => {
    const html = await assinado(funcao);
    expect(funcoes(html)).toEqual(['engenheiro', 'coordenador']);
    expect(bloco(html, funcao)).toContain('<path');
    expect(bloco(html, funcao)).toContain('Agente Exemplo');
    expect(corpo(html).match(/<path/g)).toHaveLength(1);
  });

  it('quem não é nenhum dos dois assina num bloco próprio, com o cargo das outras vistorias', async () => {
    const html = await assinado('vistoriador');
    expect(funcoes(html)).toEqual(['vistoriador', 'engenheiro', 'coordenador']);
    expect(bloco(html, 'vistoriador')).toContain('<path');
    expect(bloco(html, 'vistoriador')).toContain('Vistoriador de Proteção e Defesa Civil');
    expect(corpo(html).match(/<path/g)).toHaveLength(1);
    expect(bloco(html, 'engenheiro')).toContain('CREA UF-000000');
  });

  it('nunca assina sob o nome digitado de outra pessoa, nem leva o CREA dela', async () => {
    const html = await assinado('engenheiro');
    expect(corpo(html)).not.toMatch(/Engenheira Fictícia|UF-000000/);
  });

  it('o CREA de quem assina sai: o digitado na vistoria ou o informado na hora', async () => {
    expect(bloco(await assinado('engenheiro', 'engenheira ficticia'), 'engenheiro')).toContain('CREA UF-000000');
    const semNome = await buildLaudoHtml({
      ...base, respostasJson: respostas({ vg_engenheiro_crea: 'UF-111111' }),
      agentSignatureStrokes: traco, assinanteFuncao: 'engenheiro', assinanteNome: 'Agente Exemplo',
    });
    expect(bloco(semNome, 'engenheiro')).toContain('CREA UF-111111');
    const informado = await buildLaudoHtml({
      ...base, respostasJson: respostas(nomes), agentSignatureStrokes: traco,
      assinanteFuncao: 'engenheiro', assinanteNome: 'Agente Exemplo', assinanteCrea: 'UF-222222',
    });
    expect(bloco(informado, 'engenheiro')).toContain('CREA UF-222222');
  });

  it('sem função ou sem nome de quem assina, as linhas digitadas ficam em branco', async () => {
    const html = await buildLaudoHtml({ ...base, respostasJson: respostas(nomes), agentSignatureStrokes: traco });
    expect(corpo(html)).not.toContain('<path');
    expect(funcoes(html)).toEqual(['engenheiro', 'coordenador']);
  });

  it('com um nome só, um bloco; sem nenhum, a linha do atendente', async () => {
    const um = await buildLaudoHtml({ ...base, respostasJson: respostas({ vg_coordenador_nome: 'Coordenador Fictício' }) });
    expect(funcoes(um)).toEqual(['coordenador']);
    const nenhum = await buildLaudoHtml({ ...base, respostasJson: respostas() });
    expect(funcoes(nenhum)).toEqual(['vistoriador']);
    expect(bloco(nenhum, 'vistoriador')).toContain('Agente Exemplo');
  });

  it('protocolo e página em todas as folhas; onde o motor não numera, o protocolo fecha o texto', async () => {
    const dados = { ...base, protocolo: 'TCS-XXX-2026-000001', respostasJson: respostas() };
    const comRodape = await buildLaudoHtml(dados);
    expect(comRodape).toContain('counter(page) " de " counter(pages)');
    expect(comRodape).toMatch(/@bottom-left \{ content: "Protocolo TCS-XXX-2026-000001"/);
    expect(corpo(comRodape)).not.toContain('class="fecho"');
    const semRodape = await buildLaudoHtml({ ...dados, rodapeNoTexto: true });
    expect(semRodape).not.toContain('counter(page)');
    expect(corpo(semRodape)).toContain('<div class="fecho">Protocolo TCS-XXX-2026-000001</div>');
  });

  it('local sem endereço mostra a referência, sem rua inventada', async () => {
    const html = await buildLaudoHtml({
      ...base, endereco: 'Estrada rural após a ponte (exemplo)', latitude: -10, longitude: -50,
      respostasJson: respostas({ vg_local_referencia: 'Estrada rural após a ponte (exemplo)' }),
    });
    expect(corpo(html)).toContain('Local:</strong> Estrada rural após a ponte (exemplo)</div>');
  });

  it('modelo antigo continua com o relatório técnico', async () => {
    const html = await buildLaudoHtml({ ...base, formularioId: 'vistoria_deslizamento_v3', respostasJson: '{}' });
    expect(html).toContain('Relatório Técnico de Vistoria');
    expect(html).not.toContain('OCORRÊNCIAS');
  });
});

describe('local sem endereço', () => {
  it('descreve pela referência só quando não há rua nem bairro', () => {
    expect(descreverEndereco('Rua X', '10', 'Centro', 'Ponte')).toBe('Rua X, 10 - Centro');
    expect(descreverEndereco('', '', '', 'Ponte')).toBe('Ponte');
    expect(descreverEndereco('', '', '')).toBe('');
    expect(referenciaDoLocal('{"vg_local_referencia":" Ponte "}')).toBe('Ponte');
    expect(referenciaDoLocal('inválido')).toBe('');
  });
});
