import type { Page, Route } from '@playwright/test';
import { installMapTilesFixture } from './map-tiles-fixture';

export type InternalRole = 'owner' | 'developer';

const apiOrigin = 'https://visual-regression.invalid';
const fixedNow = '2026-07-28T15:00:00.000Z';
const userId = '00000000-0000-4000-8000-000000000001';

const permissions = [
  'console.read',
  'dashboard.executive.read',
  'dashboard.technical.read',
  'customer.read',
  'customer.sensitive.read',
  'customer.sensitive.request',
  'customer.write',
  'commercial.read',
  'commercial.write',
  'support.read',
  'support.write',
  'session.read',
  'session.terminate',
  'staff.read',
  'staff.manage',
  'audit.read',
  'technical.read',
  'technical.write',
  'build.request',
  'build.approve',
  'configuration.prepare',
  'configuration.publish',
] as const;

/**
 * As suítes do Playwright mantêm as permissões originais (as capturas de referência dependem delas).
 * Fora do Playwright (prévia `npm run dev:preview`), o owner recebe também as permissões que tem no sistema.
 */
const ownerExtraPermissions = [
  'protocol.read', 'protocol.rotate', 'account.approve', 'account.lock', 'account.recover_invite',
  'token.manage', 'notification.manage', 'communication.manage', 'whatsapp.read', 'whatsapp.recover',
  'whatsapp.manage', 'ia.read', 'ia.manage',
] as const;
const previewFullPermissions = process.env.TEST_WORKER_INDEX === undefined;

export const user = {
  id: userId,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'visual@tcs.local',
  email_confirmed_at: fixedNow,
  phone: '',
  confirmed_at: fixedNow,
  last_sign_in_at: fixedNow,
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  identities: [],
  created_at: fixedNow,
  updated_at: fixedNow,
  is_anonymous: false,
};

