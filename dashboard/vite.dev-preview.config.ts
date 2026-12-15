/**
 * Prévia de desenvolvimento com dados fictícios (nunca entra no build de produção).
 *
 * Uso:  npm run dev:preview      → http://127.0.0.1:4180/?fixture=organization
 *
 * - Só funciona com `vite serve` (o plugin tem `apply: 'serve'` e o `build` aborta com este arquivo).
 * - O Supabase aponta para `/__fake-supabase` neste mesmo servidor: nenhuma chamada sai da máquina.
 * - Sessão e respostas vêm dos fixtures dos testes visuais (`tests/visual/*-fixture.ts`).
 * - O painel real não muda: `index.html`, `vite.config.ts`, `src/` e a autenticação continuam iguais.
 *
 * Parâmetros (em qualquer rota, ficam salvos até trocar):
 *   ?fixture=individual | organization | owner | developer | anon
 *   ?theme=light | dark
 */
import { defineConfig, mergeConfig, type Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import baseConfig from './vite.config.ts';
import * as portal from './tests/visual/portal-authenticated-fixture.ts';
import * as internal from './tests/visual/authenticated-fixture.ts';

const PORT = 4180;
const FAKE_PREFIX = '/__fake-supabase';
const FIXTURES = ['individual', 'organization', 'owner', 'developer', 'anon'] as const;
type Fixture = (typeof FIXTURES)[number];

function fixtureFrom(req: IncomingMessage): Fixture {
  const match = /(?:^|;\s*)tcs-dev-fixture=([a-z]+)/.exec(req.headers.cookie ?? '');
  const value = match?.[1] as Fixture | undefined;
  return value && FIXTURES.includes(value) ? value : 'organization';
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    return {};
  }
}

// Linhas fictícias para leituras diretas de tabela (vistorias e revisoes_qe) no portal municipal.
function previewTables() {
  const hoje = new Date();
  const dia = (n: number, h = 10) => { const d = new Date(hoje); d.setDate(d.getDate() - n); d.setHours(h, 0, 0, 0); return d.toISOString(); };
  const base = [
    ['63000000-0000-4000-8000-000000000001', 'TCS-EXEMPLO-0001', 'R4', 'Rua das Acácias', '120', 'Centro', 'Joana Agente', 0],
    ['63000000-0000-4000-8000-000000000002', 'TCS-EXEMPLO-0002', 'R3', 'Rua das Mangueiras', '42', 'Jardim Aurora', 'Carlos Supervisor', 0],
    ['63000000-0000-4000-8000-000000000003', 'TCS-EXEMPLO-0003', 'R2', 'Avenida Brasil', '900', 'Vila Nova', 'Joana Agente', 1],
    ['63000000-0000-4000-8000-000000000004', 'TCS-EXEMPLO-0004', 'R1', 'Praça Central', '100', 'Centro', 'Joana Agente', 3],
  ] as const;
  const vistorias = base.map(([id, protocolo, nivel, rua, numero, bairro, agente, dias], i) => ({
    id, protocolo, status: 'concluida', nivelRisco: nivel, dataVistoria: dia(dias, 9 + i), criadoEm: dia(dias, 9 + i),
    endereco: `${rua}, ${numero}`, enderecoRua: rua, enderecoNumero: numero, enderecoBairro: bairro, enderecoCep: '36770-000',
    agenteNome: agente, agenteUid: '61000000-0000-4000-8000-000000000003', formularioId: 'vistoria_estrutural_v1', formularioVersao: 3,
    pontuacaoTotal: 80 - i * 15,
  }));
  const revisoes = vistorias.slice(0, 2).map((v, i) => ({
    id: `65000000-0000-4000-8000-00000000000${i + 1}`, vistoria_id: v.id, ciclo: 1, status: 'pendente',
    criado_em: v.criadoEm, revisor_nome: null, respondida_em: null, vistoria: v,
  }));
  return { vistorias, revisoes_qe: revisoes };
}

