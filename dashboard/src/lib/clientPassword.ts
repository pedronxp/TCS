/**
 * Regras e utilitários da troca de senha de cliente pelo painel interno.
 * A regra espelha a do servidor (`mutate_internal_agent_access`, ação `reset_password`):
 * 12+ caracteres, com maiúscula, minúscula e número. Nada aqui grava a senha em lugar algum.
 */

export const PASSWORD_MIN_LENGTH = 12;

export const PASSWORD_RULES: ReadonlyArray<{ id: string; label: string; test: (value: string) => boolean }> = [
  { id: 'length', label: `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres`, test: (value) => value.length >= PASSWORD_MIN_LENGTH },
  { id: 'upper', label: 'Uma letra maiúscula', test: (value) => /[A-Z]/.test(value) },
  { id: 'lower', label: 'Uma letra minúscula', test: (value) => /[a-z]/.test(value) },
  { id: 'digit', label: 'Um número', test: (value) => /\d/.test(value) },
];

export function isStrongPassword(value: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(value));
}

// Sem caracteres ambíguos (0/O, 1/l/I) para facilitar ditar ou digitar a senha.
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';

/** Inteiro uniforme em [0, max) com `crypto.getRandomValues` (rejeição, sem viés de módulo). */
function randomInt(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
}

function pick(alphabet: string): string {
  return alphabet[randomInt(alphabet.length)];
}

/** Gera uma senha forte (padrão 16 caracteres) que sempre atende à regra do servidor. */
export function generateSecurePassword(length = 16): string {
  const size = Math.max(length, PASSWORD_MIN_LENGTH);
  const all = UPPER + LOWER + DIGITS;
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS)];
  while (chars.length < size) chars.push(pick(all));
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1);
    [chars[index], chars[swap]] = [chars[swap], chars[index]];
  }
  return chars.join('');
}

const ERROR_COPY: Array<[string, string]> = [
  ['strong_password_required', 'A senha precisa ter 12 ou mais caracteres, com maiúscula, minúscula e número.'],
  ['reason_required', 'Informe uma justificativa com pelo menos 8 caracteres.'],
  ['aal2_required', 'A confirmação da sua senha expirou. Digite a senha de novo e tente outra vez.'],
  ['agent_access_management_not_allowed', 'Você não tem permissão para trocar a senha de clientes.'],
  ['agent_not_found_or_not_allowed', 'Esta pessoa não foi encontrada neste cliente ou não pode ser alterada por você.'],
  ['agent_access_target_not_found', 'Esta pessoa não foi encontrada. Atualize a página e tente de novo.'],
];

/** Mensagem em português para o erro do servidor. Nunca repete o texto original (não vaza dados). */
export function translatePasswordError(message: unknown): string {
  const text = typeof message === 'string' ? message : message instanceof Error ? message.message : '';
  const match = ERROR_COPY.find(([code]) => text.includes(code));
  return match ? match[1] : 'Não foi possível trocar a senha. Tente novamente em instantes.';
}
