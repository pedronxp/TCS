import { expect, test, type Page } from '@playwright/test';
import { installAuthenticatedFixture } from './authenticated-fixture';
import { installPortalFixture } from './portal-authenticated-fixture';

const isDesktop = (project: string) => Number(project) >= 1024;

async function contentWidth(page: Page, selector: string) {
  return page.locator(selector).evaluate((element) => Math.round(element.getBoundingClientRect().width));
}

test('console esconde o menu lateral por teclado e lembra a escolha', async ({ page }, testInfo) => {
  test.skip(!isDesktop(testInfo.project.name), 'abaixo de 1024 px o menu é gaveta');
  await installAuthenticatedFixture(page, 'developer');
  await page.goto('/app/desenvolvimento/sincronizacao');
  const toggle = page.getByRole('button', { name: 'Menu lateral' });
  const link = page.getByRole('link', { name: 'Logs e erros' });
  const { width } = page.viewportSize()!;

  await expect(link).toBeVisible();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await expect(link).toBeHidden();
  await expect.poll(() => contentWidth(page, '#console-content')).toBe(width);
  // Os links escondidos saem da ordem do teclado.
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused();

  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.goto('/app/desenvolvimento/logs');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(link).toBeVisible();
});

test('gaveta do console fecha ao tocar fora e devolve o foco', async ({ page }, testInfo) => {
  test.skip(isDesktop(testInfo.project.name), 'a partir de 1024 px o menu é fixo');
  await installAuthenticatedFixture(page, 'developer');
  await page.goto('/app/desenvolvimento/sincronizacao');
  const open = page.getByRole('button', { name: 'Abrir navegação' });
  const drawer = page.getByRole('dialog', { name: 'Navegação do console' });

  await open.click();
  await expect(drawer).toBeVisible();
  await page.mouse.click(page.viewportSize()!.width - 10, 600);
  await expect(drawer).toBeHidden();
  await expect(open).toBeFocused();
});

test('página nova do console abre do topo', async ({ page }, testInfo) => {
  await installAuthenticatedFixture(page, 'developer');
  await page.goto('/app/desenvolvimento/sincronizacao');
  await page.addStyleTag({ content: 'body { min-height: 3000px; }' });
  await page.evaluate(() => window.scrollTo(0, 60));
  expect(await page.evaluate(() => window.scrollY)).toBe(60);
  if (!isDesktop(testInfo.project.name)) await page.getByRole('button', { name: 'Abrir navegação' }).click();
  await page.getByRole('link', { name: 'Logs e erros' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Logs e erros' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test('painel da organização esconde o menu, reabre com Ctrl+K e mantém o cabeçalho no topo', async ({ page }, testInfo) => {
  await installPortalFixture(page, 'organization');
  await page.goto('/portal/municipal');
  await expect(page.getByRole('heading', { level: 1, name: 'Início' })).toBeVisible();

  if (isDesktop(testInfo.project.name)) {
    const toggle = page.getByRole('button', { name: 'Menu lateral' });
    await toggle.click();
    await expect(page.locator('#portal-sidebar')).toBeHidden();
    await page.reload();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Control+k');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('textbox', { name: 'Buscar no menu' })).toBeFocused();
  }

  await page.addStyleTag({ content: '#portal-content { min-height: 3000px; }' });
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(400);
  expect(await page.locator('header').first().evaluate((element) => element.getBoundingClientRect().top)).toBe(0);
});
