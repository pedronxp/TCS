import { isServiceRoleRequest } from '../../supabase/functions/_shared/serviceCaller';

const jwt = (payload: object) => `a.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.c`;

it('aceita a chave do ambiente ou outro JWT de serviço, e mais nada', () => {
  expect(isServiceRoleRequest('Bearer chave-do-ambiente', 'chave-do-ambiente')).toBe(true);
  expect(isServiceRoleRequest(`Bearer ${jwt({ role: 'service_role' })}`, 'outra')).toBe(true);
  expect(isServiceRoleRequest(`Bearer ${jwt({ role: 'anon' })}`, 'outra')).toBe(false);
  expect(isServiceRoleRequest(`Bearer ${jwt({ role: 'authenticated' })}`, 'outra')).toBe(false);
  expect(isServiceRoleRequest('Bearer a.!!.c', 'outra')).toBe(false);
  expect(isServiceRoleRequest('Bearer ', '')).toBe(false);
  expect(isServiceRoleRequest(null, 'outra')).toBe(false);
});
