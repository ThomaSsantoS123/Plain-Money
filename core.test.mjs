import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/core.js';

const D0 = '2026-01-01';
const A = (id) => ({ kind: 'account', id });

/** 10,000 in cash/bank and 2,000 of existing debt, as in the acceptance example. */
function setup() {
  const st = C.newState({ currency: 'USD', digits: 2, trackingStart: D0 });
  const bank = C.saveItem(st, 'account', { name: 'Bank', type: 'bank', openingBalance: 800000, openingDate: D0 }).item.id;
  const cash = C.saveItem(st, 'account', { name: 'Cash', type: 'cash', openingBalance: 200000, openingDate: D0 }).item.id;
  const debt = C.saveItem(st, 'debt', { lender: 'Loan Co', type: 'personal_loan', openingBalance: 200000, openingDate: D0, monthlyPayment: 30000 }).item.id;
  return { st, bank, cash, debt };
}
const add = (st, e) => { const r = C.addEntry(st, e, '2026-12-31'); assert.equal(r.ok, true, JSON.stringify(r.errors)); return r.entry; };
const food = { categoryId: 'c_food', subId: 'c_food_1' };

test('acceptance example: 10,000 assets, 2,000 debt, repay 500 + 20 interest', () => {
  const { st, bank, debt } = setup();
  let p = C.position(st, D0);
  assert.equal(p.totalAssets, 1000000);
  assert.equal(p.totalLiabilities, 200000);
  assert.equal(p.netWorth, 800000);
  assert.equal(C.ratios(st, D0).dta.value, 20);

  add(st, { type: 'repayment', date: '2026-01-10', principal: 50000, interest: 2000, fee: 0, debtId: debt, accountId: bank });
  p = C.position(st, '2026-01-10');
  assert.equal(p.totalAssets, 948000);
  assert.equal(p.totalLiabilities, 150000);
  assert.equal(p.netWorth, 798000);

  const cm = C.cashMovement(st, '2026-01-02', '2026-01-31');
  assert.equal(cm.totalOut, 52000, 'cash outflow is 520');
  assert.deepEqual([cm.out.debtPrincipal, cm.out.debtInterest, cm.out.debtFees], [50000, 2000, 0]);
  const sp = C.spendingReport(st, '2026-01-02', '2026-01-31');
  assert.equal(sp.spending, 2000, 'only the 20 interest is an expense');
  assert.equal(sp.byCategory[0].categoryId, C.INTEREST_CAT);
  assert.equal(C.selfCheck().pass, true);
});

test('opening balances are not income or expenses', () => {
  const { st } = setup();
  const sp = C.spendingReport(st, '2025-01-01', '2026-12-31');
  assert.equal(sp.income, 0); assert.equal(sp.spending, 0);
  const nw = C.netWorthChange(st, D0, '2026-01-31');
  assert.equal(nw.openingsAdded, 800000); assert.equal(nw.fromActivity, 0); assert.equal(nw.explained, true);
});

test('transfers between own accounts change nothing but the two balances', () => {
  const { st, bank, cash } = setup();
  const before = C.position(st, '2026-02-01');
  add(st, { type: 'transfer', date: '2026-01-15', amount: 123456, from: A(bank), to: A(cash) });
  const after = C.position(st, '2026-02-01');
  assert.equal(after.totalAssets, before.totalAssets);
  assert.equal(after.netWorth, before.netWorth);
  assert.equal(after.balances.account.get(bank), 800000 - 123456);
  assert.equal(after.balances.account.get(cash), 200000 + 123456);
  const sp = C.spendingReport(st, D0, '2026-02-01');
  assert.equal(sp.income, 0); assert.equal(sp.spending, 0);
  const cm = C.cashMovement(st, '2026-01-02', '2026-02-01');
  assert.equal(cm.totalIn, 0); assert.equal(cm.totalOut, 0); assert.equal(cm.internalTransfers, 123456); assert.equal(cm.reconciles, true);
  assert.ok(C.validateEntry(st, { type: 'transfer', date: '2026-01-15', amount: 1, from: A(bank), to: A(bank) }).errors.to);
});

