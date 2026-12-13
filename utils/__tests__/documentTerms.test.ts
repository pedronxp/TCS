import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  cpfValido,
  dadosDoNotificado,
  DEFAULT_DOCUMENT_TERMS,
  erroDoCpf,
  fetchDocumentTerms,
  parseDocumentTerms,
} from '../documentTerms';
import { buildTermoInterdicaoHtml } from '../laudoPdfBuilder';

const mockRpc = jest.fn();
jest.mock('../supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn(async (key: string) => store.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { store.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { store.delete(key); }),
    clear: jest.fn(async () => store.clear()),
  };
});

const linha = { term_key: 'interdiction_term', enabled: false, require_cpf: true, title: 'Termo', settings: {} };
const notificado = {
  nomeNotificado: 'Morador', cpfNotificado: '529.982.247-25', enderecoRua: 'Rua', enderecoNumero: '1',
  complemento: '', bairro: 'Centro', cidade: 'Cidade', telefone: '',
};
const laudo = {
  id: 'vistoria-1', nivelRisco: 'r4', pontuacaoTotal: 8, endereco: 'Rua', municipio: 'Cidade',
  dataVistoria: null, agenteNome: 'Agente',
};

beforeEach(async () => {
  mockRpc.mockReset();
  await AsyncStorage.clear();
});

describe('configuração dos modelos', () => {
  it('sem configuração mantém os modelos ligados e o CPF desligado', () => {
    for (const rows of [null, [], [{ term_key: 'modelo_desconhecido', enabled: false }]]) {
      expect(parseDocumentTerms(rows)).toEqual(DEFAULT_DOCUMENT_TERMS);
    }
    expect(DEFAULT_DOCUMENT_TERMS.interdiction_term).toMatchObject({ enabled: true, requireCpf: false });
  });

  it('usa o último valor quando a rede falha', async () => {
    mockRpc.mockResolvedValueOnce({ data: [linha], error: null });
    await fetchDocumentTerms('agente');
    mockRpc.mockRejectedValueOnce(new Error('sem rede'));
    const terms = await fetchDocumentTerms('agente');
    expect(terms.interdiction_term).toMatchObject({ enabled: false, requireCpf: true });
    expect(terms.inspection_report.enabled).toBe(true);
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: '', message: 'fetch failed' } });
    expect((await fetchDocumentTerms('agente')).interdiction_term.requireCpf).toBe(true);
  });

  it('função inexistente no banco vale como sem configuração', async () => {
    mockRpc.mockResolvedValueOnce({ data: [linha], error: null });
    await fetchDocumentTerms('agente');
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'function not found' } });
    expect(await fetchDocumentTerms('agente')).toEqual(DEFAULT_DOCUMENT_TERMS);
    mockRpc.mockRejectedValueOnce(new Error('sem rede'));
    expect(await fetchDocumentTerms('agente')).toEqual(DEFAULT_DOCUMENT_TERMS);
  });
});

describe('CPF no termo de interdição', () => {
  it('confere os dígitos só quando o CPF é exigido', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('529.982.247-24')).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(erroDoCpf('', true)).toBe('Campo obrigatório');
    expect(erroDoCpf('123', true)).toBe('CPF inválido');
    expect(erroDoCpf('', false)).toBeUndefined();
  });

  it('com o CPF desligado ele não entra no registro nem no PDF', () => {
    const dados = dadosDoNotificado(notificado, false);
    expect(dados.cpfNotificado).toBe('');
    const html = buildTermoInterdicaoHtml(laudo, dados);
    expect(html).not.toContain('CPF');
    expect(html).not.toContain('529.982');
  });

  it('com o CPF exigido ele sai no termo', () => {
    const html = buildTermoInterdicaoHtml(laudo, dadosDoNotificado(notificado, true));
    expect(html).toContain('CPF');
    expect(html).toContain('529.982.247-25');
  });
});
