import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newContext({ viewport: { width: 1450, height: 320 }, ignoreHTTPSErrors: true, deviceScaleFactor: 2 }).then(c => c.newPage());
await page.goto('https://localhost:5173/?mock=view', { waitUntil: 'load' });
await page.waitForSelector('.pt tbody tr');
await page.waitForTimeout(1200);
await page.addStyleTag({ content: '.devbar{display:none!important}' });

const before = await page.evaluate(() => {
  const th1 = document.querySelector('.pt thead tr:nth-child(1) th');
  const th2 = document.querySelector('.pt thead tr:nth-child(2) th');
  return {
    row1H: Math.round(th1.getBoundingClientRect().height),
    row2Top: Math.round(th2.getBoundingClientRect().top - document.querySelector('.pt-scroll').getBoundingClientRect().top),
    headH: Math.round(document.querySelector('.pt thead').getBoundingClientRect().height),
    cardH: Math.round(document.querySelector('.pt-scroll').clientHeight),
  };
});
console.log('未滚动:', JSON.stringify(before));

await page.locator('.pt-scroll').evaluate(n => { n.scrollTop = 300; });
await page.waitForTimeout(400);
await page.screenshot({ path: '.shots/ui/repro-v.png', clip: { x: 0, y: 0, width: 700, height: 200 } });

const after = await page.evaluate(() => {
  const th2 = document.querySelector('.pt thead tr:nth-child(2) th');
  const r = th2.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return {
    row2Rect: `${Math.round(r.top)},${Math.round(r.height)}`,
    命中: `${hit?.tagName}.${hit?.className?.toString().slice(0, 30)}`,
    命中在表头: !!hit?.closest('thead'),
  };
});
console.log('滚动 300 后:', JSON.stringify(after));
await browser.close();
