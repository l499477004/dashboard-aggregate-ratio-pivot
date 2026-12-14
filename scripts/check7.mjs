import { chromium } from 'playwright';

/* 验证：筛选维度可配置（顺序、移除后清理筛选值） */
const base = 'https://localhost:5173';
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1180, height: 760 },
  ignoreHTTPSErrors: true,
});
const page = await context.newPage();

const errors = [];
page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

const barButtons = () => page.locator('.fb-btn').allInnerTexts();
const meta = async () => (await page.locator('.fb-meta').innerText()).replace(/\s+/g, ' ');

await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.fb-meta', { timeout: 15000 });
await page.waitForTimeout(700);

console.log('=== 未配置（自动推断） ===');
console.log(await barButtons());

const dimBlock = page.locator('.field-group').filter({ hasText: '筛选维度' });

/* 按「二级类目 → 店铺名称」的顺序勾两个 */
await dimBlock.locator('.chip', { hasText: '二级类目' }).click();
await page.waitForTimeout(200);
await dimBlock.locator('.chip', { hasText: '店铺名称' }).click();
await page.waitForTimeout(500);

console.log('=== 勾选 二级类目 → 店铺名称 后 ===');
console.log('筛选栏：', await barButtons());
console.log('维度按钮文案：', await dimBlock.locator('.chip-on').allInnerTexts());

/* 用店铺筛一下 */
await page.locator('.fb-btn', { hasText: '店铺名称' }).click();
await page.waitForTimeout(250);
await page.locator('.fb-panel .chip').first().click();
await page.waitForTimeout(500);
console.log('筛选后：', await meta());

/* 把店铺从维度里去掉，筛选值应被清理 */
await dimBlock.locator('.chip', { hasText: '店铺名称' }).click();
await page.waitForTimeout(500);
console.log('=== 移除「店铺名称」维度后 ===');
console.log('筛选栏：', await barButtons());
console.log('状态：', await meta(), '（应恢复全量）');

/* 保存并检查持久化 */
await page.locator('.save-btn').click();
await page.waitForTimeout(800);
const stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem('ratio-table-mock-config') ?? 'null'));
console.log('持久化 filterFieldIds =', stored?.filterFieldIds);

/* 展示态应沿用配置的维度 */
await page.goto(`${base}/?mock=view`, { waitUntil: 'load' });
await page.waitForSelector('.fb', { timeout: 15000 });
await page.waitForTimeout(600);
console.log('=== 展示态 ===');
console.log('筛选栏：', await barButtons());

await page.screenshot({ path: '.shots/fb-config.png' });

console.log('=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
