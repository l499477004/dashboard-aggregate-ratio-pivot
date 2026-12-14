import { chromium } from 'playwright';

/* 验证：组件自带筛选栏 + 本地聚合 */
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

const meta = async () => (await page.locator('.fb-meta').innerText()).replace(/\s+/g, ' ');
const foot = async () =>
  (await page.locator('.rt-empty').count())
    ? `空：${(await page.locator('.rt-empty').innerText()).trim()}`
    : (await page.locator('.pt tfoot tr').first().innerText()).replace(/\s+/g, ' ');

await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.fb-meta', { timeout: 15000 });
await page.waitForTimeout(800);

console.log('=== 初始 ===');
console.log('状态：', await meta());
console.log('合计：', await foot());
console.log('SKU 行数：', await page.locator('.pt tbody tr').count());
console.log('筛选按钮：', await page.locator('.fb-btn').allInnerTexts());

/* 店铺筛选 */
await page.locator('.fb-btn', { hasText: '店铺名称' }).click();
await page.waitForTimeout(300);
const firstShop = page.locator('.fb-panel .chip').first();
const shopName = (await firstShop.innerText()).trim();
await firstShop.click();
await page.waitForTimeout(500);

console.log(`=== 选中店铺「${shopName}」 ===`);
console.log('状态：', await meta());
console.log('合计：', await foot());
console.log('SKU 行数：', await page.locator('.pt tbody tr').count());
await page.screenshot({ path: '.shots/fb-shop.png' });

/* 叠加一级类目，故意选到空交集 */
await page.locator('.fb-btn', { hasText: '一级类目' }).click();
await page.waitForTimeout(300);
await page.locator('.fb-panel .chip', { hasText: '厨具' }).first().click();
await page.waitForTimeout(500);
console.log('=== 再叠一级类目「厨具」 ===');
console.log('状态：', await meta());
console.log('合计：', await foot());

/* 清空 */
await page.locator('.fb-clear').click();
await page.waitForTimeout(400);
console.log('=== 清空后 ===');
console.log('状态：', await meta());
console.log('合计：', await foot());

/* 日期范围 */
await page.locator('.fb-btn', { hasText: '日期' }).click();
await page.waitForTimeout(300);
await page.locator('.fb-date').nth(0).fill('2026-12-01');
await page.locator('.fb-date').nth(1).fill('2026-12-05');
await page.waitForTimeout(600);
console.log('=== 日期 12-01 ~ 12-05 ===');
console.log('状态：', await meta());
console.log('合计：', await foot());
await page.screenshot({ path: '.shots/fb-date.png' });

/* 配置面板里不该再有筛选 */
const panelHasFilter = await page.locator('.panel .field-label', { hasText: '筛选' }).count();
console.log('配置面板是否还有筛选区块：', panelHasFilter === 0 ? '没有（符合预期）' : '还有');

console.log('=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
