import { chromium } from 'playwright';
const browser = await chromium.launch();

/* 1. 小卡片：滚动后只应固定 1 列 */
const small = await browser.newContext({ viewport: { width: 420, height: 320 }, ignoreHTTPSErrors: true }).then(c => c.newPage());
await small.goto('https://localhost:5173/?mock=view', { waitUntil: 'load' });
await small.waitForSelector('.pt tbody tr');
await small.waitForTimeout(1200);
await small.locator('.pt-scroll').evaluate(n => { n.scrollLeft = 300; });
await small.waitForTimeout(400);
const smallInfo = await small.evaluate(() => {
  const wrap = document.querySelector('.pt-scroll').getBoundingClientRect();
  const cells = Array.from(document.querySelector('.pt tbody tr').cells).slice(0, 3);
  return cells.map((td, i) => `第${i}列 left=${Math.round(td.getBoundingClientRect().left - wrap.left)} ${td.className}`);
});
console.log('--- 420 宽横向滚动 300 ---');
console.log(smallInfo.join('\n'));
await small.close();

/* 2. 拖拽列宽后冻结偏移是否跟着变 */
const page = await browser.newContext({ viewport: { width: 900, height: 560 }, ignoreHTTPSErrors: true }).then(c => c.newPage());
await page.goto('https://localhost:5173/?mock=view', { waitUntil: 'load' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.pt tbody tr');
await page.waitForTimeout(1000);

const lefts = () => page.evaluate(() => {
  const wrap = document.querySelector('.pt-scroll').getBoundingClientRect();
  return Array.from(document.querySelector('.pt tbody tr').cells).slice(0, 3)
    .map(td => Math.round(td.getBoundingClientRect().left - wrap.left));
});
console.log('--- 拖拽前冻结列 left ---');
console.log(await lefts());

/* 把首列拖宽 60 */
const handle = page.locator('.pt thead tr:nth-child(1) th.pt-corner .pt-resize');
const box = await handle.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(500);
console.log('--- 首列拖宽 60 后 ---');
console.log(await lefts());

/* 横向滚动确认不错位 */
await page.locator('.pt-scroll').evaluate(n => { n.scrollLeft = 400; });
await page.waitForTimeout(400);
console.log('--- 滚动 400 后 ---');
console.log(await lefts());
await page.screenshot({ path: '.shots/ui/frozen-resized.png' });
await browser.close();
