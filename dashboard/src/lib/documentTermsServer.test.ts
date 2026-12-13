import { describe, expect, it } from 'vitest';
import { isMissingFunction, isModelDisabled, stripCpf } from '../../../supabase/functions/_shared/documentTerms';
import { parseDocumentTermRules } from '@/hooks/useDocumentTerms';

describe('regras dos modelos de termo', () => {
  it('padrão seguro: ligados e sem CPF', () => {
    expect(parseDocumentTermRules(null)).toEqual({ report: true, term: true, receipt: true, requireCpf: false });
    expect(isModelDisabled(null, 'inspection_report')).toBe(false);
    expect(isMissingFunction({ code: 'PGRST202' })).toBe(true);
  });

  it('respeita o desligado e o CPF exigido', () => {
    const rows = [{ term_key: 'interdiction_term', enabled: false, require_cpf: true }];
    expect(parseDocumentTermRules(rows)).toMatchObject({ term: false, report: true, requireCpf: true });
    expect(isModelDisabled(rows, 'interdiction_term')).toBe(true);
  });

  it('tira o CPF do relatório, inclusive de respostas em texto', () => {
    const clean = stripCpf({
      cpf: '1', cpfNotificado: '2', nome: 'Ana',
      respostasJson: JSON.stringify({ 'CPF do morador': '3', cpf_responsavel: '4', andar: '2' }),
      itens: [{ pergunta: 'Informe o CPF', resposta: '5' }, { pergunta: 'Há trincas?', resposta: 'Sim' }],
    });
    expect(clean).toEqual({ nome: 'Ana', respostasJson: '{"andar":"2"}', itens: [{ pergunta: 'Há trincas?', resposta: 'Sim' }] });
  });
});
