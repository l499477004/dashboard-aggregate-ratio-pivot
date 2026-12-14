import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newContext({ viewport: { width: 900, height: 560 }, ignoreHTTPSErrors: true }).then(c => c.newPage());
await page.goto('https://localhost:5173/?mock=view', { waitUntil: 'load' });
await page.waitForTimeout(1300);
await page.addStyleTag({ content: '.devbar{display:none!important}' });

/* 1. 悬停某行 */
await page.locator('.pt tbody tr').nth(3).hover();
await page.waitForTimeout(200);
await page.screenshot({ path: '.shots/ui/state-hover.png' });

/* 2. 表格滚到中间，看吸底合计行 */
await page.locator('.pt-scroll').evaluate(node => { node.scrollTop = 1200; });
await page.waitForTimeout(300);
await page.screenshot({ path: '.shots/ui/state-scrolled.png' });

/* 3. 打开筛选面板 */
await page.locator('.fb-btn').nth(1).click();
await page.waitForTimeout(300);
await page.screenshot({ path: '.shots/ui/state-filter.png' });

console.log('done');
await browser.close();