test('borrowing raises cash and debt equally and is not income', () => {
  const { st, bank, debt } = setup();
  add(st, { type: 'borrow', date: '2026-01-05', amount: 300000, debtId: debt, accountId: bank });
  const p = C.position(st, '2026-01-05');
  assert.equal(p.totalAssets, 1300000); assert.equal(p.totalLiabilities, 500000); assert.equal(p.netWorth, 800000);
  assert.equal(C.spendingReport(st, D0, '2026-01-31').income, 0);
  assert.equal(C.cashMovement(st, '2026-01-02', '2026-01-31').in.borrowed, 300000);
});

test('cash purchase reduces cash and is an expense', () => {
  const { st, cash } = setup();
  add(st, { type: 'expense', date: '2026-01-03', amount: 350, ...{ categoryId: 'c_transport', subId: 'c_transport_1' }, source: A(cash), origin: 'Station A', destination: 'Station B' });
  const p = C.position(st, '2026-01-03');
  assert.equal(p.balances.account.get(cash), 200000 - 350);
  assert.equal(p.netWorth, 800000 - 350);
  const sp = C.spendingReport(st, D0, '2026-01-31');
  assert.equal(sp.spending, 350);
  assert.equal(sp.byCategory[0].name, 'Transport'); assert.equal(sp.byCategory[0].subs[0].name, 'Metro');
  assert.equal(st.entries[0].origin, 'Station A');
});

test('credit card: purchase is spending once; paying the bill is not spending again', () => {
  const { st, bank } = setup();
  const card = C.saveItem(st, 'debt', { lender: 'Card', type: 'credit_card', openingBalance: 0, openingDate: D0 }).item.id;
  add(st, { type: 'expense', date: '2026-01-04', amount: 12000, ...food, source: { kind: 'debt', id: card } });
  let p = C.position(st, '2026-01-04');
  assert.equal(p.balances.debt.get(card), 12000, 'debt up');
  assert.equal(p.cash, 1000000, 'cash untouched');
  assert.equal(p.netWorth, 800000 - 12000);
  add(st, { type: 'repayment', date: '2026-01-20', principal: 12000, interest: 0, fee: 0, debtId: card, accountId: bank });
  p = C.position(st, '2026-01-20');
  assert.equal(p.balances.debt.get(card), 0); assert.equal(p.cash, 1000000 - 12000);
  assert.equal(p.netWorth, 800000 - 12000, 'paying the bill does not change net worth');
  const sp = C.spendingReport(st, D0, '2026-01-31');
  assert.equal(sp.spending, 12000, 'counted once'); assert.equal(sp.onCredit, 12000); assert.equal(sp.paidFromAccounts, 0);
  const cm = C.cashMovement(st, '2026-01-02', '2026-01-31');
  assert.equal(cm.out.purchases, 0); assert.equal(cm.out.debtPrincipal, 12000); assert.equal(cm.onCreditNotCash, 12000); assert.equal(cm.reconciles, true);
});

test('interest and fees are expenses; principal is not', () => {
  const { st, bank, debt } = setup();
  add(st, { type: 'repayment', date: '2026-01-10', principal: 10000, interest: 1500, fee: 250, debtId: debt, accountId: bank });
  const sp = C.spendingReport(st, D0, '2026-01-31');
  assert.equal(sp.spending, 1750); assert.equal(sp.interestFees, 1750);
  assert.equal(C.position(st, '2026-01-10').balances.debt.get(debt), 190000);
  assert.equal(C.position(st, '2026-01-10').cash, 1000000 - 11750);
});

test('lending and being repaid are not expense or income; receivables are separate from cash', () => {
  const { st, cash } = setup();
  const r = C.saveItem(st, 'receivable', { person: 'Sam', openingBalance: 0, openingDate: D0 }).item.id;
  add(st, { type: 'lend', date: '2026-01-06', amount: 50000, receivableId: r, accountId: cash });
  let p = C.position(st, '2026-01-06');
  assert.equal(p.cash, 950000); assert.equal(p.receivables, 50000); assert.equal(p.totalAssets, 1000000);
  add(st, { type: 'collect', date: '2026-01-09', amount: 20000, receivableId: r, accountId: cash });
  p = C.position(st, '2026-01-09');
  assert.equal(p.cash, 970000); assert.equal(p.receivables, 30000); assert.equal(p.netWorth, 800000);
  const sp = C.spendingReport(st, D0, '2026-01-31');
  assert.equal(sp.income, 0); assert.equal(sp.spending, 0);
});

