import { chromium } from 'playwright';

/* 验证：列宽拖动 + 占比进度条 */
const base = 'https://localhost:5173';
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1000, height: 700 },
  ignoreHTTPSErrors: true,
});
const page = await context.newPage();

const errors = [];
page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

const colWidths = () =>
  page.locator('.pt tbody tr').first().evaluate(row =>
    [...row.querySelectorAll('td')].map(td => Math.round(td.getBoundingClientRect().width)),
  );

const tableWidth = () => page.locator('.pt').evaluate(el => Math.round(el.getBoundingClientRect().width));

/** 拖某个把手，dx 为位移 */
async function drag(handle, dx) {
  await handle.scrollIntoViewIfNeeded();
  const box = await handle.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(350);
}

const changed = (before, after) =>
  before.map((w, i) => (w !== after[i] ? `${i}: ${w}→${after[i]}` : null)).filter(Boolean);

await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.pt tbody tr', { timeout: 15000 });
await page.waitForTimeout(700);

const before = await colWidths();
console.log('=== 初始列宽 ===');
console.log(before.join(' | '), '| 表格总宽', await tableWidth());
console.log('布局：', await page.locator('.pt').evaluate(el => getComputedStyle(el).tableLayout));

const handles = page.locator('.pt thead tr:nth-child(2) th .pt-resize');
console.log('表头把手数量：', await handles.count(), '（6 指标 × 2 = 12）');

/* 第 4 个指标组的占比列（td 下标 8） */
const PCT_TD_INDEX = 4;
const target = page.locator(".pt thead tr:nth-child(2) th .pt-resize").nth(1);

/* ---------- 1. 拖宽 ---------- */
await drag(target, 70);
const afterWide = await colWidths();
console.log('\n=== 拖宽 70px ===');
console.log(afterWide.join(' | '), '| 表格总宽', await tableWidth());
console.log('变化的列：', changed(before, afterWide).join(', '), `（目标 ${PCT_TD_INDEX}）`);
console.log('布局切换为：', await page.locator('.pt').evaluate(el => getComputedStyle(el).tableLayout));
console.log('面板显示：', await page.locator('.field-group').filter({ hasText: '列宽' }).locator('.field-count').innerText());

/* ---------- 2. 拖窄 ---------- */
await drag(target, -45);
const afterNarrow = await colWidths();
console.log('\n=== 再拖窄 45px ===');
console.log(afterNarrow.join(' | '));
console.log('变化的列：', changed(afterWide, afterNarrow).join(', '));

/* ---------- 3. 双击恢复默认 ---------- */
await target.scrollIntoViewIfNeeded();
await target.dblclick();
await page.waitForTimeout(350);
const afterReset = await colWidths();
console.log('\n=== 双击恢复默认 ===');
console.log(afterReset.join(' | '), '| 表格总宽', await tableWidth());
console.log('变化的列：', changed(afterNarrow, afterReset).join(', '), '（期望 ≈82）');

/* ---------- 4. 点占比表头仍能排序（把手没吃掉点击） ---------- */
const firstPct = page.locator('.pt thead tr:nth-child(2) th.pt-sortable').first();
const arrow = () => firstPct.locator('.pt-sort-arrow').innerText().catch(() => '无');
const arrowBefore = await arrow();
await firstPct.click();
await page.waitForTimeout(400);
const arrowAfter = await arrow();
console.log('\n=== 点占比表头 ===');
console.log(`箭头 ${arrowBefore} → ${arrowAfter}`, arrowBefore !== arrowAfter ? '（排序生效）' : '（没反应，不符合预期）');

/* ---------- 5. 进度条 ---------- */
const bars = await page.locator('.pt tbody .pt-pbar').evaluateAll(nodes =>
  nodes.slice(0, 5).map(node => `${node.style.width.padEnd(9)} ${node.style.background}`),
);
console.log('\n=== 进度条（前 5 个） ===');
bars.forEach(line => console.log('  ' + line));
console.log(
  '基准列（第 1 个占比列）有进度条吗：',
  (await page.locator('.pt tbody tr').first().locator('td.pt-pct').first().locator('.pt-pbar').count())
    ? '有（不符合预期）'
    : '没有（符合预期）',
);

const barBlock = page.locator('.field-group').filter({ hasText: '占比进度条' });
console.log('图例：', (await barBlock.locator('.band-item').allInnerTexts()).join(' / '));

await barBlock.locator('input[type="checkbox"]').nth(1).uncheck();
await page.waitForTimeout(350);
console.log(
  '关掉分色后：',
  (await page.locator('.pt tbody .pt-pbar').evaluateAll(nodes => [...new Set(nodes.map(n => n.style.background))])).join(', '),
);

await barBlock.locator('input[type="checkbox"]').nth(1).check();
await page.waitForTimeout(200);
await barBlock.locator('input.control').fill('0, 1, 2, 3');
await page.waitForTimeout(500);
console.log(
  '边界改成 0/1/2/3 后的颜色：',
  (await page.locator('.pt tbody .pt-pbar').evaluateAll(nodes => [...new Set(nodes.map(n => n.style.background))])).join(', '),
);
console.log('改完图例：', (await barBlock.locator('.band-item').allInnerTexts()).join(' / '));

await page.locator('.pt-scroll').evaluate(node => {
  node.scrollLeft = 0;
  node.scrollTop = 0;
});
await page.waitForTimeout(300);
await page.screenshot({ path: '.shots/ui/colwidth.png' });

console.log('\n=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
