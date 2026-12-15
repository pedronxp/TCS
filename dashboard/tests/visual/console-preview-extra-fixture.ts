/**
 * Dados fictícios extras para ver na prévia (npm run dev:preview) as telas do console
 * Pessoas e acessos, Tokens de convite, Sessões e dispositivos e Auditoria com conteúdo.
 * Sem esse arquivo ligado, essas RPCs caem no `default: []` de `authenticated-fixture.ts`
 * e as telas mostram só o estado vazio.
 *
 * Como ligar em `vite.dev-preview.config.ts` (perfis owner/developer):
 *   import * as consoleExtra from './tests/visual/console-preview-extra-fixture.ts';
 *   - no ramo `rpc`: const extra = consoleExtra.consoleExtraRpc(rpc); if (extra !== undefined) body = extra;
 *   - antes do ramo `rpc`: tabela `internal_staff` →
 *       else if ((fixture === 'owner' || fixture === 'developer') && path.endsWith('/rest/v1/internal_staff')) body = consoleExtra.internalStaffRows;
 *
 * Todos os nomes, municípios e aparelhos são inventados. Nenhum valor em dinheiro.
 */

const now = Date.now();
const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const daysAgo = (days: number) => minutesAgo(days * 24 * 60);
const inMinutes = (minutes: number) => new Date(now + minutes * 60_000).toISOString();

export const internalStaffRows = [
  { user_id: '71000000-0000-4000-8000-000000000001', role: 'owner', status: 'active', display_name: 'Patrícia Owner', created_at: daysAgo(400), updated_at: daysAgo(3) },
  { user_id: '71000000-0000-4000-8000-000000000002', role: 'developer', status: 'active', display_name: 'Lucas Exemplo', created_at: daysAgo(300), updated_at: daysAgo(1) },
  { user_id: '71000000-0000-4000-8000-000000000003', role: 'developer', status: 'active', display_name: 'Rafaela Modelo', created_at: daysAgo(200), updated_at: daysAgo(8) },
  { user_id: '71000000-0000-4000-8000-000000000004', role: 'support', status: 'active', display_name: 'Camila Suporte', created_at: daysAgo(120), updated_at: daysAgo(2) },
  { user_id: '71000000-0000-4000-8000-000000000005', role: 'auditor', status: 'active', display_name: 'Otávio Auditor', created_at: daysAgo(90), updated_at: daysAgo(20) },
  { user_id: '71000000-0000-4000-8000-000000000006', role: 'support', status: 'suspended', display_name: 'Thiago Exemplo', created_at: daysAgo(60), updated_at: daysAgo(10) },
];

export const staffPermissionOverrides = [
  { staff_user_id: '71000000-0000-4000-8000-000000000002', permission: 'build.approve', effect: 'grant' },
  { staff_user_id: '71000000-0000-4000-8000-000000000004', permission: 'account.recover_invite', effect: 'grant' },
];

const tokenItems = [
  { management_id: 'tk-1', role: 'agent', municipio: 'Cidade Exemplo', created_at: minutesAgo(90), expires_at: inMinutes(1350), used: false, revoked_at: null, status: 'active', created_by_name: 'Joana Exemplo' },
  { management_id: 'tk-2', role: 'supervisor', municipio: 'Cidade Exemplo', created_at: minutesAgo(1500), expires_at: inMinutes(2800), used: false, revoked_at: null, status: 'active', created_by_name: 'Camila Suporte' },
  { management_id: 'tk-3', role: 'admin', municipio: 'Cidade Modelo', created_at: daysAgo(2), expires_at: inMinutes(7000), used: false, revoked_at: null, status: 'active', created_by_name: 'Camila Suporte' },
  { management_id: 'tk-4', role: 'agent', municipio: 'Cidade Exemplo', created_at: daysAgo(3), expires_at: daysAgo(2), used: true, revoked_at: null, status: 'used', created_by_name: 'Rogério Exemplo' },
  { management_id: 'tk-5', role: 'agent', municipio: 'Vila Modelo', created_at: daysAgo(4), expires_at: daysAgo(3), used: false, revoked_at: null, status: 'expired', created_by_name: 'Carla Exemplo' },
  { management_id: 'tk-6', role: 'supervisor', municipio: 'Vila Modelo', created_at: daysAgo(5), expires_at: daysAgo(2), used: false, revoked_at: daysAgo(4), status: 'revoked', created_by_name: 'Camila Suporte' },
];