test('asset valuations change net worth, not income; moving cash into an asset is not spending', () => {
  const { st, bank } = setup();
  const fund = C.saveItem(st, 'asset', { name: 'Fund', type: 'investment', openingValue: 500000, openingDate: D0 }).item.id;
  assert.equal(C.position(st, D0).totalAssets, 1500000);
  add(st, { type: 'transfer', date: '2026-01-10', amount: 100000, from: A(bank), to: { kind: 'asset', id: fund } });
  let p = C.position(st, '2026-01-10');
  assert.equal(p.totalAssets, 1500000, 'buying an investment keeps total assets the same');
  assert.equal(p.balances.asset.get(fund), 600000);
  assert.equal(C.addValuation(st, fund, '2026-01-20', 650000).ok, true);
  p = C.position(st, '2026-01-20');
  assert.equal(p.balances.asset.get(fund), 650000); assert.equal(p.netWorth, 1300000 + 50000);
  assert.equal(C.position(st, '2026-01-19').balances.asset.get(fund), 600000, 'history before the valuation is unchanged');
  const sp = C.spendingReport(st, D0, '2026-01-31');
  assert.equal(sp.income, 0); assert.equal(sp.spending, 0);
  const nw = C.netWorthChange(st, '2026-01-02', '2026-01-31');
  assert.equal(nw.revaluation, 50000); assert.equal(nw.change, 50000); assert.equal(nw.explained, true);
  assert.equal(C.addValuation(st, fund, '2025-12-01', 1).ok, false, 'no values before tracking began');
});

test('editing and deleting entries updates every balance and report', () => {
  const { st, bank, cash, debt } = setup();
  const e = add(st, { type: 'expense', date: '2026-01-05', amount: 5000, ...food, source: A(bank) });
  assert.equal(C.position(st, '2026-01-31').netWorth, 795000);
  // edit amount, payment source and category
  assert.equal(C.updateEntry(st, e.id, { ...e, amount: 7000, source: A(cash), categoryId: 'c_fun', subId: null }, '2026-12-31').ok, true);
  let p = C.position(st, '2026-01-31');
  assert.equal(p.balances.account.get(bank), 800000); assert.equal(p.balances.account.get(cash), 193000); assert.equal(p.netWorth, 793000);
  let sp = C.spendingReport(st, D0, '2026-01-31');
  assert.equal(sp.spending, 7000); assert.equal(sp.byCategory.length, 1); assert.equal(sp.byCategory[0].name, 'Entertainment');
  // change its type to a repayment
  assert.equal(C.updateEntry(st, e.id, { type: 'repayment', date: '2026-01-05', principal: 7000, interest: 0, fee: 0, debtId: debt, accountId: cash }, '2026-12-31').ok, true);
  p = C.position(st, '2026-01-31');
  assert.equal(p.balances.debt.get(debt), 193000); assert.equal(p.netWorth, 800000);
  assert.equal(C.spendingReport(st, D0, '2026-01-31').spending, 0);
  // move the date out of the reporting period
  C.updateEntry(st, e.id, { ...st.entries[0], date: '2026-02-03' }, '2026-12-31');
  assert.equal(C.position(st, '2026-01-31').balances.debt.get(debt), 200000);
  // delete
  assert.equal(C.deleteEntry(st, e.id), true);
  p = C.position(st, '2026-12-31');
  assert.equal(p.totalAssets, 1000000); assert.equal(p.totalLiabilities, 200000);
  sp = C.spendingReport(st, D0, '2026-12-31');
  assert.equal(sp.spending, 0); assert.equal(sp.entryCount, 0);
  // invalid edit is rejected and leaves the entry untouched
  const k = add(st, { type: 'income', date: '2026-01-07', amount: 100, categoryId: 'c_salary', accountId: bank });
  assert.equal(C.updateEntry(st, k.id, { ...k, amount: -5 }, '2026-12-31').ok, false);
  assert.equal(st.entries.find((x) => x.id === k.id).amount, 100);
});

test('deleting an account removes its entries so the other side stays consistent', () => {
  const { st, bank, cash } = setup();
  add(st, { type: 'transfer', date: '2026-01-15', amount: 50000, from: A(bank), to: A(cash) });
  assert.equal(C.deleteItem(st, 'account', cash), 1);
  const p = C.position(st, '2026-01-31');
  assert.equal(p.balances.account.get(bank), 800000); assert.equal(st.entries.length, 0);
  assert.deepEqual(C.validateState(st), []);
});

