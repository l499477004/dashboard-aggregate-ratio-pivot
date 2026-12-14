import { chromium } from 'playwright';

/* 验证：保存配置后组件按新配置重算（走 saveConfig → onConfigChange） */
const base = 'https://localhost:5173';
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1180, height: 700 },
  ignoreHTTPSErrors: true,
});
const page = await context.newPage();

const errors = [];
page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.pt', { timeout: 15000 });
await page.waitForTimeout(600);

console.log('初始布局：横向（.pt 存在 =', await page.locator('.pt').count(), '）');

/* 切成纵向并保存 */
await page.locator('.segmented button', { hasText: '行是指标' }).click();
await page.waitForTimeout(300);
console.log('切换后 .rt-table 存在 =', await page.locator('.rt-table').count());

await page.locator('.save-btn').click();
await page.waitForTimeout(900);
console.log('保存按钮文案：', (await page.locator('.save-btn').innerText()).trim());

const stored = await page.evaluate(() => window.localStorage.getItem('ratio-table-mock-config'));
const parsed = stored ? JSON.parse(stored) : null;
console.log('持久化字段：', parsed ? Object.keys(parsed).sort().join(', ') : '无');
console.log('layout =', parsed?.layout, '| 是否还带 filters：', parsed && 'filters' in parsed ? '有' : '没有（符合预期）');

/* 展示态下组件应保持纵向 */
await page.goto(`${base}/?mock=view`, { waitUntil: 'load' });
await page.waitForSelector('.rt-table', { timeout: 15000 });
await page.waitForTimeout(500);
console.log('展示态：.rt-table 存在 =', await page.locator('.rt-table').count(), '| 筛选栏存在 =', await page.locator('.fb').count());

await page.screenshot({ path: '.shots/view-vertical.png' });

console.log('=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
