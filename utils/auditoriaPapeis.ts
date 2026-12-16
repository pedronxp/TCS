/** Papéis da Auditoria global: valores como o banco grava em audit_logs.ator_role. */
export type PapelAuditoria = 'todos' | 'admin' | 'agent' | 'supervisor' | 'master_admin';

export const PAPEIS_AUDITORIA: { value: Exclude<PapelAuditoria, 'todos'>; rotulo: string }[] = [
  { value: 'admin', rotulo: 'Admin' },
  { value: 'agent', rotulo: 'Agente' },
  { value: 'supervisor', rotulo: 'Superv.' },
  { value: 'master_admin', rotulo: 'Master' },
];

export function contarPorPapel(logs: { ator_role: string | null }[], papel: Exclude<PapelAuditoria, 'todos'>): number {
  return logs.filter(l => l.ator_role === papel).length;
}

export function passaNoPapel(log: { ator_role: string | null }, papel: PapelAuditoria): boolean {
  return papel === 'todos' || log.ator_role === papel;
}
