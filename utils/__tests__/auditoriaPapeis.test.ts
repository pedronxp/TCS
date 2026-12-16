import { contarPorPapel, PAPEIS_AUDITORIA, passaNoPapel } from '../auditoriaPapeis';

const logs = [
  { ator_role: 'agent' }, { ator_role: 'agent' }, { ator_role: 'admin' },
  { ator_role: 'master_admin' }, { ator_role: 'master_admin' }, { ator_role: 'master_admin' },
  { ator_role: 'supervisor' }, { ator_role: null },
];

describe('papéis da Auditoria global', () => {
  it('conta agentes pelo valor gravado no banco (agent), não por "agente"', () => {
    expect(contarPorPapel(logs, 'agent')).toBe(2);
    expect(logs.filter(l => passaNoPapel(l, 'agent'))).toHaveLength(2);
  });

  it('dá opção própria a admin e master_admin, com o rótulo Agente mantido', () => {
    expect(PAPEIS_AUDITORIA.map(p => p.value)).toEqual(['admin', 'agent', 'supervisor', 'master_admin']);
    expect(PAPEIS_AUDITORIA.find(p => p.value === 'agent')?.rotulo).toBe('Agente');
    expect(contarPorPapel(logs, 'master_admin')).toBe(3);
    expect(contarPorPapel(logs, 'admin')).toBe(1);
  });

  it('"Todos" deixa passar qualquer papel, inclusive sem papel', () => {
    expect(logs.filter(l => passaNoPapel(l, 'todos'))).toHaveLength(logs.length);
  });
});
