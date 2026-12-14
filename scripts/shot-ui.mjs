import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

/* 截图：不同尺寸下的展示态 + 配置态，看整体观感 */
const base = 'https://localhost:5173';
const out = '.shots/ui';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 900, height: 560 } });
const page = await context.newPage();

const shots = [
  { name: 'view-wide', url: '?mock=view', size: { width: 900, height: 560 } },
  { name: 'view-card', url: '?mock=view', size: { width: 640, height: 400 } },
  { name: 'view-small', url: '?mock=view', size: { width: 420, height: 320 } },
  { name: 'config', url: '?mock=config', size: { width: 1180, height: 820 } },
];

for (const shot of shots) {
  await page.setViewportSize(shot.size);
  await page.goto(`${base}/${shot.url}`, { waitUntil: 'load' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1200);
  /* 本地预览胶囊只在本机出现，截图时藏掉，看真实观感 */
  await page.addStyleTag({ content: '.devbar{display:none!important}' });
  await page.screenshot({ path: `${out}/${shot.name}.png` });
  console.log('拍好', shot.name);
}

/* 深色 */
await page.emulateMedia({ colorScheme: 'dark' });
await page.setViewportSize({ width: 900, height: 560 });
await page.goto(`${base}/?mock=view`, { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.addStyleTag({ content: '.devbar{display:none!important}' });
await page.screenshot({ path: `${out}/view-dark.png` });
console.log('拍好 view-dark');

await browser.close();