export const tokenAnalytics = {
  summary: { total: 6, active: 3, used: 1, expired: 1, revoked: 1, created_last_7_days: 6, creator_count: 4 },
  daily: Array.from({ length: 14 }, (_, index) => {
    const date = new Date(now - (13 - index) * 86_400_000).toISOString().slice(0, 10);
    const counts = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 2];
    return { date, count: counts[index] };
  }),
  creators: [
    { name: 'Camila Suporte', total: 3, active: 2, used: 0 },
    { name: 'Joana Exemplo', total: 1, active: 1, used: 0 },
    { name: 'Rogério Exemplo', total: 1, active: 0, used: 1 },
    { name: 'Carla Exemplo', total: 1, active: 0, used: 0 },
  ],
  roles: [{ role: 'agent', count: 3 }, { role: 'supervisor', count: 2 }, { role: 'admin', count: 1 }],
  items: tokenItems,
};

const organization = (name: string) => ({ display_name: name, session_policy: 'replace', session_timeout_minutes: 720, offline_tolerance_minutes: 60 });
const sessionItems = [
  { id: 'ses-1', user_id: '72000000-0000-4000-8000-000000000001', organization_id: 'org-1', device_id: 'dev-1', device_name: 'Galaxy A54', platform: 'android', status: 'active', started_at: minutesAgo(240), last_heartbeat_at: minutesAgo(1), organizations: organization('Prefeitura Exemplo') },
  { id: 'ses-2', user_id: '72000000-0000-4000-8000-000000000002', organization_id: 'org-1', device_id: 'dev-2', device_name: 'Chrome 131', platform: 'web', status: 'active', started_at: minutesAgo(120), last_heartbeat_at: minutesAgo(12), organizations: organization('Prefeitura Exemplo') },
  { id: 'ses-3', user_id: '72000000-0000-4000-8000-000000000003', organization_id: null, device_id: 'dev-3', device_name: 'Moto G54', platform: 'android', status: 'active', started_at: minutesAgo(300), last_heartbeat_at: minutesAgo(60), organizations: null },
  { id: 'ses-4', user_id: '72000000-0000-4000-8000-000000000004', organization_id: 'org-2', device_id: 'dev-4', device_name: 'iPhone 13', platform: 'ios', status: 'active', started_at: minutesAgo(90), last_heartbeat_at: minutesAgo(26), organizations: organization('Prefeitura Modelo') },
  { id: 'ses-5', user_id: '72000000-0000-4000-8000-000000000005', organization_id: 'org-2', device_id: 'dev-5', device_name: 'Redmi Note 11', platform: 'android', status: 'expired', started_at: daysAgo(1), last_heartbeat_at: minutesAgo(1300), ended_at: minutesAgo(1300), end_reason: 'Expirada por inatividade', organizations: organization('Prefeitura Modelo') },
];

export function sessionWorkspace() {
  const active = sessionItems.filter((item) => item.status === 'active');
  return {
    items: sessionItems,
    total: sessionItems.length,
    overview: { active_total: active.length, platforms: { web: 1, android: 2, ios: 1 } },
  };
}

export function sessionDetail(sessionId: string) {
  const session = sessionItems.find((item) => item.id === sessionId) ?? sessionItems[0];
  return {
    session,
    same_device_sessions: [
      { id: session.id, status: session.status, started_at: session.started_at, last_heartbeat_at: session.last_heartbeat_at },
      { id: `${session.id}-anterior`, status: 'expired', started_at: daysAgo(2), last_heartbeat_at: daysAgo(2) },
    ],
  };
}

