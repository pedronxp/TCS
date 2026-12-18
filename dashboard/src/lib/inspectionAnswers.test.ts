import { describe, expect, it } from 'vitest';
import { inspectionAnswers } from './inspectionAnswers';

describe('respostas do formulário no painel', () => {
  it('mostra a Vistoria Geral, que não pontua, com o texto das perguntas', () => {
    const { answers, unknown } = inspectionAnswers(
      { formularioSystemCode: 'vistoria_geral_v1', itens: [] },
      JSON.stringify({ vg_ocorrencias: 'inundacao,alagamento', vg_parecer: 'Parecer fictício.', vg_local_referencia: 'Sítio Exemplo', vg_foto: 'file:///x.jpg' }),
      '11111111-1111-4111-8111-111111111111',
    );
    expect(answers.map((item) => item.question)).toEqual(['Referência do local', 'Quais ocorrências foram observadas?', 'Parecer']);
    expect(answers[1].answer).not.toContain('inundacao,');
    expect(unknown).toBe(0);
  });

  it('usa o texto gravado no cálculo quando ele existe e não repete a resposta', () => {
    const { answers } = inspectionAnswers(
      { itens: [{ perguntaId: 'vg_parecer', pergunta: 'Parecer de antes', resposta: 'Texto de antes' }] },
      { vg_parecer: 'cru' }, 'vistoria_geral_v1',
    );
    expect(answers).toEqual([{ group: '', question: 'Parecer de antes', answer: 'Texto de antes', note: null }]);
  });

  it('mostra o nome atual do nível gravado por versões antigas do aplicativo', () => {
    const { answers } = inspectionAnswers(
      { itens: [{ perguntaId: 'vg_risco', pergunta: 'Como você classifica o risco?', respostaId: 'r3', resposta: 'R3 — Risco médio' }] },
      null, 'vistoria_geral_v1',
    );
    expect(answers[0].answer).toBe('R3 — Risco alto');
  });

  it('conta, sem mostrar o código interno, a resposta de pergunta desconhecida', () => {
    expect(inspectionAnswers(null, { abc_123: 'sim' }, 'formulario-da-prefeitura')).toEqual({ answers: [], unknown: 1 });
    expect(inspectionAnswers('{quebrado', null, null)).toEqual({ answers: [], unknown: 0 });
  });
});
