import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateSecurePassword, isStrongPassword, translatePasswordError } from './clientPassword';

afterEach(() => vi.restoreAllMocks());

describe('senha do cliente', () => {
  it('o gerador sempre atende à regra do servidor (12+, maiúscula, minúscula e número)', () => {
    for (let index = 0; index < 500; index += 1) {
      const password = generateSecurePassword();
      expect(password).toHaveLength(16);
      expect(isStrongPassword(password)).toBe(true);
    }
    expect(generateSecurePassword(4)).toHaveLength(12);
    expect(new Set(Array.from({ length: 50 }, () => generateSecurePassword())).size).toBe(50);
  });

  it('usa crypto.getRandomValues e nunca Math.random', () => {
    const random = vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('Math.random proibido'); });
    const secure = vi.spyOn(crypto, 'getRandomValues');
    expect(isStrongPassword(generateSecurePassword())).toBe(true);
    expect(secure).toHaveBeenCalled();
    expect(random).not.toHaveBeenCalled();
  });

  it('rejeita senhas que não cumprem a regra', () => {
    expect(isStrongPassword('curta1A')).toBe(false);
    expect(isStrongPassword('semmaiuscula123')).toBe(false);
    expect(isStrongPassword('SEMMINUSCULA123')).toBe(false);
    expect(isStrongPassword('SemNumeroNenhum')).toBe(false);
    expect(isStrongPassword('Valida12345678')).toBe(true);
  });

  it('traduz os erros do servidor sem repetir o texto original', () => {
    expect(translatePasswordError('strong_password_required')).toMatch(/12 ou mais caracteres/);
    expect(translatePasswordError('reason_required')).toMatch(/justificativa/);
    expect(translatePasswordError('aal2_required')).toMatch(/confirmação da sua senha/);
    expect(translatePasswordError('agent_access_management_not_allowed')).toMatch(/permissão/);
    expect(translatePasswordError('agent_not_found_or_not_allowed')).toMatch(/não foi encontrada/);
    const unknown = translatePasswordError(new Error('boom: Segredo123abcDEF'));
    expect(unknown).toMatch(/Não foi possível trocar a senha/);
    expect(unknown).not.toContain('Segredo123abcDEF');
  });
});
