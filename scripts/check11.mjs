import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newContext({ viewport: { width: 900, height: 520 }, ignoreHTTPSErrors: true, deviceScaleFactor: 2 }).then(c => c.newPage());
await page.goto('https://localhost:5173/?mock=view', { waitUntil: 'load' });
await page.waitForSelector('.pt tbody tr');
await page.waitForTimeout(1200);
await page.addStyleTag({ content: '.devbar{display:none!important}' });

const scroll = page.locator('.pt-scroll');

/* 1. 横向滚到中间，看冻结列是否还钉在左边 */
await scroll.evaluate(node => { node.scrollLeft = 420; });
await page.waitForTimeout(350);
await page.screenshot({ path: '.shots/ui/frozen-h.png' });

const frozenInfo = await page.evaluate(() => {
  const cells = document.querySelectorAll('.pt tbody tr:first-child td');
  const box = document.querySelector('.pt-scroll').getBoundingClientRect();
  return Array.from(cells).slice(0, 5).map((td, i) => {
    const r = td.getBoundingClientRect();
    const cs = getComputedStyle(td);
    return `第${i}列 left=${Math.round(r.left - box.left)} sticky=${cs.position} z=${cs.zIndex} cls=${td.className}`;
  }).join('\n');
});
console.log('--- 横向滚动 420px 后各列位置 ---');
console.log(frozenInfo);

/* 2. 纵向滚到中间，检查表头是否压住数据 */
await scroll.evaluate(node => { node.scrollLeft = 0; node.scrollTop = 900; });
await page.waitForTimeout(350);
await page.screenshot({ path: '.shots/ui/frozen-v.png' });

const overlap = await page.evaluate(() => {
  const head = document.querySelector('.pt thead tr:last-child th');
  const headRect = head.getBoundingClientRect();
  /* 在表头中间取一点，看最上层元素是不是表头自己 */
  const x = headRect.left + headRect.width / 2;
  const y = headRect.top + headRect.height / 2;
  const top = document.elementFromPoint(x, y);
  const inHead = !!top?.closest('thead');
  /* 表头底部再往下 2px，应该已经是数据行 */
  const below = document.elementFromPoint(x, headRect.bottom + 3);
  return {
    headZ: getComputedStyle(head).zIndex,
    firstTdZ: getComputedStyle(document.querySelector('.pt tbody td')).zIndex,
    topIsHead: inHead,
    belowIs: below?.closest('thead') ? '表头(异常)' : (below?.closest('tbody') ? '数据行(正常)' : below?.className),
  };
});
console.log('--- 纵向滚动 900px 后 ---');
console.log(JSON.stringify(overlap, null, 0));

/* 3. 分布块有没有滚动条 */
const distOverflow = await page.evaluate(() => {
  const list = document.querySelector('.dist-list');
  if (!list) return '无分布块';
  const cs = getComputedStyle(list);
  return `scrollHeight=${list.scrollHeight} clientHeight=${list.clientHeight} scrollbar=${cs.scrollbarWidth}`;
});
console.log('--- 分布块 ---');
console.log(distOverflow);

await browser.close();
