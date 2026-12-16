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
  it('só exige a situação encontrada e a classificação, sem texto pré-preenchido', () => {
    expect(perguntas.filter(item => item.obrigatoria).map(item => item.id)).toEqual(['vg_parecer_situacao', 'vg_risco']);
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

describe('PDF da vistoria geral', () => {
  it('traz marcas, parecer em texto, classificação do vistoriador e assinatura, sem pontuação', async () => {
    const html = await buildLaudoHtml({
      ...base, bairro: 'Bairro Modelo', responsavelNome: 'Solicitante Exemplo', observacoesTecnicas: 'Retorno agendado.',
      respostasJson: JSON.stringify({
        vg_ocorrencias: 'ameaca_desab_muro,inundacao,outros', vg_ocorrencias_outros: 'Queda de poste',
        vg_parecer_situacao: 'Situação fictícia <b>', vg_parecer_areas_internas: 'Piso úmido.',
        vg_parecer_area_externa: 'Muro inclinado.', vg_parecer_riscos: 'Queda do muro.',
        vg_parecer_acoes: 'Escorar o muro.', vg_parecer_conclusao: 'Acompanhar.',
        vg_risco: 'r2', vg_recomendacao: 'interdicao_parcial',
      }),
    });
    for (const trecho of [
      'Ameaça de desabamento: muro', 'Inundação', 'Outros: Queda de poste', 'Situação fictícia &lt;b&gt;',
      'Áreas internas.', 'Área externa.', 'Riscos associados.', 'Ações corretivas.', 'Conclusão.',
      'Classificação do vistoriador', 'R2 — Risco baixo', 'Interdição parcial preventiva',
      'Solicitante Exemplo', 'Bairro Modelo', 'Retorno agendado.', 'Agente Exemplo', 'class="assinatura"',
    ]) expect(html).toContain(trecho);
    expect(html).not.toMatch(/Pontua|pontos|pts|Itens Vistoriados|Alagamento/);
  });

  it('com só o obrigatório, não mostra campos em branco', async () => {
    const html = await buildLaudoHtml({
      ...base, respostasJson: JSON.stringify({ vg_parecer_situacao: 'Vistoria sem anormalidade.', vg_risco: 'r1' }), nivelRisco: 'r1',
    });
    expect(html).toContain('R1 — Sem risco');
    expect(html).not.toMatch(/>Ocorrências<|Áreas internas|Área externa|Riscos associados|Ações corretivas|Conclusão|Recomendação|Solicitante|Bairro|Observações|Base Legal|[Nn]ão informad/);
  });

  it('modelo antigo continua com o relatório técnico', async () => {
    const html = await buildLaudoHtml({ ...base, formularioId: 'vistoria_deslizamento_v3', respostasJson: '{}' });
    expect(html).toContain('Relatório Técnico de Vistoria');
    expect(html).not.toContain('Classificação do vistoriador');
  });
});
