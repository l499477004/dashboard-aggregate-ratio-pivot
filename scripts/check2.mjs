import { chromium } from 'playwright';

const base = 'http://localhost:5273';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });

const errors = [];
page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.waitForTimeout(1500);

const readTable = () =>
  page.$$eval('.rt-table tr', rows =>
    rows.map(row => [...row.querySelectorAll('th,td')].map(cell => cell.innerText.trim()).join(' | ')),
  );

// 1. 打开合计行 + 按占比降序
await page.locator('.switch', { hasText: '合计行' }).click();
await page.locator('.switch', { hasText: '按占比降序' }).click();
await page.waitForTimeout(500);
console.log('=== 合计行 + 降序 ===');
console.log(await readTable());
await page.screenshot({ path: '.shots/table-total.png' });

// 2. 加一行「相减」
await page.locator('.ghost-btn', { hasText: '相减行' }).click();
await page.waitForTimeout(600);
console.log('=== 增加相减行 ===');
console.log(await readTable());

// 3. 切万元 + 2 位小数
await page.locator('select').filter({ hasText: '原值' }).selectOption('wan');
await page.waitForTimeout(500);
console.log('=== 万元单位 ===');
console.log(await readTable());

console.log('=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