export const deviceWorkspace = {
  items: [
    { device_key: 'dev-1', device_name: 'Galaxy A54', platform: 'android', active: true, attention: false, latest_status: 'active', last_seen_at: minutesAgo(1), first_seen_at: daysAgo(40), session_count: 12, active_sessions: 1, user_count: 1, organization_count: 1, organization_name: 'Prefeitura Exemplo' },
    { device_key: 'dev-2', device_name: 'Chrome 131', platform: 'web', active: true, attention: false, latest_status: 'active', last_seen_at: minutesAgo(12), first_seen_at: daysAgo(10), session_count: 4, active_sessions: 1, user_count: 1, organization_count: 1, organization_name: 'Prefeitura Exemplo' },
    { device_key: 'dev-3', device_name: 'Moto G54', platform: 'android', active: true, attention: true, latest_status: 'active', last_seen_at: minutesAgo(60), first_seen_at: daysAgo(25), session_count: 7, active_sessions: 1, user_count: 1, organization_count: 0, organization_name: null },
    { device_key: 'dev-5', device_name: 'Redmi Note 11', platform: 'android', active: false, attention: false, latest_status: 'expired', last_seen_at: minutesAgo(1300), first_seen_at: daysAgo(80), session_count: 20, active_sessions: 0, user_count: 2, organization_count: 1, organization_name: 'Prefeitura Modelo' },
  ],
  summary: { total: 4, active: 3, attention: 1, platforms: { android: 3, web: 1, ios: 0 } },
  generated_at: new Date(now).toISOString(),
};

export const auditTimeline = [
  { source: 'internal', event_id: 'aud-0001', event_type: 'configuration.published', entity_type: 'configuration', entity_id: 'risk-rules-v7', actor_name: 'Rafaela Modelo', result: 'allowed', reason: 'Ajuste após vistorias de dezembro', created_at: minutesAgo(20) },
  { source: 'internal', event_id: 'aud-0002', event_type: 'user.block', entity_type: 'user', entity_id: 'staff-thiago', actor_name: 'Patrícia Owner', result: 'allowed', reason: 'Revisão de acesso trimestral', created_at: minutesAgo(45) },
  { source: 'support', event_id: 'aud-0003', event_type: 'customer.sensitive.read', entity_type: 'organization', entity_id: 'org-1', actor_name: 'Camila Suporte', result: 'denied', reason: 'Sem permissão para o papel Suporte', created_at: minutesAgo(90) },
  { source: 'internal', event_id: 'aud-0004', event_type: 'session.revoke', entity_type: 'active_session', entity_id: 'ses-9', actor_name: 'Camila Suporte', result: 'allowed', reason: 'Aparelho perdido em campo', created_at: minutesAgo(180) },
  { source: 'technical', event_id: 'aud-0005', event_type: 'telemetry.sync.error', entity_type: 'technical_event', entity_id: 'evt-7', actor_name: 'Sistema', result: 'failed', reason: 'Falha de rede persistente', created_at: daysAgo(2) },
  { source: 'internal', event_id: 'aud-0006', event_type: 'password.reset', entity_type: 'user', entity_id: 'user-ana', actor_name: 'Ana Exemplo', result: 'allowed', reason: 'Solicitada pela própria pessoa', created_at: daysAgo(3) },
];

/** Resposta extra por RPC; `undefined` deixa o fixture principal responder. */
export function consoleExtraRpc(name: string, payload: Record<string, unknown> = {}): unknown {
  switch (name) {
    case 'list_internal_staff_permission_overrides':
      return staffPermissionOverrides;
    case 'get_internal_token_analytics':
      return tokenAnalytics;
    case 'get_internal_session_workspace':
      return sessionWorkspace();
    case 'get_internal_session_detail':
      return sessionDetail(String(payload.p_session_id ?? ''));
    case 'get_internal_device_workspace':
      return deviceWorkspace;
    case 'list_internal_audit_timeline':
      return auditTimeline;
    default:
      return undefined;
  }
}
