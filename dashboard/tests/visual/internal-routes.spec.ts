import { expect, test } from '@playwright/test';
import { installAuthenticatedFixture, type InternalRole } from './authenticated-fixture';

type InternalRoute = {
  id: string;
  path: string;
  heading: string | RegExp;
  role: InternalRole;
};

const routes: InternalRoute[] = [
  { id: 'dashboard-owner', path: '/app', heading: 'Visão geral', role: 'owner' },
  { id: 'customers', path: '/app/clientes', heading: 'Clientes', role: 'owner' },
  { id: 'customer-detail', path: '/app/clientes/organizacoes/aurora/resumo', heading: 'Prefeitura de Aurora', role: 'owner' },
  { id: 'customer-appointments', path: '/app/clientes/organizacoes/aurora/agendamentos', heading: 'Prefeitura de Aurora', role: 'owner' },
  { id: 'customer-map', path: '/app/clientes/organizacoes/aurora/mapa', heading: 'Prefeitura de Aurora', role: 'owner' },
  { id: 'customer-documents', path: '/app/clientes/organizacoes/aurora/laudos', heading: 'Prefeitura de Aurora', role: 'owner' },
  { id: 'agent-detail', path: '/app/clientes/organization%3Aaurora/usuarios/agent-7/resumo', heading: 'Prefeitura de Aurora', role: 'owner' },
  { id: 'console-users', path: '/app/usuarios', heading: 'Usuários', role: 'owner' },
  { id: 'console-map', path: '/app/mapa', heading: 'Mapa', role: 'owner' },
  { id: 'plans', path: '/app/planos', heading: 'Planos', role: 'owner' },
  { id: 'subscriptions', path: '/app/assinaturas', heading: 'Assinaturas', role: 'owner' },
  { id: 'faturas', path: '/app/faturas', heading: 'Faturas', role: 'owner' },
  { id: 'analytics', path: '/app/analytics', heading: 'Analytics', role: 'owner' },
  { id: 'sessions', path: '/app/sessoes', heading: 'Sessões', role: 'owner' },
  { id: 'support', path: '/app/suporte', heading: 'Suporte', role: 'owner' },
  { id: 'staff', path: '/app/staff', heading: 'Pessoas e acessos', role: 'owner' },
  { id: 'audit', path: '/app/auditoria', heading: 'Auditoria', role: 'owner' },
  { id: 'configuration', path: '/app/governanca/configuracoes', heading: 'Auditoria', role: 'owner' },
  { id: 'ui-reference', path: '/app/referencia-ui', heading: 'Referência da interface TCS', role: 'owner' },
  { id: 'dashboard-developer', path: '/app', heading: 'O que exige investigação agora', role: 'developer' },
  { id: 'versions', path: '/app/desenvolvimento/versoes', heading: 'Versões', role: 'developer' },
  { id: 'builds', path: '/app/desenvolvimento/builds', heading: 'Builds', role: 'developer' },
  { id: 'forms', path: '/app/desenvolvimento/formularios', heading: /^(Vistoria padrão|Formulários)$/, role: 'developer' },
  { id: 'risk-rules', path: '/app/desenvolvimento/regras-risco', heading: 'Regras de risco', role: 'developer' },
  { id: 'sync', path: '/app/desenvolvimento/sincronizacao', heading: 'Saúde técnica', role: 'developer' },
  { id: 'storage', path: '/app/desenvolvimento/armazenamento', heading: 'Armazenamento', role: 'developer' },
  { id: 'logs', path: '/app/desenvolvimento/logs', heading: 'Logs e erros', role: 'developer' },
];

for (const route of routes) {
  test(`${route.id} mantém a composição autenticada`, async ({ page }) => {
    const runtimeErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') runtimeErrors.push(message.text());
    });
    page.on('pageerror', (error) => runtimeErrors.push(error.message));

    await installAuthenticatedFixture(page, route.role);
    await page.goto(route.path, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible();
    if (route.id === 'customer-map') {
      await expect(page.getByTestId('customer-map')).toHaveAttribute('data-map-ready', 'true');
    }
    // A fonte monoespaçada padrão depende do que cada máquina tem instalado; Courier New existe em todo Windows.
    await page.addStyleTag({ content: '.font-mono { font-family: "Courier New", monospace !important; }' });
    await page.evaluate(() => document.fonts.ready);

    const geometry = await page.evaluate(() => ({
      viewport: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.viewport + 1);
    expect(runtimeErrors).toEqual([]);
    await expect(page).toHaveScreenshot(`${route.id}.png`, { fullPage: true });
  });
}

test('formulário longo não cria espaço vazio no fim da página', async ({ page }) => {
  const { width, height } = page.viewportSize()!;
  test.skip(width < 1280, 'abaixo de 1280 px a página inteira rola, sem painéis próprios');
  await installAuthenticatedFixture(page, 'developer');
  await page.goto('/app/desenvolvimento/formularios');
  await page.getByText('Tipo de construção').first().click();
  const addOption = page.getByRole('button', { name: 'Adicionar opção' }).first();
  for (let index = 0; index < 12; index += 1) await addOption.click();
  // Os campos de arquivo (sr-only) não podem escapar do painel que rola e esticar a página.
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height);
});