async function fakeSupabase(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://local');
  const path = url.pathname;
  const fixture = fixtureFrom(req);
  const isPortal = fixture === 'individual' || fixture === 'organization';
  const rpc = /\/rest\/v1\/rpc\/([^/]+)$/.exec(path)?.[1];
  let body: unknown = [];
  let status = 200;

  if (fixture === 'anon' && path.startsWith('/auth/v1/')) {
    status = 401;
    body = { message: 'dev_preview_anonymous' };
  } else if (path === '/auth/v1/user') {
    body = isPortal ? portal.user : internal.user;
  } else if (path.startsWith('/auth/v1/token')) {
    body = isPortal ? portal.session() : internal.session();
  } else if (path.startsWith('/auth/v1/logout')) {
    body = {};
  } else if (fixture === 'organization' && /\/rest\/v1\/(vistorias|revisoes_qe)$/.test(path)) {
    const table = path.endsWith('revisoes_qe') ? 'revisoes_qe' : 'vistorias';
    let rows: Array<Record<string, unknown>> = previewTables()[table];
    const id = url.searchParams.get('id') ?? url.searchParams.get('vistoria_id');
    if (id?.startsWith('eq.')) rows = rows.filter((row) => row.id === id.slice(3) || row.vistoria_id === id.slice(3));
    body = req.headers.accept?.includes('vnd.pgrst.object') ? rows[0] ?? null : rows;
    res.setHeader('content-range', `0-${Math.max(rows.length - 1, 0)}/${rows.length}`);
  } else if (rpc) {
    const payload = await readJson(req);
    if (rpc === 'get_public_billing_status' || rpc === 'billing_is_active') body = false;
    // A prévia mostra também Comunicados (o fixture dos testes visuais não tem essa permissão).
    else if (rpc === 'get_portal_access_context' && fixture === 'organization') {
      const base = portal.rpcResponse(rpc, payload, fixture, {}) as { permissions: string[] };
      body = { ...base, permissions: [...base.permissions, 'communication.read', 'communication.manage'] };
    }
    else body = isPortal
      ? portal.rpcResponse(rpc, payload, fixture, {})
      : fixture === 'anon'
        ? null
        : internal.rpcResponse(rpc, fixture);
  }

  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  if (!res.hasHeader('content-range')) res.setHeader('content-range', '0-0/0');
  res.end(req.method === 'HEAD' ? '' : JSON.stringify(body ?? null));
}

// Roda antes do app: grava a escolha de fixture/tema e semeia (ou limpa) a sessão fictícia.
function bootScript() {
  const sessions = { portal: portal.session(), internal: internal.session() };
  return `(function(){
  var p=new URLSearchParams(location.search);
  var f=p.get('fixture')||localStorage.getItem('tcs-dev-fixture')||'organization';
  if(${JSON.stringify(FIXTURES)}.indexOf(f)===-1)f='organization';
  localStorage.setItem('tcs-dev-fixture',f);
  document.cookie='tcs-dev-fixture='+f+';path=/;SameSite=Strict';
  var t=p.get('theme');if(t==='light'||t==='dark')localStorage.setItem('tcs.console.theme',t);
  var s=${JSON.stringify(sessions)};
  if(f==='anon')localStorage.removeItem('tcs-dashboard-auth');
  else localStorage.setItem('tcs-dashboard-auth',JSON.stringify(f==='owner'||f==='developer'?s.internal:s.portal));
  localStorage.setItem('tcs-portal-device-id','dev-preview-device');
})();`;
}

function devPreview(): Plugin {
  return {
    name: 'tcs-dev-preview',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(FAKE_PREFIX, (req, res) => {
        void fakeSupabase(req, res);
      });
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => ({
        html: html.replace('<title>', '<title>[Prévia fictícia] '),
        tags: [{ tag: 'script', children: bootScript(), injectTo: 'head-prepend' }],
      }),
    },
  };
}

export default defineConfig((env) => {
  if (env.command === 'build') {
    throw new Error('vite.dev-preview.config.ts é só para desenvolvimento; use o vite.config.ts no build.');
  }
  return mergeConfig(baseConfig, {
    plugins: [devPreview()],
    server: { port: PORT, strictPort: true, host: '127.0.0.1' },
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(`http://127.0.0.1:${PORT}${FAKE_PREFIX}`),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('dev-preview-placeholder-key'),
      'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify(''),
    },
  });
});
