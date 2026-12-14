import { chromium } from 'playwright';

const base = 'http://localhost:5273';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });

const errors = [];
page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

await page.goto(`${base}/?mock=view`, { waitUntil: 'load' });
await page.waitForTimeout(1500);

const readTable = async () => {
  return page.$$eval('.rt-table tbody tr', rows =>
    rows.map(row => {
      const cells = row.querySelectorAll('td');
      return [cells[0]?.innerText.trim(), cells[1]?.innerText.trim(), cells[2]?.innerText.trim()];
    }),
  );
};

console.log('=== 初始 ===');
console.log(await readTable());

// 打开本地预览面板，勾选「天猫旗舰店」
await page.click('.devbar-toggle');
await page.waitForTimeout(200);
const shopBtn = page.locator('.devbar-panel button', { hasText: '天猫旗舰店' }).first();
await shopBtn.click();
await page.waitForTimeout(600);

console.log('=== 切片：天猫旗舰店 ===');
console.log(await readTable());

// 再叠加 SPU 切片
const spuBtn = page.locator('.devbar-panel button', { hasText: '轻氧精华' }).first();
await spuBtn.click();
await page.waitForTimeout(600);

console.log('=== 切片：天猫 + 轻氧精华 ===');
console.log(await readTable());

await page.screenshot({ path: '.shots/sliced.png' });

// 配置态检查
await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.screenshot({ path: '.shots/config2.png' });

const thAlign = await page.$$eval('.rt-table th', els =>
  els.map(el => ({ text: el.innerText, align: getComputedStyle(el).textAlign })),
);
console.log('=== 表头对齐 ===');
console.log(thAlign);

console.log('=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