test('ratios: formulas, inputs, and "Not available" when inputs are missing', () => {
  const empty = C.newState({ trackingStart: D0 });
  let r = C.ratios(empty, D0);
  assert.equal(r.dta.value, null); assert.match(r.dta.reason, /Not available/);
  assert.equal(r.dti.value, null); assert.match(r.dti.reason, /gross monthly income/);
  const { st, debt } = setup();
  r = C.ratios(st, D0);
  assert.equal(r.dti.value, null);
  st.settings.grossMonthlyIncome = 0;
  assert.equal(C.ratios(st, D0).dti.value, null, 'zero denominator');
  st.settings.grossMonthlyIncome = 400000;
  r = C.ratios(st, D0);
  assert.equal(r.dti.value, 7.5); // 300 / 4000
  assert.deepEqual(r.dti.inputs.map((i) => i[1]), [30000, 400000]);
  C.saveItem(st, 'debt', { lender: 'Friend', type: 'family_friend', openingBalance: 5000, openingDate: D0 });
  assert.equal(C.ratios(st, D0).dti.notes.length, 1, 'flags debts with no monthly payment');
  // a fully repaid debt no longer counts toward required payments
  const bank = st.accounts[0].id;
  add(st, { type: 'repayment', date: '2026-01-02', principal: 200000, interest: 0, fee: 0, debtId: debt, accountId: bank });
  assert.equal(C.ratios(st, '2026-01-02').dti.value, 0);
  assert.equal(C.ratioPct(1, 3), 33.3); assert.equal(C.ratioPct(2, 3), 66.7); assert.equal(C.ratioPct(1, 0), null);
});

test('money parsing and formatting never use fractions of a minor unit', () => {
  assert.equal(C.parseMoney('0.1').value + C.parseMoney('0.2').value, 30);
  assert.equal(C.parseMoney('1,234.56').value, 123456);
  assert.equal(C.parseMoney('12,5').value, 1250);
  assert.equal(C.parseMoney('1,000').value, 100000);
  assert.equal(C.parseMoney('19.99').value, 1999);
  assert.equal(C.parseMoney('4.35').value, 435);   // 4.35*100 is 434.99999999999994 in floating point
  assert.equal(C.parseMoney('1.005').ok, false);
  assert.equal(C.parseMoney('abc').ok, false);
  assert.equal(C.parseMoney('').ok, false);
  assert.equal(C.parseMoney('1500', 0).value, 1500);
  assert.equal(C.parseMoney('1.5', 0).ok, false);
  assert.equal(C.parseMoney('1.234', 3).value, 1234);
  assert.equal(C.formatMoney(123456, 2), '1,234.56');
  assert.equal(C.formatMoney(-5, 2), '−0.05');
  assert.equal(C.formatMoney(1500, 0), '1,500');
  assert.equal(C.moneyToDecimal(-123456, 2), '-1234.56');
  // 10,000 additions of 0.10 are exactly 1,000.00
  let t = 0; for (let i = 0; i < 10000; i += 1) t += C.parseMoney('0.10').value;
  assert.equal(t, 100000);
});

test('validation rejects bad input with a clear message', () => {
  const { st, bank } = setup();
  const v = (e) => C.validateEntry(st, e, '2026-06-01').errors;
  assert.ok(v({ type: 'expense', date: '2026-01-05', amount: 0, ...food, source: A(bank) }).amount);
  assert.ok(v({ type: 'expense', date: '2026-01-05', amount: 10.5, ...food, source: A(bank) }).amount, 'fractions of a cent are refused');
  assert.ok(v({ type: 'expense', date: '2026-13-05', amount: 10, ...food, source: A(bank) }).date);
  assert.ok(v({ type: 'expense', date: '2026-07-01', amount: 10, ...food, source: A(bank) }).date, 'future date');
  assert.ok(v({ type: 'expense', date: '2025-12-31', amount: 10, ...food, source: A(bank) }).date, 'before tracking began');
  assert.ok(v({ type: 'expense', date: '2026-01-05', amount: 10, categoryId: 'c_salary', source: A(bank) }).categoryId);
  assert.ok(v({ type: 'expense', date: '2026-01-05', amount: 10, ...food, source: A('nope') }).source);
  assert.ok(v({ type: 'repayment', date: '2026-01-05', principal: 0, interest: 0, fee: 0, debtId: st.debts[0].id, accountId: bank }).principal);
  const w = C.validateEntry(st, { type: 'repayment', date: '2026-01-05', principal: 999999, interest: 0, fee: 0, debtId: st.debts[0].id, accountId: bank }, '2026-06-01');
  assert.equal(w.warnings.length, 1, 'overpaying warns');
  assert.equal(C.addEntry(st, { type: 'expense', date: 'x', amount: 1 }, '2026-06-01').ok, false);
  assert.equal(st.entries.length, 0);
});

