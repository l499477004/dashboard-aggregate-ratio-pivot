import { chromium } from 'playwright';

const base = 'http://localhost:5273';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1100, height: 620 } });

const errors = [];
page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1600);

const headers = await page.$$eval('.pt thead tr', rows =>
  rows.map(row => [...row.querySelectorAll('th')].map(cell => `${cell.innerText.trim()}(${cell.colSpan})`)),
);
console.log('=== 表头 ===');
console.log(headers);

const body = await page.$$eval('.pt tbody tr', rows =>
  rows.slice(0, 3).map(row => [...row.querySelectorAll('td')].map(cell => cell.innerText.trim()).join(' | ')),
);
console.log('=== 前 3 行 ===');
console.log(body);

const foot = await page.$$eval('.pt tfoot tr', rows =>
  rows.map(row => [...row.querySelectorAll('td')].map(cell => cell.innerText.trim()).join(' | ')),
);
console.log('=== 合计行 ===');
console.log(foot);

// 排序：按基准值降序
await page.locator('.switch', { hasText: '按基准值降序' }).click();
await page.waitForTimeout(400);
const sorted = await page.$$eval('.pt tbody tr', rows =>
  rows.slice(0, 3).map(row => [...row.querySelectorAll('td')].slice(0, 2).map(cell => cell.innerText.trim()).join(' | ')),
);
console.log('=== 排序后前 3 行 ===');
console.log(sorted);

// 切片：京东自营
await page.click('.devbar-toggle');
await page.waitForTimeout(200);
await page.locator('.devbar-panel button', { hasText: '京东自营' }).first().click();
await page.waitForTimeout(600);
const sliced = await page.$$eval('.pt tbody tr', rows =>
  rows.map(row => [...row.querySelectorAll('td')].slice(0, 3).map(cell => cell.innerText.trim()).join(' | ')),
);
console.log('=== 切片 京东自营 ===');
console.log(sliced);
await page.screenshot({ path: '.shots/pivot2.png' });

// 切回纵向布局
await page.locator('.segmented button', { hasText: '行是指标' }).click();
await page.waitForTimeout(800);
const vertical = await page.$$eval('.rt-table tbody tr', rows =>
  rows.map(row => [...row.querySelectorAll('td')].map(cell => cell.innerText.trim()).join(' | ')),
);
console.log('=== 纵向布局 ===');
console.log(vertical);

console.log('=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
