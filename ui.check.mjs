// End-to-end check in a real browser (optional; needs Playwright + Chrome).
// Run: node tests/browser/ui.check.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/npm-tools/node_modules/playwright')); }
const url = 'file://' + fileURLToPath(new URL('../../dist/plain-money.html', import.meta.url));
const shots = process.env.SHOTS;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', acceptDownloads: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const requests = []; page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('blob:')) requests.push(r.url()); });
const text = async () => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
const go = async (s) => { await page.click(`nav.bottom a[href="#${s}"]`); await page.waitForSelector(`nav.bottom a[href="#${s}"][aria-current]`); };
const save = async () => { await page.locator('#dlg button[type=submit]:not([data-again])').click(); };

await page.goto(url);
await page.selectOption('#f_currency', 'USD');
await page.fill('#f_gross', '4000');
await page.click('text=Start tracking');

// 10,000 in a bank account
await page.click('text=Add an account or cash');
await page.fill('#f_name', 'Bank'); await page.fill('#f_amount', '10,000'); await save();
// 2,000 of existing debt, 300 a month
await go('debts');
await page.click('text=Add debt');
await page.fill('#f_lender', 'Loan Co'); await page.selectOption('#f_type', 'personal_loan'); await page.fill('#f_amount', '2000'); await page.fill('#f_monthlyPayment', '300'); await save();
await go('home');
let t = await text();
assert.match(t, /Net worth \$8,000\.00/i); assert.match(t, /Total assets \$10,000\.00/i); assert.match(t, /Total liabilities \$2,000\.00/i);
assert.match(t, /Debt-to-assets ratio 20\.0%/i); assert.match(t, /Debt-to-income ratio 7\.5%/i);

// validation: empty amount is refused with a message
await page.click('.fab'); await save();
assert.match(await page.locator('#dlg').innerText(), /Enter an amount/i);
// repay 500 principal + 20 interest
await page.click('#dlg label:has-text("Debt repayment")');
await page.fill('#f_principal', '500'); await page.fill('#f_interest', '20'); await save();
t = await text();
assert.match(t, /Net worth \$7,980\.00/i); assert.match(t, /Total assets \$9,480\.00/i); assert.match(t, /Total liabilities \$1,500\.00/i);
assert.match(t, /Spending this month \$20\.00/i);

// metro fare: Transport → Metro with origin and destination
await page.click('.fab');
await page.fill('#f_amount', '2.60'); await page.selectOption('#f_categoryId', { label: 'Transport' }); await page.selectOption('#f_subId', { label: 'Metro' });
await page.fill('#f_origin', 'Station A'); await page.fill('#f_destination', 'Station B'); await save();
t = await text();
assert.match(t, /Available cash and bank \$9,477\.40/i); assert.match(t, /Spending this month \$22\.60/i);

// persistence: reload the page
await page.reload();
t = await text();
assert.match(t, /Net worth \$7,977\.40/i, 'data survives a reload');

// search + edit + delete
await go('transactions');
await page.fill('#tx_q', 'station b');
assert.match(await page.locator('#txlist').innerText(), /1 shown/i);
await page.click('#txlist button.line');
await page.fill('#f_amount', '3.00'); await save();
await go('home');
assert.match(await text(), /Available cash and bank \$9,477\.00/i, 'edit updates balance');
await go('transactions');
await page.click('#txlist button.line >> nth=0');
await page.click('#dlg >> text=Delete'); await page.click('#confirm .btn.danger');
await go('home');
assert.match(await text(), /Available cash and bank \$9,480\.00/i, 'delete updates balance');

// reports
await go('reports');
t = await text(); assert.match(t, /Your debt went down by \$500\.00/i);
await page.click('text=Cash movement'); t = await text();
assert.match(t, /Total out \$520\.00/i); assert.match(t, /✓/i);
await page.click('main .seg >> text=Spending'); t = await text();
assert.match(t, /Total spending \$20\.00/i);

// backup download, erase, restore
await go('setup');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Download full backup')]);
const fs = await import('node:fs'); const backup = fs.readFileSync(await dl.path(), 'utf8');
assert.equal(JSON.parse(backup).data.entries.length, 1);
await page.click('text=Run self-check'); assert.match(await text(), /All checks passed/i);
await page.click('text=/Erase all my data/'); await page.click('#confirm >> text=Erase everything');
assert.match(await page.locator('#app').innerText(), /Set up/i);
await page.reload(); assert.match(await page.locator('#app').innerText(), /Set up/i, 'erase persists');
await page.click('text=Restore from a backup');
await page.fill('#f_text', '{"app":"plain-money","kind":"full-backup","format":1,"data":{}}'); await page.click('text=Check backup');
assert.match(await page.locator('#dlg').innerText(), /was not restored/i, 'invalid backup refused');
await page.fill('#f_text', backup); await page.click('text=Check backup'); await page.click('#confirm >> text=Replace my data'); await go('home');
assert.match(await text(), /Net worth \$7,980\.00/i, 'restore brings everything back');

// demo data is separate
await go('setup'); await page.click('text=Open demo data');
assert.match(await text(), /Demo data/i);
if (shots) { await page.screenshot({ path: `${shots}/m-home.png`, fullPage: true }); await page.click('.fab'); await page.screenshot({ path: `${shots}/m-add.png` }); await page.click('text=Close');
  for (const s of ['transactions', 'accounts', 'debts', 'reports', 'setup']) { await go(s); await page.screenshot({ path: `${shots}/m-${s}.png`, fullPage: true }); }
  await page.setViewportSize({ width: 1280, height: 900 }); await page.click('nav.side a[href="#home"]'); await page.screenshot({ path: `${shots}/d-home.png`, fullPage: true });
  await page.click('nav.side a[href="#reports"]'); for (const tab of ['Spending', 'Cash movement', 'Debts', 'Net worth']) { await page.click(`main .seg >> text=${tab}`); await page.screenshot({ path: `${shots}/d-rep-${tab.replace(' ', '')}.png`, fullPage: true }); }
  await page.emulateMedia({ colorScheme: 'dark' }); await page.click('nav.side a[href="#home"]'); await page.screenshot({ path: `${shots}/d-home-dark.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' }); await page.setViewportSize({ width: 390, height: 844 }); }
await page.click('text=Exit demo');
assert.match(await text(), /Net worth \$7,980\.00/i, 'real data untouched by demo');

assert.deepEqual(errors, [], 'no script errors');
assert.deepEqual(requests, [], 'no network requests');
await browser.close();
console.log('Browser check passed.');
