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
  res.setHeader('content-range', '0-0/0');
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