test('double-counting guard and existing-debt versus new borrowing', () => {
  const { st, bank } = setup();
  const r = C.saveItem(st, 'asset', { name: 'bank', type: 'other', openingValue: 800000, openingDate: D0 });
  assert.equal(r.warnings.length, 1, 'warns when an asset has the same name as an account');
  // existing debt entered at setup: no cash arrives
  C.saveItem(st, 'debt', { lender: 'Old loan', type: 'personal_loan', openingBalance: 100000, openingDate: D0 });
  assert.equal(C.position(st, D0).cash, 1000000);
  // new borrowing today: opening 0 plus a borrow entry
  const fresh = C.saveItem(st, 'debt', { lender: 'New loan', type: 'personal_loan', openingBalance: 0, openingDate: '2026-01-08' }).item.id;
  add(st, { type: 'borrow', date: '2026-01-08', amount: 100000, debtId: fresh, accountId: bank });
  assert.equal(C.position(st, '2026-01-08').cash, 1100000);
  const dr = C.debtReport(st, '2026-01-02', '2026-01-31');
  assert.equal(dr.borrowed, 100000);
});

test('overdrawn accounts count as liabilities, not negative assets', () => {
  const { st, cash } = setup();
  add(st, { type: 'expense', date: '2026-01-05', amount: 250000, ...food, source: A(cash) });
  const p = C.position(st, '2026-01-05');
  assert.equal(p.totalAssets, 800000); assert.equal(p.totalLiabilities, 250000); assert.equal(p.netWorth, 550000);
});

test('reports: categories, largest expenses, monthly totals, debt progress, identities', () => {
  const { st, bank, cash, debt } = setup();
  add(st, { type: 'income', date: '2026-01-25', amount: 300000, categoryId: 'c_salary', accountId: bank });
  add(st, { type: 'expense', date: '2026-01-05', amount: 9000, ...food, source: A(bank), merchant: 'Market' });
  add(st, { type: 'expense', date: '2026-01-06', amount: 2000, categoryId: 'c_food', subId: 'c_food_2', source: A(cash) });
  add(st, { type: 'expense', date: '2026-01-07', amount: 120000, categoryId: 'c_housing', subId: 'c_housing_1', source: A(bank) });
  add(st, { type: 'expense', date: '2026-02-07', amount: 150000, categoryId: 'c_housing', subId: 'c_housing_1', source: A(bank) });
  add(st, { type: 'repayment', date: '2026-02-10', principal: 30000, interest: 1000, fee: 0, debtId: debt, accountId: bank });
  const jan = C.spendingReport(st, '2026-01-01', '2026-01-31');
  assert.equal(jan.spending, 131000); assert.equal(jan.income, 300000);
  assert.deepEqual(jan.byCategory.map((c) => [c.name, c.total]), [['Housing', 120000], ['Food', 11000]]);
  assert.deepEqual(jan.byCategory[1].subs.map((s) => s.total), [9000, 2000]);
  assert.deepEqual(jan.largest.map((r) => r.amount), [120000, 9000, 2000]);
  assert.equal(jan.byCategory.reduce((a, c) => a + c.total, 0), jan.spending);
  const months = C.monthlyIncomeSpending(st, '2026-01-01', '2026-02-28');
  assert.deepEqual(months.map((m) => [m.month, m.income, m.spending]), [['2026-01', 300000, 131000], ['2026-02', 0, 151000]]);
  const dr = C.debtReport(st, '2026-02-01', '2026-02-28');
  assert.equal(dr.start, 200000); assert.equal(dr.end, 170000); assert.equal(dr.rows[0].progressPct, 15);
  for (const [f, t] of [['2026-01-01', '2026-01-31'], ['2026-02-01', '2026-02-28'], ['2026-01-15', '2026-02-09'], ['2025-06-01', '2026-03-01']]) {
    assert.equal(C.cashMovement(st, f, t).reconciles, true, `cash reconciles ${f}..${t}`);
    assert.equal(C.netWorthChange(st, f, t).explained, true, `net worth explained ${f}..${t}`);
  }
  const obs = C.observations(st, '2026-02-01', '2026-02-28', '2026-03-05');
  const by = Object.fromEntries(obs.map((o) => [o.id, o]));
  assert.match(by.spend.title, /200\.00 higher/);
  assert.match(by.debt.title, /went down by 300\.00/);
  assert.match(by.networth.title, /fell by 1,510\.00/);
  assert.match(by.balance.title, /exceeded recorded income by 1,510\.00/);
  assert.match(by.q_gap.title, /Nothing is recorded after 2026-02-10/);
});

