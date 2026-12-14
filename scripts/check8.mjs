import { chromium } from 'playwright';

/* 验证：表格下方的占比区间分布 */
const base = 'https://localhost:5173';
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1180, height: 800 },
  ignoreHTTPSErrors: true,
});
const page = await context.newPage();

const errors = [];
page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

const readDist = async () => {
  if (!(await page.locator('.dist').count())) return '（没有分布块）';
  const title = (await page.locator('.dist-title').innerText()).trim();
  const sub = (await page.locator('.dist-sub').innerText()).trim();
  const rows = await page.locator('.dist-row').evaluateAll(nodes =>
    nodes.map(node => {
      const cells = [...node.querySelectorAll('span')].map(span => span.innerText.trim());
      return cells.join(' | ');
    }),
  );
  return { title, sub, rows };
};

await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.dist', { timeout: 15000 });
await page.waitForTimeout(700);

console.log('=== 默认（毛利额占比，0/5/10/20） ===');
console.log(await readDist());
console.log('SKU 行数：', await page.locator('.pt tbody tr').count());

/* 改区间 */
const boundsInput = page.locator('.field-group').filter({ hasText: '分布统计' }).locator('input.control');
await boundsInput.fill('-10, 0, 10, 20');
await page.waitForTimeout(600);
console.log('=== 改成 -10/0/10/20 ===');
console.log(await readDist());

/* 换统计指标为 货物成本 */
const distBlock = page.locator('.field-group').filter({ hasText: '分布统计' });
await distBlock.locator('select').selectOption({ label: '货物成本' });
await page.waitForTimeout(600);
console.log('=== 改成统计「货物成本」 ===');
console.log(await readDist());

/* 关掉 */
await distBlock.locator('input[type="checkbox"]').uncheck();
await page.waitForTimeout(400);
console.log('关闭后还有分布块吗：', (await page.locator('.dist').count()) ? '有' : '没有（符合预期）');
await distBlock.locator('input[type="checkbox"]').check();
await page.waitForTimeout(400);

/* 切纵向应自动隐藏 */
await page.locator('.segmented button', { hasText: '行是指标' }).click();
await page.waitForTimeout(500);
console.log('纵向布局下分布块：', (await page.locator('.dist').count()) ? '有（不符合预期）' : '没有（符合预期）');
await page.locator('.segmented button', { hasText: '行是维度' }).click();
await page.waitForTimeout(500);

await page.screenshot({ path: '.shots/dist.png' });

console.log('=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
