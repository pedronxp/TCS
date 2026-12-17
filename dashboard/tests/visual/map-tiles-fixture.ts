import type { Page } from '@playwright/test';

// O mapa real muda com o tempo e depende da internet: nos testes, todo bloco vem desta imagem fixa de uma cor.
const solidTile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4+/QhAAVGAqQsH2sWAAAAAElFTkSuQmCC',
  'base64',
);

const fixedStyle = {
  version: 8,
  sources: {
    fixo: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap' },
  },
  layers: [{ id: 'fixo', type: 'raster', source: 'fixo' }],
};

export async function installMapTilesFixture(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', (route) => route.fulfill({
    status: 200,
    headers: { 'access-control-allow-origin': '*' },
    json: fixedStyle,
  }));
  await page.route(/^https:\/\/([a-c]\.)?tile\.openstreetmap\.org\//, (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    headers: { 'access-control-allow-origin': '*' },
    body: solidTile,
  }));
}