function accessToken() {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    aud: 'authenticated',
    exp: 4_102_444_800,
    iat: 1_753_718_400,
    role: 'authenticated',
    sub: userId,
  })}.visual-fixture`;
}

export function session() {
  return {
    access_token: accessToken(),
    refresh_token: 'visual-regression-refresh-token',
    expires_in: 2_349_000_000,
    expires_at: 4_102_444_800,
    token_type: 'bearer',
    user,
  };
}

function profile(role: InternalRole) {
  return {
    id: `visual-${role}`,
    user_id: userId,
    display_name: role === 'owner' ? 'Patrícia Owner' : 'Daniel Developer',
    role,
    status: 'active',
    permissions: previewFullPermissions && role === 'owner' ? [...permissions, ...ownerExtraPermissions] : permissions,
    assurance_level: 'aal2',
  };
}

function dashboard(role: InternalRole) {
  if (role === 'developer') {
    return {
      kind: 'technical',
      metrics: [
        { key: 'builds_running', label: 'Builds em execução', value: 1 },
        { key: 'builds_failed', label: 'Builds com falha', value: 0 },
        { key: 'sync', label: 'Alertas de sincronização', value: 2 },
        { key: 'storage', label: 'Alertas de armazenamento', value: 0 },
        { key: 'errors', label: 'Erros críticos', value: 0 },
      ],
      attention: [],
      release: {
        published_version: '2.17.0',
        minimum_version: '2.15.0',
        development_version: '2.18.0-rc.3',
      },
    };
  }
  return {
    kind: 'executive',
    metrics: [
      { key: 'customers', label: 'Clientes cadastrados', value: 148 },
      { key: 'subscriptions', label: 'Assinaturas vigentes', value: 143 },
      { key: 'renewals', label: 'Renovações em 30 dias', value: 8 },
      { key: 'past_due', label: 'Assinaturas em risco', value: 3 },
      { key: 'support', label: 'Chamados abertos', value: 12 },
      { key: 'sla', label: 'SLA vencido', value: 1 },
      { key: 'onboarding', label: 'Onboardings ativos', value: 4 },
    ],
    attention: [],
    release: null,
  };
}

const customerDetail = {
  customer: {
    customer_id: 'organization:aurora',
    kind: 'organization',
    subject_id: 'organization-aurora',
    display_name: 'Prefeitura de Aurora',
    legal_name: 'Município de Aurora',
    municipality_name: 'Aurora',
    state_code: 'SP',
    status: 'active',
    contact_name: 'Marina Costa',
    contact_email: 'marina@aurora.sp.gov.br',
    contract_reference: 'TCS-AURORA-2026',
    session_policy: 'block',
    session_timeout_minutes: 720,
    offline_tolerance_minutes: 60,
    created_at: '2025-03-01T12:00:00.000Z',
    updated_at: fixedNow,
    last_access_at: fixedNow,
  },
  subscription: null,
  usage: [],
  users: [{
    id: 'membership-agent-7',
    user_id: '00000000-0000-4000-8000-000000000007',
    name: 'Marina Alves',
    email: 'marina@aurora.sp.gov.br',
    role: 'agent',
    status: 'active',
    joined_at: '2026-01-01T12:00:00.000Z',
    last_login: fixedNow,
  }],
  sessions: [],
  inspections: [],
  tickets: [],
  onboarding: null,
  audit: [],
  can_view_sensitive: true,
};

const customerOperations = {
  appointments: [
    {
      id: 'appointment-web',
      title: 'Vistoria preventiva no Centro',
      status: 'pendente',
      scheduled_at: '2026-08-03T13:30:00.000Z',
      agent_name: 'Marina Alves',
      address: 'Praça Central, 100',
      latitude: -1.4558,
      longitude: -48.5044,
      origin: 'web',
    },
    {
      id: 'appointment-app',
      title: 'Retorno de acompanhamento',
      status: 'concluido',
      scheduled_at: '2026-07-22T16:00:00.000Z',
      agent_name: 'Marina Alves',
      address: 'Rua das Mangueiras, 42',
      latitude: -1.462,
      longitude: -48.49,
      origin: 'app',
    },
  ],
  map_points: [
    { id: 'map-1', protocol: 'TCS-2026-041', risk: 'r1', status: 'completed', occurred_at: fixedNow, latitude: -1.4558, longitude: -48.5044, address: 'Praça Central, 100' },
    { id: 'map-2', protocol: 'TCS-2026-038', risk: 'r3', status: 'completed', occurred_at: '2026-07-24T15:00:00.000Z', latitude: -1.462, longitude: -48.49, address: 'Rua das Mangueiras, 42' },
    { id: 'map-3', protocol: 'TCS-2026-030', risk: 'r4', status: 'completed', occurred_at: '2026-07-20T15:00:00.000Z', latitude: -1.443, longitude: -48.512, address: 'Avenida Norte, 18' },
  ],
  documents: [
    { id: 'inspection-1', inspection_id: 'inspection-1', protocol: 'TCS-2026-041', risk: 'r3', occurred_at: fixedNow, generated_at: fixedNow, storage_location: 'supabase', document_status: 'available', downloadable: true, can_generate: true },
    { id: 'inspection-2', inspection_id: 'inspection-2', protocol: 'TCS-2026-030', risk: 'r4', occurred_at: '2026-07-20T15:00:00.000Z', generated_at: '2026-07-20T15:00:00.000Z', storage_location: 'supabase', document_status: 'available', downloadable: true, can_generate: true },
    { id: 'inspection-3', inspection_id: 'inspection-3', protocol: 'TCS-2026-028', risk: 'r2', occurred_at: '2026-07-18T15:00:00.000Z', generated_at: null, storage_location: 'supabase', document_status: 'pending_generation', downloadable: false, can_generate: true },
  ],
  reports: [],
};

const agentSummary = {
  agent: {
    user_id: 'agent-7',
    name: 'Marina Alves',
    email: null,
    phone: null,
    role: 'agent',
    membership_status: 'active',
    effective_access: 'active',
    joined_at: '2026-01-01T12:00:00.000Z',
    last_login: fixedNow,
    customer_name: 'Prefeitura de Aurora',
    plan_name: 'Municipal',
  },
  period: {
    from: '2026-06-28T00:00:00.000Z',
    to: fixedNow,
    comparison_from: '2026-05-28T00:00:00.000Z',
    comparison_to: '2026-06-28T00:00:00.000Z',
  },
  metrics: {
    inspections: 61,
    previous_inspections: 50,
    active_days: 18,
    last_inspection_at: fixedNow,
    geolocated: 54,
    geolocated_percent: 88.5,
    document_complete: 40,
    document_complete_percent: 65.6,
    risk_distribution: { r1: 10, r2: 20, r3: 20, r4: 11 },
  },
  activity_by_day: [{ day: '2026-07-28', total: 4 }],
  last_session: null,
  last_technical_activity: null,
  can_view_sensitive: false,
};

const protocolAgents = [
  { user_id: '00000000-0000-4000-8000-0000000000a1', name: 'Agente Exemplo Um', inspection_count: 3 },
  { user_id: '00000000-0000-4000-8000-0000000000a2', name: 'Agente Exemplo Dois', inspection_count: 2 },
];
const protocolItems = [
  { id: '00000000-0000-4000-8000-0000000000b1', protocol: 'EXE-2026-000041', series: 'EXE', year: 2026, sequence: 41, organization_id: '00000000-0000-4000-8000-0000000000c1', agent_user_id: protocolAgents[0].user_id, city: 'Cidade Exemplo', agent_name: 'Agente Exemplo Um', inspected_at: '2026-10-10T13:20:00Z', status: 'concluida', risk_level: 'r3', has_laudo: true, has_report: true, subject_kind: 'municipal' },
  { id: '00000000-0000-4000-8000-0000000000b2', protocol: 'EXE-2026-000040', series: 'EXE', year: 2026, sequence: 40, organization_id: '00000000-0000-4000-8000-0000000000c1', agent_user_id: protocolAgents[1].user_id, city: 'Cidade Exemplo', agent_name: 'Agente Exemplo Dois', inspected_at: '2026-10-09T16:05:00Z', status: 'em_andamento', risk_level: 'r1', has_laudo: false, has_report: false, subject_kind: 'municipal' },
  { id: '00000000-0000-4000-8000-0000000000b3', protocol: 'IND-2026-000007', series: 'IND', year: 2026, sequence: 7, organization_id: null, agent_user_id: protocolAgents[0].user_id, city: 'Agente individual', agent_name: 'Agente Exemplo Um', inspected_at: '2026-10-08T11:40:00Z', status: 'concluida', risk_level: 'r4', has_laudo: true, has_report: false, subject_kind: 'individual' },
];
const protocolSeries = [
  { id: '00000000-0000-4000-8000-0000000000d1', organization_id: '00000000-0000-4000-8000-0000000000c1', organization: 'Prefeitura Exemplo', municipality: 'Cidade Exemplo', code: 'EXE', active: true, current_sequence: 41 },
  { id: '00000000-0000-4000-8000-0000000000d2', organization_id: '00000000-0000-4000-8000-0000000000c2', organization: 'Prefeitura Modelo', municipality: 'Cidade Modelo', code: 'MOD', active: true, current_sequence: 12 },
];
const protocolInspection = {
  id: protocolItems[0].id, protocol: protocolItems[0].protocol, status: 'concluida', risk_level: 'r3', score: 62,
  occurred_at: '2026-10-10T13:20:00Z', organization: 'Prefeitura Exemplo', municipality: 'Cidade Exemplo',
  agent_name: 'Agente Exemplo Um', responsible_name: 'Responsável Exemplo', form_id: 'vistoria-geral', form_version: 4,
  synchronized: true, photo_count: 3, photo_urls: [], media_status: null, address: 'Rua Exemplo, 100', can_view_sensitive: false,
  answers: null, documents: { laudo: true, report: true, term: false },
  timeline: [
    { kind: 'created', label: 'Vistoria registrada no app', detail: 'Agente Exemplo Um', occurred_at: '2026-10-10T13:20:00Z' },
    { kind: 'synced', label: 'Dados sincronizados', occurred_at: '2026-10-10T13:42:00Z' },
    { kind: 'document', label: 'Laudo emitido', occurred_at: '2026-10-10T14:10:00Z' },
  ],
};
const accountLinksOverview = {
  accounts: [
    { user_id: '00000000-0000-4000-8000-0000000000e1', email: 'pessoa.um@exemplo.invalid', name: 'Pessoa Exemplo Um', has_profile: true, situation: 'unlinked', staff_role: null, organization_name: null, member_role: null, subscription_id: null, subscription_status: null, ends_at: null, plan_name: null, last_sign_in_at: '2026-10-11T12:00:00Z', last_inspection_at: '2026-10-09T10:00:00Z', inspection_count: 5, orphan_count: 5, test_inspection_count: 0, duplicate_ids: ['00000000-0000-4000-8000-0000000000e6'], cities: [{ city: 'Cidade Exemplo', total: 5, orphan: 5 }] },
    { user_id: '00000000-0000-4000-8000-0000000000e6', email: 'pessoa.um.b@exemplo.invalid', name: 'Pessoa Exemplo Um', has_profile: true, situation: 'unlinked', staff_role: null, organization_name: null, member_role: null, subscription_id: null, subscription_status: null, ends_at: null, plan_name: null, last_sign_in_at: '2026-10-11T12:00:00Z', last_inspection_at: '2026-10-09T10:00:00Z', inspection_count: 2, orphan_count: 2, test_inspection_count: 0, duplicate_ids: ['00000000-0000-4000-8000-0000000000e1'], cities: [{ city: 'Cidade Exemplo', total: 2, orphan: 2 }] },
    { user_id: '00000000-0000-4000-8000-0000000000e2', email: 'pessoa.dois@exemplo.invalid', name: 'Pessoa Exemplo Dois', has_profile: true, situation: 'individual_active', staff_role: null, organization_name: null, member_role: null, subscription_id: '00000000-0000-4000-8000-0000000000f1', subscription_status: 'active', ends_at: '2027-03-01T00:00:00Z', plan_name: 'Individual', last_sign_in_at: '2026-10-12T08:30:00Z', last_inspection_at: '2026-10-12T08:00:00Z', inspection_count: 12, orphan_count: 0, test_inspection_count: 0, duplicate_ids: [], cities: [{ city: 'Cidade Modelo', total: 12, orphan: 0 }] },
    { user_id: '00000000-0000-4000-8000-0000000000e3', email: 'pessoa.tres@exemplo.invalid', name: 'Pessoa Exemplo Três', has_profile: true, situation: 'individual_expired', staff_role: null, organization_name: null, member_role: null, subscription_id: '00000000-0000-4000-8000-0000000000f2', subscription_status: 'expired', ends_at: '2026-08-01T00:00:00Z', plan_name: 'Individual', last_sign_in_at: '2026-09-02T08:30:00Z', last_inspection_at: '2026-08-20T08:00:00Z', inspection_count: 3, orphan_count: 3, test_inspection_count: 0, duplicate_ids: [], cities: [{ city: 'Cidade Exemplo', total: 3, orphan: 3 }] },
    { user_id: '00000000-0000-4000-8000-0000000000e4', email: null, name: 'Pessoa Exemplo Quatro', has_profile: true, situation: 'unapproved', staff_role: null, organization_name: null, member_role: null, subscription_id: null, subscription_status: null, ends_at: null, plan_name: null, last_sign_in_at: null, last_inspection_at: null, inspection_count: 0, orphan_count: 0, test_inspection_count: 0, duplicate_ids: [], cities: [] },
  ],
  member_orphans: [
    { user_id: '00000000-0000-4000-8000-0000000000e5', name: 'Pessoa Exemplo Cinco', organization_id: '00000000-0000-4000-8000-0000000000c1', organization_name: 'Prefeitura Exemplo', municipality: 'Cidade Exemplo', total: 4, same_city: 3 },
  ],
  organizations: [
    { id: '00000000-0000-4000-8000-0000000000c1', name: 'Prefeitura Exemplo', municipality: 'Cidade Exemplo' },
    { id: '00000000-0000-4000-8000-0000000000c2', name: 'Prefeitura Modelo', municipality: 'Cidade Modelo' },
  ],
};
const termState = { enabled: true, require_cpf: false, title: '', settings: {} as Record<string, unknown> };
const planCatalog = {
  features: [
    { code: 'inspection_standard', name: 'Vistoria padrão', category: 'operacao', description: null, active: true },
    { code: 'reports_basic', name: 'Relatórios básicos', category: 'relatorios', description: null, active: true },
    { code: 'municipal_coordination', name: 'Coordenação municipal', category: 'gestao', description: null, active: true },
  ],
  plans: [
    ['plan-individual', 'individual_basic', 'Individual', 'individual', 30, 1, 10, 1073741824, 'Para o agente que vistoria por conta própria.'],
    ['plan-municipal-basic', 'municipal_basic', 'Municipal Básico', 'organization', 300, 10, 50, 21474836480, 'Prefeituras e defesas civis de pequeno porte.'],
    ['plan-municipal-pro', 'municipal_professional', 'Municipal Profissional', 'organization', 1000, 30, 200, 107374182400, 'Equipe maior, com coordenação e indicadores.'],
  ].map(([id, code, name, audience, inspections, users, invitations, storage, description]) => ({
    id, code, name, description, audience, status: 'active', current_version: 3,
    plan_features: [
      { feature_code: 'inspection_standard', enabled: true },
      { feature_code: 'reports_basic', enabled: true },
      { feature_code: 'municipal_coordination', enabled: audience === 'organization' },
    ],
    plan_limits: [
      { resource_code: 'users', hard_limit: users, warning_percent: 80 },
      { resource_code: 'inspections', hard_limit: inspections, warning_percent: 80 },
      { resource_code: 'invitations', hard_limit: invitations, warning_percent: 80 },
      { resource_code: 'storage_bytes', hard_limit: storage, warning_percent: 80 },
    ],
    plan_versions: [{ version: 3, configuration: { commercial: { currency: 'BRL', trial_days: 30, grace_days: 15, overage_policy: 'manual_review', support_tier: 'priority', support_channels: ['E-mail'], support_hours: 'Dias úteis, 8h às 18h' } }, published_at: '2026-11-20T12:00:00Z' }],
    support_sla_policies: [
      { priority: 'low', response_minutes: 1440, resolution_minutes: 4320, escalation_minutes: 720 },
      { priority: 'normal', response_minutes: 480, resolution_minutes: 2880, escalation_minutes: 240 },
      { priority: 'high', response_minutes: 240, resolution_minutes: 1440, escalation_minutes: 120 },
      { priority: 'critical', response_minutes: 120, resolution_minutes: 720, escalation_minutes: 60 },
    ],
  })),
};

const technicalEvents = [
  ['evt-1', '2.18.0', 'android', 'sync', 'error', 'Falha ao enviar 3 fotos; itens voltaram para a fila', '2026-12-14T08:12:00Z', 'Prefeitura Exemplo'],
  ['evt-2', '2.18.0', 'android', 'sync', 'warning', 'Envio lento: 42 s para sincronizar a vistoria', '2026-12-14T07:50:00Z', 'Prefeitura Exemplo'],
  ['evt-3', '2.17.2', 'ios', 'storage', 'warning', 'Pouco espaço livre no aparelho antes de nova foto', '2026-12-14T07:20:00Z', 'Prefeitura Modelo'],
  ['evt-4', '2.18.0', 'android', 'sync', 'info', 'Sincronização concluída sem pendências', '2026-12-14T06:58:00Z', 'Prefeitura Modelo'],
  ['evt-5', '2.17.2', 'android', 'app', 'error', 'Sessão expirada durante o envio do laudo', '2026-12-14T06:10:00Z', 'Prefeitura Exemplo'],
].map(([id, app_version, platform, category, severity, summary, occurred_at, customer_name]) => ({
  id, app_version, platform, category, severity, summary, occurred_at, customer_name, customer_id: `organization:${customer_name}`, correlation_id: `corr-${id}`,
}));

const releaseCatalog = {
  settings: { published_version: '2.17.2', minimum_version: '2.15.0', development_version: '2.18.0', updated_at: '2026-12-10T12:00:00Z' },
  rows: [
    { version: '2.18.0', status: 'development', changelog: 'Prévia de imagem de referência em tela cheia no formulário.\nSessão expira após 12 h sem atividade no dispositivo.', published_at: null, updated_at: '2026-12-12T10:00:00Z', adoption: 12 },
    { version: '2.17.2', status: 'published', changelog: 'Correção: fila de sincronização não reenviava fotos acima de 8 MB.', published_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z', adoption: 82 },
    { version: '2.17.0', status: 'published', changelog: 'Assinatura de ciência com traço mais suave.', published_at: '2026-11-10T12:00:00Z', updated_at: '2026-11-10T12:00:00Z', adoption: 5 },
    { version: '2.15.0', status: 'minimum', changelog: 'Versão mínima suportada.', published_at: '2026-09-02T12:00:00Z', updated_at: '2026-09-02T12:00:00Z', adoption: 1 },
  ],
};

const riskTiers = [
  { nivel: 'r1', label: 'Risco baixo', cor: '#2E7D32', descricao: 'Monitoramento preventivo', minPontos: 0, maxPontos: 24 },
  { nivel: 'r2', label: 'Risco médio', cor: '#F9A825', descricao: 'Vistoria técnica necessária', minPontos: 25, maxPontos: 49 },
  { nivel: 'r3', label: 'Risco alto', cor: '#EF6C00', descricao: 'Laudo técnico obrigatório', minPontos: 50, maxPontos: 74 },
  { nivel: 'r4', label: 'Risco muito alto', cor: '#C62828', descricao: 'Avaliar interdição imediata', minPontos: 75, maxPontos: 9999 },
];
const riskConfigs = [
  { municipality: 'Cidade Exemplo', published: riskTiers, updated_at: '2026-11-20T12:00:00Z', versions: [
    { version: 7, status: 'published', configuration: riskTiers, reason: 'Ajuste das faixas após revisão técnica', created_at: '2026-11-20T12:00:00Z' },
    { version: 6, status: 'archived', configuration: riskTiers, reason: 'Primeira configuração', created_at: '2026-10-02T12:00:00Z' },
  ] },
];

const questionSet = (texts: string[]) => texts.map((texto, index) => ({ id: `q${index + 1}`, texto, tipo: index === 0 ? 'texto' : 'escolha', obrigatoria: true }));
const forms = [
  { id: 'form-1', system_code: 'vistoria_padrao', title: 'Vistoria padrão', description: 'Formulário usado pelos agentes na vistoria de campo.', status: 'publicado', active: true, municipality: null, version: 4, questions: [], classification: {}, calculation_type: 'soma_total', updated_at: '2026-12-02T12:00:00Z',
    phases: [{ titulo: 'Identificação', perguntas: questionSet(['Endereço do imóvel', 'Tipo de construção']) }, { titulo: 'Estrutura', perguntas: questionSet(['Há fissuras visíveis?', 'Há infiltração?', 'Registro fotográfico']) }],
    versions: [{ version: 4, status: 'publicado', reason: 'Inclui registro fotográfico', created_at: '2026-12-02T12:00:00Z' }, { version: 3, status: 'arquivado', reason: 'Ajuste de pesos', created_at: '2026-10-20T12:00:00Z' }] },
  { id: 'form-2', system_code: null, title: 'Vistoria de encosta', description: 'Variação para áreas de encosta.', status: 'rascunho', active: false, municipality: 'Cidade Exemplo', version: 1, questions: [], classification: {}, calculation_type: 'soma_total', updated_at: '2026-12-10T12:00:00Z',
    phases: [{ titulo: 'Terreno', perguntas: questionSet(['Inclinação aproximada', 'Há trincas no solo?']) }], versions: [] },
];

const buildsDashboard = {
  requests: [
    { id: 'req-3', requested_by: '00000000-0000-4000-8000-00000000f001', provider: 'github', environment: 'production', version: '2.18.0', profile: 'production', changelog: 'Candidata de produção', reason: 'Liberar para o campo', status: 'pending', created_at: '2026-12-14T09:00:00Z', decided_at: null, executed_at: null },
    { id: 'req-2', requested_by: '00000000-0000-4000-8000-00000000f002', provider: 'eas', environment: 'preview', version: '2.18.0-rc.3', profile: 'preview', changelog: 'Prévia', reason: 'Homologação', status: 'executed', created_at: '2026-12-12T12:00:00Z', decided_at: '2026-12-12T12:02:00Z', executed_at: '2026-12-12T12:03:00Z' },
  ],
  builds: [
    { id: 'build-842', provider: 'eas', version: '2.18.0-rc.3', profile: 'preview', changelog: 'Prévia', status: 'building', initiated_by: '00000000-0000-4000-8000-00000000f002', initiated_by_name: 'Ana Exemplo', created_at: '2026-12-14T08:00:00Z', completed_at: null, eas_build_id: 'eas-842', github_run_id: null, apk_url: null, drive_folder_url: null, error_message: null },
    { id: 'build-841', provider: 'github', version: '2.17.2', profile: 'production', changelog: 'Correção de fila', status: 'succeeded', initiated_by: '00000000-0000-4000-8000-00000000f003', initiated_by_name: 'João Exemplo', created_at: '2026-12-01T12:00:00Z', completed_at: '2026-12-01T12:18:00Z', eas_build_id: null, github_run_id: '841', apk_url: 'https://example.invalid/app.apk', drive_folder_url: null, error_message: null },
    { id: 'build-840', provider: 'github', version: '2.17.0', profile: 'production', changelog: 'Assinatura', status: 'failed', initiated_by: '00000000-0000-4000-8000-00000000f003', initiated_by_name: 'João Exemplo', created_at: '2026-11-28T12:00:00Z', completed_at: '2026-11-28T12:09:00Z', eas_build_id: null, github_run_id: '840', apk_url: null, drive_folder_url: null, error_message: 'Falha na assinatura' },
  ],
  events: [
    { id: 'be-1', app_version: '2.18.0-rc.3', severity: 'info', correlation_id: 'req-2', summary: 'Build iniciado no provedor', occurred_at: '2026-12-14T08:00:30Z' },
    { id: 'be-2', app_version: '2.18.0-rc.3', severity: 'info', correlation_id: 'req-2', summary: 'Dependências instaladas', occurred_at: '2026-12-14T08:03:00Z' },
  ],
};

const termSettings = [
  { term_key: 'interdiction_term', title: 'Termo de interdição', enabled: true, require_cpf: true, settings: { require_agent_signature: true }, version: 3, updated_at: '2026-10-05T14:00:00Z', updated_by_name: 'Patrícia Owner' },
  { term_key: 'inspection_report', title: 'Relatório de vistoria', enabled: true, require_cpf: false, settings: {}, version: 1, updated_at: '2026-09-01T10:00:00Z', updated_by_name: null },
  { term_key: 'technical_report', title: 'Laudo técnico', enabled: true, require_cpf: false, settings: {}, version: 1, updated_at: '2026-09-01T10:00:00Z', updated_by_name: null },
  { term_key: 'acknowledgement_receipt', title: 'Ciência do morador', enabled: false, require_cpf: false, settings: { require_signature: true, require_witness: false }, version: 2, updated_at: '2026-10-01T09:30:00Z', updated_by_name: 'Patrícia Owner' },
];

/**
 * Dados fictícios só da prévia (`npm run dev:preview`): Clientes e Suporte. As suítes do Playwright
 * (TEST_WORKER_INDEX definido) continuam vendo as telas vazias que as capturas de referência esperam.
 * Nomes, e-mails e telefones abaixo são inventados.
 */
const previewCustomerRows: Array<[string, 'organization' | 'individual', string, string | null, string | null, string, string, string, string, number, number]> = [
  // [slug, tipo, nome, município, UF, status, plano, contato, e-mail, usuários ativos, horas desde a última atividade]
  ['exemplo', 'organization', 'Prefeitura de Cidade Exemplo', 'Cidade Exemplo', 'XX', 'active', 'Municipal Profissional', 'Contato Exemplo Um', 'contato1@exemplo.invalid', 24, 3],
  ['modelo', 'organization', 'Prefeitura de Cidade Modelo', 'Cidade Modelo', 'XX', 'active', 'Municipal Profissional', 'Contato Exemplo Dois', 'contato2@exemplo.invalid', 42, 5],
  ['vila-modelo', 'organization', 'Prefeitura de Vila Modelo', 'Vila Modelo', 'XX', 'active', 'Municipal Básico', 'Contato Exemplo Três', 'contato3@exemplo.invalid', 12, 27],
  ['vale-exemplo', 'organization', 'Prefeitura de Vale Exemplo', 'Vale Exemplo', 'YY', 'onboarding', 'Municipal Básico', 'Contato Exemplo Quatro', 'contato4@exemplo.invalid', 18, 30],
  ['serra-modelo', 'organization', 'Prefeitura de Serra Modelo', 'Serra Modelo', 'YY', 'pilot', 'Municipal Básico', 'Contato Exemplo Cinco', 'contato5@exemplo.invalid', 7, 120],
  ['campo-exemplo', 'organization', 'Prefeitura de Campo Exemplo', 'Campo Exemplo', 'YY', 'suspended', 'Municipal Básico', 'Contato Exemplo Seis', 'contato6@exemplo.invalid', 5, 600],
  ['agente-um', 'individual', 'Agente Individual Um', 'Cidade Exemplo', 'XX', 'active', 'Individual Profissional', 'Agente Individual Um', 'agente1@exemplo.invalid', 1, 2],
  ['agente-dois', 'individual', 'Agente Individual Dois', 'Vila Modelo', 'XX', 'onboarding', 'Individual Básico', 'Agente Individual Dois', 'agente2@exemplo.invalid', 1, 50],
];

function previewCustomerList() {
  const now = Date.now();
  const items = previewCustomerRows.map(([slug, kind, name, municipality, state, status, plan, contact, email, users, hours]) => ({
    customer_id: kind === 'individual' ? `user:${slug}` : `organization:${slug}`,
    subject_id: `${kind}-${slug}`,
    kind,
    display_name: name,
    legal_name: kind === 'organization' ? `Município de ${municipality}` : name,
    municipality_name: municipality,
    state_code: state,
    status,
    contact_name: contact,
    contact_email: email,
    subscription_status: null,
    plan_name: plan,
    active_users: users,
    last_activity_at: new Date(now - hours * 3_600_000).toISOString(),
  }));
  return { items, total: items.length, limit: 25, offset: 0 };
}

function previewSupportQueue() {
  const now = Date.now();
  const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
  const ticket = (
    n: number, subject: string, customer: [string, string] | null, priority: string, status: string,
    assignee: [string, string] | null, dueInMinutes: number, createdAgoMinutes: number,
  ) => ({
    id: `00000000-0000-4000-8000-0000000005${String(n).padStart(2, '0')}`,
    public_code: `SUP-${1030 + n}`,
    subject,
    description: `${subject}. Descrição fictícia do chamado para a prévia do console.`,
    category: 'general',
    priority,
    status,
    assigned_to: assignee?.[0] ?? null,
    assigned_to_name: assignee?.[1] ?? null,
    response_due_at: at(dueInMinutes),
    resolution_due_at: at(dueInMinutes + 480),
    escalate_at: null,
    created_at: at(-createdAgoMinutes),
    customer_id: customer?.[0] ?? null,
    customer_name: customer?.[1] ?? null,
    plan_id: null,
    plan_name: customer ? 'Municipal Profissional' : null,
    sla_breached: dueInMinutes < 0,
    escalated: false,
  });
  return {
    total: 6,
    items: [
      ticket(12, 'Laudos não geram PDF desde a atualização', ['organization:modelo', 'Prefeitura de Cidade Modelo'], 'critical', 'open', null, -60, 1500),
      ticket(11, 'Vistorias de um agente não aparecem', ['organization:vila-modelo', 'Prefeitura de Vila Modelo'], 'high', 'in_progress', ['staff-1', 'Agente de Suporte Um'], -20, 900),
      ticket(10, 'Agente não consegue sincronizar', ['organization:exemplo', 'Prefeitura de Cidade Exemplo'], 'high', 'in_progress', ['staff-2', 'Agente de Suporte Dois'], 42, 300),
      ticket(9, 'Como transferir vistorias de um agente', ['organization:vale-exemplo', 'Prefeitura de Vale Exemplo'], 'normal', 'waiting_customer', ['staff-2', 'Agente de Suporte Dois'], 300, 200),
      ticket(8, 'Incluir brasão no cabeçalho do laudo', ['organization:exemplo', 'Prefeitura de Cidade Exemplo'], 'normal', 'open', null, 420, 120),
      ticket(6, 'Dúvida sobre limite de usuários do plano', null, 'low', 'waiting_customer', ['staff-1', 'Agente de Suporte Um'], 1440, 60),
    ],
    assignees: [{ id: 'staff-1', name: 'Agente de Suporte Um' }, { id: 'staff-2', name: 'Agente de Suporte Dois' }],
  };
}

export function rpcResponse(name: string, role: InternalRole): unknown {
  switch (name) {
    case 'get_internal_staff_profile':
      return profile(role);
    case 'get_internal_dashboard':
      return dashboard(role);
    case 'list_internal_customers':
      return previewFullPermissions ? previewCustomerList() : { items: [], total: 0, limit: 25, offset: 0 };
    case 'list_internal_support_queue':
      return previewFullPermissions ? previewSupportQueue() : { total: 0, items: [], assignees: [] };
    case 'list_internal_support_plan_options':
      return previewFullPermissions ? [{ id: 'plan-1', name: 'Municipal Profissional' }, { id: 'plan-2', name: 'Municipal Básico' }] : [];
    case 'get_internal_customer_detail':
      return customerDetail;
    case 'get_internal_customer_operations':
      return customerOperations;
    case 'get_internal_agent_summary':
      return agentSummary;
    case 'list_internal_agent_inspections':
      return { items: [], total: 0, page_size: 25, next_cursor: null, can_view_sensitive: false };
    case 'get_internal_agent_map':
      return { points: [], filtered_total: 0, geolocated_total: 0, without_coordinates: 0, can_view_sensitive: false };
    case 'get_internal_agent_operations':
      return { appointments: [], documents: [], sessions: [], technical_activity: [], can_view_sensitive: false };
    case 'get_internal_session_workspace':
      return {
        items: [],
        total: 0,
        overview: { active_total: 0, platforms: { web: 0, android: 0, ios: 0 } },
      };
    case 'search_internal_protocol_registry':
      return { items: protocolItems, total: protocolItems.length };
    case 'list_internal_protocol_agents':
      return protocolAgents;
    case 'list_internal_protocol_series':
      return protocolSeries;
    case 'get_internal_protocol_inspection':
      return protocolInspection;
    case 'internal_account_links_overview':
      return accountLinksOverview;
    case 'get_internal_builds_dashboard':
      return buildsDashboard;
    case 'list_internal_technical_events':
      return technicalEvents;
    case 'get_internal_release_catalog':
      return releaseCatalog;
    case 'list_internal_risk_configs':
      return riskConfigs;
    case 'list_internal_forms':
      return forms;
    case 'list_internal_plan_catalog':
      return planCatalog;
    case 'get_document_term_settings':
      return termSettings;
    case 'get_document_term_history':
      return [{ version: 2, previous: { ...termState, title: 'Ciência do morador', enabled: true }, current: { ...termState, title: 'Ciência do morador', enabled: false }, reason: 'Ajuste de exemplo para a prévia', changed_at: '2026-10-01T09:30:00Z', changed_by_name: 'Patrícia Owner' }];
    case 'get_owner_analytics':
      return {
        mrr_centavos: 4850000,
        recebido_mes_centavos: 1620000,
        organizacoes: { active: 6, trial: 2, suspended: 1 },
        agentes_ativos_30d: 23,
        series_6m: [
          { mes: '2026-04', receita_centavos: 1210000, vistorias: 341 },
          { mes: '2026-05', receita_centavos: 1340000, vistorias: 388 },
          { mes: '2026-06', receita_centavos: 1420000, vistorias: 402 },
          { mes: '2026-07', receita_centavos: 1510000, vistorias: 419 },
          { mes: '2026-08', receita_centavos: 1580000, vistorias: 433 },
          { mes: '2026-09', receita_centavos: 1620000, vistorias: 421 },
        ],
        qe: { pendentes: 5, avaliadas_30d: 118, aprovadas_30d: 102, nota_media: 8.4, tempo_medio_horas: 6.2 },
        top_orgs_90d: [
          { org: 'Prefeitura de Cataguases', vistorias: 812 },
          { org: 'Prefeitura de Ubá', vistorias: 476 },
        ],
      };
    default:
      return [];
  }
}

async function fulfillApi(route: Route, role: InternalRole) {
  const request = route.request();
  const url = new URL(request.url());
  const rpcMatch = url.pathname.match(/\/rest\/v1\/rpc\/([^/]+)$/);
  let body: unknown = [];

  if (url.pathname === '/auth/v1/user') body = user;
  else if (url.pathname.startsWith('/auth/v1/token')) body = session();
  else if (rpcMatch) body = rpcResponse(rpcMatch[1], role);

  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: {
      'access-control-allow-origin': '*',
      'content-range': '0-0/0',
    },
    body: request.method() === 'HEAD' ? '' : JSON.stringify(body),
  });
}

export async function installAuthenticatedFixture(page: Page, role: InternalRole) {
  await page.clock.setFixedTime(new Date('2026-10-12T18:00:00Z'));
  await page.addInitScript((storedSession) => {
    window.localStorage.setItem('tcs-dashboard-auth', JSON.stringify(storedSession));
  }, session());
  await page.route(`${apiOrigin}/**`, (route) => fulfillApi(route, role));
  await installMapTilesFixture(page);
}
