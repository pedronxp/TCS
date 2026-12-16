import { createHmac } from 'crypto';
import { isServiceRoleRequest } from '../../supabase/functions/_shared/serviceCaller';

const SECRET = 'segredo-de-teste';
const URL_BASE = 'https://projeto.test';
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const sign = (input: string) => createHmac('sha256', SECRET).update(input).digest('base64url');
const jwt = (payload: object) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}`;
const signed = (payload: object) => `${jwt(payload)}.${sign(jwt(payload))}`;

// Faz o papel do servidor de autenticação: confere a assinatura e o papel.
const server = jest.fn(async (_url: unknown, init?: { headers?: Record<string, string> }) => {
  const [head, body, signature] = (init?.headers?.Authorization ?? '').replace('Bearer ', '').split('.');
  const valid = signature === sign(`${head}.${body}`) && JSON.parse(Buffer.from(body, 'base64url').toString()).role === 'service_role';
  return { status: valid ? 200 : 403 } as Response;
});
const check = (token: string | null, key = 'chave-do-ambiente', fetcher: typeof fetch = server as unknown as typeof fetch) =>
  isServiceRoleRequest(token === null ? null : `Bearer ${token}`, key, URL_BASE, fetcher);

beforeEach(() => server.mockClear());

it('aceita a chave do ambiente sem consultar, e outra chave de serviço assinada de verdade', async () => {
  await expect(check('chave-do-ambiente')).resolves.toBe(true);
  expect(server).not.toHaveBeenCalled();
  await expect(check(signed({ role: 'service_role' }))).resolves.toBe(true);
});

it('recusa o token montado à mão com service_role e assinatura falsa', async () => {
  await expect(check(`${jwt({ role: 'service_role' })}.assinatura-falsa`)).resolves.toBe(false);
  expect(server).toHaveBeenCalledTimes(1);
});

it('recusa outros papéis e lixo, sem consultar o servidor', async () => {
  for (const token of [signed({ role: 'anon' }), signed({ role: 'authenticated' }), 'a.!!.c', 'abc', '', null]) {
    await expect(check(token)).resolves.toBe(false);
  }
  await expect(check('', '')).resolves.toBe(false);
  expect(server).not.toHaveBeenCalled();
});

it('falha na conferência recusa', async () => {
  const offline = jest.fn().mockRejectedValue(new Error('rede'));
  const failing = jest.fn().mockResolvedValue({ status: 500 });
  await expect(check(signed({ role: 'service_role' }), 'chave-do-ambiente', offline as unknown as typeof fetch)).resolves.toBe(false);
  await expect(check(signed({ role: 'service_role' }), 'chave-do-ambiente', failing as unknown as typeof fetch)).resolves.toBe(false);
});
