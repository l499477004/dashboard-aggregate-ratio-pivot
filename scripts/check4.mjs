import { chromium } from 'playwright';

const base = 'http://localhost:5273';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1150, height: 640 } });

const errors = [];
page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1600);

const header = await page.$$eval('.pt thead tr', rows =>
  rows.map(row => [...row.querySelectorAll('th')].map(cell => `${cell.innerText.trim()}(${cell.colSpan}/${cell.rowSpan})`)),
);
console.log('=== 表头 ===');
console.log(header);

const body = await page.$$eval('.pt tbody tr', rows =>
  rows.slice(0, 3).map(row => [...row.querySelectorAll('td')].map(cell => cell.innerText.trim()).join(' | ')),
);
console.log('=== 前 3 行 ===');
console.log(body);

const foot = await page.$$eval('.pt tfoot tr', rows =>
  rows.map(row => [...row.querySelectorAll('td')].map(cell => `${cell.innerText.trim()}[${cell.colSpan}]`).join(' | ')),
);
console.log('=== 合计行 ===');
console.log(foot);

// 勾一个展示列：SPU
await page.locator('.chip', { hasText: '二级类目' }).click();
await page.waitForTimeout(600);
const header2 = await page.$$eval('.pt thead tr:first-child th', els => els.map(el => el.innerText.trim()));
console.log('=== 加 二级类目 展示列后表头 ===');
console.log(header2);
await page.screenshot({ path: '.shots/dims.png' });

console.log('=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
