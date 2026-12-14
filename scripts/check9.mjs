import { chromium } from 'playwright';

/* 验证：按占比列升序 / 降序排序 */
const base = 'https://localhost:5173';
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1180, height: 820 },
  ignoreHTTPSErrors: true,
});
const page = await context.newPage();

const errors = [];
page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

/** 读出表头：两行拼起来，占比列记下它在 th 里的序号 */
const readHead = () =>
  page.locator('.pt thead').evaluate(node => {
    const rows = [...node.querySelectorAll('tr')];
    const metrics = [...rows[0].querySelectorAll('th.pt-metric')].map(th => th.innerText.trim());
    const subs = [...rows[1].querySelectorAll('th')].map(th => ({
      text: th.innerText.trim(),
      sorted: th.classList.contains('is-sorted'),
    }));
    return { metrics, subs };
  });

/** 前 N 行的第一列 + 每列占比，用来验证排序方向 */
const readRows = (limit = 5) =>
  page.locator('.pt tbody tr').evaluateAll((nodes, count) => {
    return nodes.slice(0, count).map(node => {
      const cells = [...node.querySelectorAll('td')];
      return {
        label: cells[0].innerText.trim(),
        ratios: cells
          .filter(td => td.classList.contains('pt-pct'))
          .map(td => td.innerText.trim()),
        values: cells
          .filter(td => td.classList.contains('pt-val'))
          .map(td => td.innerText.trim()),
      };
    });
  }, limit);

/** 把 "12.3%" 变成数字，方便判断单调性 */
const nums = list => list.map(text => Number(String(text).replace(/[%,\s]/g, '')) || 0);
const isDesc = list => list.every((value, index) => index === 0 || list[index - 1] >= value - 1e-9);
const isAsc = list => list.every((value, index) => index === 0 || list[index - 1] <= value + 1e-9);

await page.goto(`${base}/?mock=config`, { waitUntil: 'load' });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.pt tbody tr', { timeout: 15000 });
await page.waitForTimeout(700);

const head = await readHead();
console.log('=== 指标列 ===');
console.log(head.metrics.map((label, index) => `${index}: ${label}`).join('  '));

/* ---------- 1. 默认：基准列按汇总值降序 ---------- */
let rows = await readRows(6);
let baseValues = nums(rows.map(row => row.values[0]));
console.log('\n=== 默认排序（基准列 = 成交金额，按汇总值降序） ===');
console.log(rows.map(row => `${row.label} ${row.values[0]} (${row.ratios[0]})`).join('\n'));
console.log('是否降序：', isDesc(baseValues) ? '是（符合预期）' : '否（不符合预期）');
console.log('排序中的表头：', (await readHead()).subs.map((sub, i) => (sub.sorted ? `${i}:${sub.text}` : null)).filter(Boolean).join(' '));

/* ---------- 2. 点毛利额那一列的占比表头 ---------- */
const pctHeads = page.locator('.pt thead tr:nth-child(2) th.pt-sortable');
const metricCount = head.metrics.length;
const grossIndex = head.metrics.findIndex(label => /毛利|利润/.test(label));
const targetIndex = grossIndex >= 0 ? grossIndex : metricCount - 1;
console.log(`\n=== 点击「${head.metrics[targetIndex]}」的占比表头 ===`);
await pctHeads.nth(targetIndex).click();
await page.waitForTimeout(500);

rows = await readRows(8);
let col = nums(rows.map(row => row.ratios[targetIndex]));
console.log(rows.map(row => `${row.label} ${row.ratios[targetIndex]}`).join('\n'));
console.log('是否降序：', isDesc(col) ? '是（符合预期）' : '否（不符合预期）');
console.log('表头状态：', JSON.stringify((await readHead()).subs[targetIndex * 2 + 1]));

/* ---------- 3. 再点一次应转升序 ---------- */
console.log('\n=== 再点一次（应转升序） ===');
await pctHeads.nth(targetIndex).click();
await page.waitForTimeout(500);
rows = await readRows(8);
col = nums(rows.map(row => row.ratios[targetIndex]));
console.log(rows.map(row => `${row.label} ${row.ratios[targetIndex]}`).join('\n'));
console.log('是否升序：', isAsc(col) ? '是（符合预期）' : '否（不符合预期）');
console.log('表头状态：', JSON.stringify((await readHead()).subs[targetIndex * 2 + 1]));

/* ---------- 4. 配置面板：改排序指标 + 方向 ---------- */
console.log('\n=== 配置面板：排序区块 ===');
const sortBlock = page.locator('.field-group').filter({ hasText: '按占比排序' });
await sortBlock.locator('select').selectOption({ label: head.metrics[0] });
await page.waitForTimeout(400);
await sortBlock.locator('.segmented button', { hasText: '升序' }).click();
await page.waitForTimeout(500);
rows = await readRows(6);
const firstCol = nums(rows.map(row => row.values[0]));
console.log('配置成「按第一列 + 升序」后：');
console.log(rows.map(row => `${row.label} ${row.values[0]} (${row.ratios[0]})`).join('\n'));
console.log('是否升序：', isAsc(firstCol) ? '是（符合预期）' : '否（不符合预期）');
console.log(
  '表头标记：',
  (await readHead()).subs.map((sub, i) => (sub.sorted ? `${i}:${sub.text}` : null)).filter(Boolean).join(' '),
);

/* ---------- 5. 关掉排序应回到原始顺序 ---------- */
console.log('\n=== 关掉排序 ===');
await sortBlock.locator('input[type="checkbox"]').uncheck();
await page.waitForTimeout(500);
const labelsNoSort = (await readRows(6)).map(row => row.label);
console.log('前 6 行：', labelsNoSort.join(' / '));
console.log('还有表头标记吗：', (await readHead()).subs.some(sub => sub.sorted) ? '有（不符合预期）' : '没有（符合预期）');

await sortBlock.locator('input[type="checkbox"]').check();
await page.waitForTimeout(400);

/* ---------- 6. 纵向布局：指标行也按占比排序 ---------- */
console.log('\n=== 纵向布局（行是指标，当前升序） ===');
await page.locator('.segmented button', { hasText: '行是指标' }).click();
await page.waitForTimeout(600);
const verticalRows = await page.locator('.rt-table tbody tr').evaluateAll(nodes =>
  nodes.map(node => [...node.querySelectorAll('td')].map(td => td.innerText.trim().split('\n')[0]).join(' | ')),
);
console.log(verticalRows.join('\n'));
await page.locator('.segmented button', { hasText: '行是维度' }).click();
await page.waitForTimeout(600);

/* 点击表头时浏览器会横向滚动，截图前复位，看真实首屏 */
await page.locator('.pt-scroll').evaluate(node => {
  node.scrollLeft = 0;
  node.scrollTop = 0;
});
await page.waitForTimeout(300);
console.log('\n复位滚动后首屏表头：', JSON.stringify((await readHead()).subs.slice(0, 3)));
await page.screenshot({ path: '.shots/sort.png' });

console.log('\n=== 错误 ===');
console.log(errors.length ? errors : '无');

await browser.close();
