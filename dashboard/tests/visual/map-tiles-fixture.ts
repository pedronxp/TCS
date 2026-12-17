import type { Page } from '@playwright/test';

// O mapa real muda com o tempo e depende da internet: nos testes, todo bloco vem desta imagem fixa de uma cor.
const solidTile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4+/QhAAVGAqQsH2sWAAAAAElFTkSuQmCC',
  'base64',
);

export async function installMapTilesFixture(page: Page) {
  await page.route(/^https:\/\/([a-c]\.)?tile\.openstreetmap\.org\//, (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    headers: { 'access-control-allow-origin': '*' },
    body: solidTile,
  }));
}