test('no history is invented before tracking began; stale valuations are flagged', () => {
  const { st } = setup();
  C.saveItem(st, 'asset', { name: 'Car', type: 'vehicle', openingValue: 900000, openingDate: D0 });
  assert.equal(C.position(st, '2025-12-31').netWorth, 0);
  const series = C.netWorthSeries(st, '2025-01-01', '2026-01-10');
  assert.equal(series[0].date, D0); assert.equal(series.length, 10);
  assert.equal(C.netWorthSeries(st, '2025-01-01', '2028-01-01').length <= 62, true);
  const obs = C.observations(st, '2026-01-01', '2026-01-31', '2026-02-05');
  assert.match(obs.find((o) => o.id === 'spend').detail, /no earlier period/);
  const later = C.observations(st, '2026-05-01', '2026-05-31', '2026-06-05');
  assert.match(later.find((o) => o.id === 'q_stale').title, /more than 90 days old/);
  assert.ok(C.observations(st, '2025-12-01', '2026-01-31', '2026-02-05').find((o) => o.id === 'q_start'));
});

test('upcoming debt payments', () => {
  const { st, debt } = setup();
  Object.assign(C.getDebt(st, debt), { dueDay: 31 });
  let up = C.upcomingPayments(st, '2026-02-10');
  assert.equal(up[0].due, '2026-02-28', 'day 31 falls back to month end'); assert.equal(up[0].amount, 30000);
  Object.assign(C.getDebt(st, debt), { dueDay: 5 });
  up = C.upcomingPayments(st, '2026-12-10');
  assert.equal(up[0].due, '2027-01-05');
});

test('persistence: data survives closing and reopening; demo data never mixes with real data', () => {
  const storage = C.memoryStorage();
  const { st, bank } = setup();
  add(st, { type: 'expense', date: '2026-01-05', amount: 4200, ...food, source: A(bank) });
  assert.equal(C.createStore(storage).save('real', st).ok, true);
  const reopened = C.createStore(storage).load('real'); // a fresh store, as after closing the app
  assert.equal(reopened.error, null);
  assert.deepEqual(reopened.state, JSON.parse(JSON.stringify(st)));
  assert.equal(C.position(reopened.state, '2026-01-31').netWorth, 795800);

  const store = C.createStore(storage);
  const demo = C.demoState('2026-06-15');
  assert.deepEqual(C.validateState(demo), []);
  assert.equal(demo.settings.demo, true);
  store.save('demo', demo); store.setMode('demo');
  assert.equal(C.createStore(storage).getMode(), 'demo');
  assert.deepEqual(store.load('real').state, JSON.parse(JSON.stringify(st)), 'real data untouched by demo');
  store.remove('demo');
  assert.equal(store.load('demo').state, null); assert.notEqual(store.load('real').state, null);

  // failures are reported, not hidden
  const broken = { getItem() { return null; }, setItem() { throw new Error('QuotaExceededError'); }, removeItem() {} };
  assert.equal(C.createStore(broken).save('real', st).ok, false);
  storage.setItem(store.key('real'), '{not json');
  const bad = store.load('real');
  assert.equal(bad.state, null); assert.ok(bad.error); assert.equal(bad.raw, '{not json', 'unreadable data is kept for recovery, not wiped');
});

test('backup and restore: round trip is exact; invalid files are refused', () => {
  const demo = C.demoState('2026-06-15');
  const before = C.position(demo, '2026-06-15');
  const text = C.exportBackup(demo, '2026-06-15T10:00:00.000Z');
  const r = C.parseBackup(text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.state, JSON.parse(JSON.stringify(demo)));
  assert.equal(r.summary.entries, demo.entries.length);
  const after = C.position(r.state, '2026-06-15');
  assert.equal(after.netWorth, before.netWorth); assert.equal(after.totalAssets, before.totalAssets); assert.equal(after.totalLiabilities, before.totalLiabilities);
  assert.equal(C.exportBackup(r.state, '2026-06-15T10:00:00.000Z'), text, 'restore then export gives the same file');

  assert.equal(C.parseBackup('hello').ok, false);
  assert.equal(C.parseBackup('{"app":"other"}').ok, false);
  const tamper = (fn) => { const o = JSON.parse(text); fn(o.data); return C.parseBackup(JSON.stringify(o)); };
  assert.equal(tamper((d) => { d.entries[0].amount = 12.5; }).ok, false, 'fractional minor units');
  assert.equal(tamper((d) => { d.entries[0].date = '2026-02-31'; }).ok, false, 'impossible date');
  assert.equal(tamper((d) => { d.accounts.pop(); }).ok, false, 'dangling account reference');
  assert.equal(tamper((d) => { d.entries.push({ ...d.entries[0] }); }).ok, false, 'duplicate id');
  assert.equal(tamper((d) => { delete d.debts; }).ok, false, 'missing list');
  assert.equal(tamper((d) => { d.schema = 99; }).ok, false, 'unknown version');
  assert.equal(tamper((d) => { d.settings.currency = 'dollars'; }).ok, false);
});

test('CSV export', () => {
  const { st, bank } = setup();
  add(st, { type: 'expense', date: '2026-01-05', amount: 123456, ...food, source: A(bank), merchant: 'Shop, "Best"', notes: '=SUM(A1)' });
  add(st, { type: 'repayment', date: '2026-01-06', principal: 50000, interest: 2000, fee: 0, debtId: st.debts[0].id, accountId: bank });
  const lines = C.toCSV(st).trim().split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[1], `2026-01-05,Expense,1234.56,USD,Food,Groceries,Bank,,"Shop, ""Best""",,,1234.56,0.00,,,,'=SUM(A1)`);
  assert.equal(lines[2], '2026-01-06,Debt repayment,520.00,USD,Interest & fees,,Bank,Loan Co,,,,20.00,0.00,500.00,20.00,0.00,');
});

test('categories: editable, but never deleted out from under transactions', () => {
  const { st, bank } = setup();
  assert.equal(C.saveCategory(st, { name: 'Pets', kind: 'expense' }).ok, true);
  assert.equal(C.saveCategory(st, { name: 'pets', kind: 'expense' }).ok, false);
  add(st, { type: 'expense', date: '2026-01-05', amount: 100, ...food, source: A(bank) });
  assert.equal(C.deleteCategory(st, 'c_food').ok, false);
  assert.equal(C.deleteSubcategory(st, 'c_food', 'c_food_1').ok, false);
  assert.equal(C.deleteSubcategory(st, 'c_food', 'c_food_2').ok, true);
  assert.equal(C.deleteCategory(st, C.INTEREST_CAT).ok, false);
  assert.equal(C.saveCategory(st, { id: 'c_food', name: 'Food & drink' }).ok, true);
  assert.equal(C.spendingReport(st, D0, '2026-01-31').byCategory[0].name, 'Food & drink');
});

test('an unfinished month is compared with the same days of the month before', () => {
  const { st, bank } = setup();
  add(st, { type: 'expense', date: '2026-01-05', amount: 1000, ...food, source: A(bank) });
  add(st, { type: 'expense', date: '2026-01-25', amount: 9000, ...food, source: A(bank) });
  add(st, { type: 'expense', date: '2026-02-03', amount: 1500, ...food, source: A(bank) });
  const o = C.observations(st, '2026-02-01', '2026-02-28', '2026-02-10').find((x) => x.id === 'spend');
  assert.match(o.title, /5\.00 higher than the same days of the previous period/);
  assert.match(o.detail, /10\.00 from 2026-01-01 to 2026-01-10/);
});
