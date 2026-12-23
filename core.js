// Plain Money — accounting core.
// Pure functions, no DOM. Every balance is derived from opening balances plus
// ledger entries, so editing or deleting an entry can never leave a stale total.
// All money is an integer count of minor units (cents). No floats touch money.

export const SCHEMA = 1;
export const APP_ID = 'plain-money';
export const INTEREST_CAT = 'sys_interest';

export const CURRENCIES = [
  ['HKD', 2, 'Hong Kong dollar'], ['USD', 2, 'US dollar'], ['EUR', 2, 'Euro'], ['GBP', 2, 'British pound'],
  ['CNY', 2, 'Chinese yuan'], ['JPY', 0, 'Japanese yen'], ['KRW', 0, 'South Korean won'], ['TWD', 2, 'New Taiwan dollar'],
  ['SGD', 2, 'Singapore dollar'], ['AUD', 2, 'Australian dollar'], ['NZD', 2, 'New Zealand dollar'], ['CAD', 2, 'Canadian dollar'],
  ['CHF', 2, 'Swiss franc'], ['SEK', 2, 'Swedish krona'], ['NOK', 2, 'Norwegian krone'], ['DKK', 2, 'Danish krone'],
  ['PLN', 2, 'Polish zloty'], ['CZK', 2, 'Czech koruna'], ['INR', 2, 'Indian rupee'], ['IDR', 2, 'Indonesian rupiah'],
  ['MYR', 2, 'Malaysian ringgit'], ['THB', 2, 'Thai baht'], ['PHP', 2, 'Philippine peso'], ['VND', 0, 'Vietnamese dong'],
  ['AED', 2, 'UAE dirham'], ['SAR', 2, 'Saudi riyal'], ['KWD', 3, 'Kuwaiti dinar'], ['TRY', 2, 'Turkish lira'],
  ['ZAR', 2, 'South African rand'], ['BRL', 2, 'Brazilian real'], ['MXN', 2, 'Mexican peso'],
];

export const ACCOUNT_TYPES = { cash: 'Cash', bank: 'Bank account', savings: 'Savings' };
export const ASSET_TYPES = { investment: 'Investment', property: 'Property', vehicle: 'Vehicle', other: 'Other asset' };
export const DEBT_TYPES = { credit_card: 'Credit card', personal_loan: 'Personal loan', family_friend: 'Family or friend loan', mortgage: 'Mortgage', student_loan: 'Student loan', other: 'Other debt' };
export const ENTRY_TYPES = { expense: 'Expense', income: 'Income', transfer: 'Transfer', repayment: 'Debt repayment', borrow: 'Borrowed money', lend: 'Lent money', collect: 'Got paid back' };

// ---------- ids, dates ----------
let idCounter = 0;
export function newId(prefix = 'x') {
  idCounter += 1;
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${rnd}`;
}

export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
const toUTC = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromUTC = (dt) => dt.toISOString().slice(0, 10);
export function addDays(s, n) { const d = toUTC(s); d.setUTCDate(d.getUTCDate() + n); return fromUTC(d); }
export function daysBetween(a, b) { return Math.round((toUTC(b) - toUTC(a)) / 86400000); }
export function monthStart(s) { return s.slice(0, 8) + '01'; }
export function monthEnd(s) { const [y, m] = s.split('-').map(Number); return fromUTC(new Date(Date.UTC(y, m, 0))); }
export function addMonths(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return fromUTC(first);
}
export function localToday(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// ---------- money ----------
const isMoney = (n) => Number.isSafeInteger(n);

/** Parse user text into integer minor units using string arithmetic only. */
export function parseMoney(text, digits = 2) {
  let s = String(text ?? '').trim().replace(/[\s ']/g, '');
  if (s === '') return { ok: false, error: 'Enter an amount.' };
  let neg = false;
  if (s[0] === '-') { neg = true; s = s.slice(1); } else if (s[0] === '+') s = s.slice(1);
  if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '');
  else if (s.includes(',')) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return { ok: false, error: 'Use digits only, for example 12.50.' };
  const [whole, frac = ''] = s.split('.');
  if (frac.length > digits) {
    return { ok: false, error: digits === 0 ? 'This currency has no decimal places.' : `Use at most ${digits} decimal places.` };
  }
  const str = (whole || '0') + frac.padEnd(digits, '0');
  if (str.replace(/^0+/, '').length > 15) return { ok: false, error: 'That amount is too large.' };
  const value = Number(str) * (neg ? -1 : 1);
  return { ok: true, value: value === 0 ? 0 : value };
}

/** Format integer minor units as a plain decimal string, e.g. 123456 -> "1,234.56". */
export function formatMoney(minor, digits = 2, { group = true } = {}) {
  if (!isMoney(minor)) return '—';
  const neg = minor < 0;
  const s = String(Math.abs(minor)).padStart(digits + 1, '0');
  let whole = digits ? s.slice(0, -digits) : s;
  const frac = digits ? s.slice(-digits) : '';
  if (group) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '−' : '') + whole + (digits ? '.' + frac : '');
}
/** Machine-readable decimal string for CSV: "-1234.56". */
export function moneyToDecimal(minor, digits = 2) {
  return formatMoney(minor, digits, { group: false }).replace('−', '-');
}

/** num / den as a percentage rounded to one decimal, using integer arithmetic. */
export function ratioPct(num, den) {
  if (!isMoney(num) || !isMoney(den) || den <= 0) return null;
  const n = BigInt(num) * 2000n, d = BigInt(den);
  const tenths = (n + d) / (2n * d); // round half up of num*1000/den
  return Number(tenths) / 10;
}

// ---------- state ----------
export function defaultCategories() {
  const mk = (id, name, kind, subs = [], extra = {}) => ({ id, name, kind, archived: false, subs: subs.map((n, i) => ({ id: `${id}_${i + 1}`, name: n, archived: false })), ...extra });
  return [
    mk('c_food', 'Food', 'expense', ['Groceries', 'Eating out', 'Coffee & snacks']),
    mk('c_transport', 'Transport', 'expense', ['Metro', 'Bus', 'Taxi', 'Fuel', 'Train', 'Flights'], { transport: true }),
    mk('c_housing', 'Housing', 'expense', ['Rent', 'Utilities', 'Internet & phone', 'Repairs']),
    mk('c_shopping', 'Shopping', 'expense', ['Clothing', 'Electronics', 'Household']),
    mk('c_fun', 'Entertainment', 'expense', ['Subscriptions', 'Going out', 'Hobbies']),
    mk('c_health', 'Health', 'expense', ['Doctor', 'Pharmacy', 'Fitness']),
    mk('c_education', 'Education', 'expense', ['Tuition', 'Books & supplies']),
    mk('c_other_exp', 'Other expenses', 'expense', []),
    mk(INTEREST_CAT, 'Interest & fees', 'expense', [], { system: true }),
    mk('c_salary', 'Salary', 'income', []),
    mk('c_other_inc', 'Other income', 'income', ['Gifts', 'Interest earned', 'Refunds', 'Side work']),
  ];
}

export function newState({ currency = 'USD', digits = 2, trackingStart, grossMonthlyIncome = null } = {}) {
  return {
    schema: SCHEMA,
    settings: {
      currency, digits, trackingStart, grossMonthlyIncome,
      staleDays: 90, warnDebtToAssets: null, warnDebtToIncome: null,
      lastBackupAt: null, demo: false,
    },
    categories: defaultCategories(),
    accounts: [],     // {id,name,type,openingBalance,openingDate,archived,notes}
    assets: [],       // {id,name,type,openingValue,openingDate,valuations:[{id,date,value}],archived,notes}
    receivables: [],  // money other people owe me {id,person,openingBalance,openingDate,dueDate,notes,archived}
    debts: [],        // money I owe {id,lender,type,openingBalance,openingDate,interestRate,monthlyPayment,dueDay,dueDate,notes,archived}
    entries: [],      // the ledger
  };
}

const byId = (list, id) => list.find((x) => x.id === id);
export const getAccount = (st, id) => byId(st.accounts, id);
export const getAsset = (st, id) => byId(st.assets, id);
export const getDebt = (st, id) => byId(st.debts, id);
export const getReceivable = (st, id) => byId(st.receivables, id);
export const getCategory = (st, id) => byId(st.categories, id);
export function categoryLabel(st, catId, subId) {
  const c = getCategory(st, catId);
  if (!c) return 'Uncategorised';
  const s = subId && c.subs.find((x) => x.id === subId);
  return s ? `${c.name} → ${s.name}` : c.name;
}

// ---------- the one place that says what each entry does ----------
/**
 * Balance effects of an entry: [{kind:'account'|'asset'|'debt'|'receivable', id, delta}].
 * For debts a positive delta means "I owe more".
 */
export function effects(e) {
  switch (e.type) {
    case 'expense':
      return e.source.kind === 'debt'
        ? [{ kind: 'debt', id: e.source.id, delta: e.amount }]          // bought on credit: debt up
        : [{ kind: 'account', id: e.source.id, delta: -e.amount }];     // paid from an account: cash down
    case 'income':
      return [{ kind: 'account', id: e.accountId, delta: e.amount }];
    case 'transfer':
      return [{ kind: e.from.kind, id: e.from.id, delta: -e.amount }, { kind: e.to.kind, id: e.to.id, delta: e.amount }];
    case 'borrow':
      return [{ kind: 'account', id: e.accountId, delta: e.amount }, { kind: 'debt', id: e.debtId, delta: e.amount }];
    case 'repayment':
      return [{ kind: 'account', id: e.accountId, delta: -(e.principal + e.interest + e.fee) }, { kind: 'debt', id: e.debtId, delta: -e.principal }];
    case 'lend':
      return [{ kind: 'account', id: e.accountId, delta: -e.amount }, { kind: 'receivable', id: e.receivableId, delta: e.amount }];
    case 'collect':
      return [{ kind: 'account', id: e.accountId, delta: e.amount }, { kind: 'receivable', id: e.receivableId, delta: -e.amount }];
    default:
      return [];
  }
}
/** How much of this entry is spending. Only purchases, interest and fees. */
export function expenseAmount(e) {
  if (e.type === 'expense') return e.amount;
  if (e.type === 'repayment') return e.interest + e.fee;
  return 0;
}
/** How much of this entry is income. Borrowing, transfers and being repaid are not. */
export function incomeAmount(e) { return e.type === 'income' ? e.amount : 0; }
/** Total money the entry moves (for lists). */
export function entryTotal(e) { return e.type === 'repayment' ? e.principal + e.interest + e.fee : e.amount; }

export function entryRefs(e) {
  const refs = effects(e).map(({ kind, id }) => ({ kind, id }));
  return refs;
}
export function entriesFor(st, kind, id) {
  return st.entries.filter((e) => entryRefs(e).some((r) => r.kind === kind && r.id === id));
}

// ---------- balances ----------
function assetBase(asset, asOf) {
  // Latest known value on or before asOf. An opening value is a start-of-day figure;
  // a later valuation is an end-of-day figure that already includes that day's movements.
  if (asset.openingDate > asOf) return null;
  let base = { date: asset.openingDate, value: asset.openingValue, opening: true };
  for (const v of asset.valuations) {
    if (v.date <= asOf && v.date >= base.date) base = { date: v.date, value: v.value, opening: false };
  }
  return base;
}
export function assetValuationDate(asset, asOf = '9999-12-31') {
  const b = assetBase(asset, asOf);
  return b ? b.date : null;
}

/** Balances of every item at the end of day `asOf`. */
export function balances(st, asOf) {
  const out = { account: new Map(), asset: new Map(), debt: new Map(), receivable: new Map() };
  for (const a of st.accounts) if (a.openingDate <= asOf) out.account.set(a.id, a.openingBalance);
  for (const d of st.debts) if (d.openingDate <= asOf) out.debt.set(d.id, d.openingBalance);
  for (const r of st.receivables) if (r.openingDate <= asOf) out.receivable.set(r.id, r.openingBalance);
  const bases = new Map();
  for (const a of st.assets) {
    const b = assetBase(a, asOf);
    if (b) { bases.set(a.id, b); out.asset.set(a.id, b.value); }
  }
  for (const e of st.entries) {
    if (e.date > asOf) continue;
    for (const fx of effects(e)) {
      const m = out[fx.kind];
      if (!m.has(fx.id)) continue;
      if (fx.kind === 'asset') {
        const b = bases.get(fx.id);
        const counts = b.opening ? e.date >= b.date : e.date > b.date;
        if (!counts) continue;
      }
      m.set(fx.id, m.get(fx.id) + fx.delta);
    }
  }
  return out;
}

/** Assets, liabilities and net worth at the end of day `asOf`. */
export function position(st, asOf) {
  const b = balances(st, asOf);
  const sum = (m) => [...m.values()].reduce((a, v) => a + v, 0);
  const pos = (m) => [...m.values()].reduce((a, v) => a + (v > 0 ? v : 0), 0);
  const neg = (m) => [...m.values()].reduce((a, v) => a + (v < 0 ? -v : 0), 0);
  const p = {
    asOf, balances: b,
    cash: sum(b.account),                 // available cash and bank (net of any overdraft)
    accountsPositive: pos(b.account),
    manualAssets: pos(b.asset),
    receivables: pos(b.receivable),
    debts: pos(b.debt),
    overdrafts: neg(b.account),           // an overdrawn account is money owed
    overpaidDebts: neg(b.debt),           // an overpaid debt is money owed back to me
    otherNegative: neg(b.asset) + neg(b.receivable),
  };
  p.totalAssets = p.accountsPositive + p.manualAssets + p.receivables + p.overpaidDebts;
  p.totalLiabilities = p.debts + p.overdrafts + p.otherNegative;
  p.netWorth = p.totalAssets - p.totalLiabilities;
  return p;
}

/** First date for which the app holds any record. Nothing is reported before it. */
export function trackingStart(st) {
  const dates = [
    ...st.accounts.map((a) => a.openingDate), ...st.assets.map((a) => a.openingDate),
    ...st.debts.map((d) => d.openingDate), ...st.receivables.map((r) => r.openingDate),
  ];
  if (!dates.length) return st.settings.trackingStart;
  return dates.reduce((a, b) => (a < b ? a : b));
}

// ---------- ratios ----------
export function ratios(st, asOf) {
  const p = position(st, asOf);
  const dta = {
    key: 'dta', name: 'Debt-to-assets ratio',
    formula: 'Total liabilities ÷ total assets × 100',
    inputs: [['Total liabilities', p.totalLiabilities], ['Total assets', p.totalAssets]],
    meaning: 'The share of what you own that is matched by what you owe. 20% means that for every 100 of assets you owe 20. Lower means more of your assets are truly yours.',
    value: null, reason: null,
  };
  if (p.totalAssets <= 0) dta.reason = 'Not available. Total assets are zero, so there is nothing to divide by. Add your accounts and assets first.';
  else dta.value = ratioPct(p.totalLiabilities, p.totalAssets);

  const owing = st.debts.filter((d) => (p.balances.debt.get(d.id) ?? 0) > 0);
  const withPay = owing.filter((d) => isMoney(d.monthlyPayment) && d.monthlyPayment > 0);
  const monthly = withPay.reduce((a, d) => a + d.monthlyPayment, 0);
  const gross = st.settings.grossMonthlyIncome;
  const dti = {
    key: 'dti', name: 'Debt-to-income ratio',
    formula: 'Required monthly debt payments ÷ gross monthly income × 100',
    inputs: [['Required monthly debt payments', monthly], ['Gross monthly income (before tax)', isMoney(gross) ? gross : null]],
    meaning: 'The share of your before-tax monthly income that is already committed to required debt payments. Lower leaves more room for everything else.',
    value: null, reason: null, notes: [],
  };
  if (!isMoney(gross) || gross <= 0) dti.reason = 'Not available. Enter your gross monthly income (before tax and deductions) in Settings. It is asked for separately because the take-home pay you record in your accounts is a different number.';
  else dti.value = ratioPct(monthly, gross);
  const missing = owing.length - withPay.length;
  if (missing > 0) dti.notes.push(`${missing} debt${missing > 1 ? 's have' : ' has'} no required monthly payment entered, so ${missing > 1 ? 'they are' : 'it is'} counted as 0.`);
  return { dta, dti, position: p };
}

// ---------- period reports ----------
const inRange = (d, from, to) => d >= from && d <= to;

/** Spending report: purchases when they happened, however they were paid for. */
export function spendingReport(st, from, to) {
  let income = 0, spending = 0, paidFromAccounts = 0, onCredit = 0, interestFees = 0, count = 0;
  const cats = new Map(), incomeCats = new Map(), rows = [];
  const bump = (map, catId, subId, amt) => {
    if (!map.has(catId)) map.set(catId, { categoryId: catId, total: 0, subs: new Map() });
    const c = map.get(catId); c.total += amt;
    const k = subId || ''; c.subs.set(k, (c.subs.get(k) || 0) + amt);
  };
  for (const e of st.entries) {
    if (!inRange(e.date, from, to)) continue;
    count += 1;
    const inc = incomeAmount(e), exp = expenseAmount(e);
    if (inc) { income += inc; bump(incomeCats, e.categoryId, e.subId, inc); }
    if (!exp) continue;
    spending += exp;
    if (e.type === 'expense') {
      bump(cats, e.categoryId, e.subId, exp);
      if (e.source.kind === 'debt') onCredit += exp; else paidFromAccounts += exp;
      rows.push({ entry: e, amount: exp, label: e.merchant || categoryLabel(st, e.categoryId, e.subId), categoryId: e.categoryId });
    } else {
      bump(cats, INTEREST_CAT, null, exp); interestFees += exp; paidFromAccounts += exp;
      const d = getDebt(st, e.debtId);
      rows.push({ entry: e, amount: exp, label: `Interest & fees — ${d ? d.lender : 'debt'}`, categoryId: INTEREST_CAT });
    }
  }
  const finish = (map) => [...map.values()].map((c) => ({
    categoryId: c.categoryId, name: categoryLabel(st, c.categoryId), total: c.total,
    subs: [...c.subs.entries()].map(([subId, total]) => ({ subId: subId || null, name: subId ? categoryLabel(st, c.categoryId, subId).split(' → ')[1] : '(no subcategory)', total })).sort((a, b) => b.total - a.total),
  })).sort((a, b) => b.total - a.total);
  rows.sort((a, b) => b.amount - a.amount || (a.entry.date < b.entry.date ? 1 : -1));
  return { from, to, income, spending, net: income - spending, paidFromAccounts, onCredit, interestFees, byCategory: finish(cats), incomeByCategory: finish(incomeCats), largest: rows, entryCount: count };
}

/** Cash-movement report: money actually entering and leaving cash, bank and savings accounts. */
export function cashMovement(st, from, to) {
  const opening = position(st, addDays(from, -1)).cash;
  const closing = position(st, to).cash;
  const r = {
    from, to, opening, closing,
    newAccountBalances: st.accounts.filter((a) => inRange(a.openingDate, from, to)).reduce((s, a) => s + a.openingBalance, 0),
    in: { income: 0, borrowed: 0, collected: 0, fromAssets: 0 },
    out: { purchases: 0, debtPrincipal: 0, debtInterest: 0, debtFees: 0, lent: 0, toAssets: 0 },
    internalTransfers: 0, onCreditNotCash: 0,
  };
  for (const e of st.entries) {
    if (!inRange(e.date, from, to)) continue;
    switch (e.type) {
      case 'income': r.in.income += e.amount; break;
      case 'borrow': r.in.borrowed += e.amount; break;
      case 'collect': r.in.collected += e.amount; break;
      case 'lend': r.out.lent += e.amount; break;
      case 'expense': if (e.source.kind === 'account') r.out.purchases += e.amount; else r.onCreditNotCash += e.amount; break;
      case 'repayment': r.out.debtPrincipal += e.principal; r.out.debtInterest += e.interest; r.out.debtFees += e.fee; break;
      case 'transfer':
        if (e.from.kind === 'account' && e.to.kind === 'account') r.internalTransfers += e.amount;
        else if (e.from.kind === 'account') r.out.toAssets += e.amount;
        else if (e.to.kind === 'account') r.in.fromAssets += e.amount;
        break;
      default:
    }
  }
  r.totalIn = Object.values(r.in).reduce((a, b) => a + b, 0);
  r.totalOut = Object.values(r.out).reduce((a, b) => a + b, 0);
  r.reconciles = r.opening + r.newAccountBalances + r.totalIn - r.totalOut === r.closing;
  return r;
}

/** Why net worth changed: income − spending + valuation changes, plus opening balances first recorded. */
export function netWorthChange(st, from, to) {
  const startDay = addDays(from, -1);
  const start = position(st, startDay), end = position(st, to);
  const sp = spendingReport(st, from, to);
  let openingsAdded = 0, revaluation = 0;
  for (const a of st.accounts) if (inRange(a.openingDate, from, to)) openingsAdded += a.openingBalance;
  for (const r of st.receivables) if (inRange(r.openingDate, from, to)) openingsAdded += r.openingBalance;
  for (const d of st.debts) if (inRange(d.openingDate, from, to)) openingsAdded -= d.openingBalance;
  for (const a of st.assets) {
    const isNew = inRange(a.openingDate, from, to);
    if (isNew) openingsAdded += a.openingValue;
    if (a.openingDate > to) continue;
    let contrib = 0;
    for (const e of st.entries) {
      if (e.type !== 'transfer' || !inRange(e.date, from, to) || e.date < a.openingDate) continue;
      if (e.to.kind === 'asset' && e.to.id === a.id) contrib += e.amount;
      if (e.from.kind === 'asset' && e.from.id === a.id) contrib -= e.amount;
    }
    const v1 = end.balances.asset.get(a.id) ?? 0, v0 = start.balances.asset.get(a.id) ?? 0;
    revaluation += v1 - v0 - contrib - (isNew ? a.openingValue : 0);
  }
  const change = end.netWorth - start.netWorth;
  return {
    from, to, start, end, change, income: sp.income, spending: sp.spending, revaluation, openingsAdded,
    fromActivity: change - openingsAdded,
    explained: sp.income - sp.spending + revaluation + openingsAdded === change,
  };
}

export function debtReport(st, from, to) {
  const start = balances(st, addDays(from, -1)).debt, end = balances(st, to).debt;
  const rows = st.debts.filter((d) => d.openingDate <= to).map((d) => {
    const r = { debt: d, start: start.get(d.id) ?? 0, end: end.get(d.id) ?? 0, isNew: inRange(d.openingDate, from, to), borrowed: 0, charged: 0, principal: 0, interest: 0, fees: 0, everOwed: d.openingBalance, everRepaid: 0 };
    for (const e of st.entries) {
      if (e.date > to) continue;
      const mine = (e.type === 'borrow' || e.type === 'repayment') ? e.debtId === d.id : (e.type === 'expense' && e.source.kind === 'debt' && e.source.id === d.id);
      if (!mine) continue;
      const within = e.date >= from;
      if (e.type === 'borrow') { r.everOwed += e.amount; if (within) r.borrowed += e.amount; }
      if (e.type === 'expense') { r.everOwed += e.amount; if (within) r.charged += e.amount; }
      if (e.type === 'repayment') { r.everRepaid += e.principal; if (within) { r.principal += e.principal; r.interest += e.interest; r.fees += e.fee; } }
    }
    r.progressPct = r.everOwed > 0 ? ratioPct(Math.min(r.everRepaid, r.everOwed), r.everOwed) : null;
    return r;
  });
  const tot = (k) => rows.reduce((a, r) => a + r[k], 0);
  return { rows, start: tot('start'), end: tot('end'), borrowed: tot('borrowed'), charged: tot('charged'), principal: tot('principal'), interest: tot('interest'), fees: tot('fees'), newOpening: rows.filter((r) => r.isNew).reduce((a, r) => a + r.debt.openingBalance, 0) };
}

/** Month-by-month income and spending between two dates. */
export function monthlyIncomeSpending(st, from, to) {
  const out = [];
  let cur = monthStart(from);
  while (cur <= to && out.length < 240) {
    const a = cur < from ? from : cur, b = monthEnd(cur) > to ? to : monthEnd(cur);
    const r = spendingReport(st, a, b);
    out.push({ month: cur.slice(0, 7), from: a, to: b, income: r.income, spending: r.spending });
    cur = addMonths(cur, 1);
  }
  return out;
}

/** Net-worth history. Never starts before the first recorded date. */
export function netWorthSeries(st, from, to, maxPoints = 60) {
  const start = trackingStart(st);
  let a = from < start ? start : from;
  if (a > to) return [];
  const span = daysBetween(a, to);
  const dates = [];
  if (span <= maxPoints) { for (let i = 0; i <= span; i += 1) dates.push(addDays(a, i)); } else {
    const step = span <= maxPoints * 7 ? 7 : 0;
    if (step) { for (let d = to; d > a; d = addDays(d, -step)) dates.unshift(d); dates.unshift(a); } else {
      dates.push(a);
      for (let m = monthEnd(a); m < to; m = monthEnd(addDays(m, 1))) if (m > a) dates.push(m);
      dates.push(to);
    }
  }
  return dates.map((date) => { const p = position(st, date); return { date, assets: p.totalAssets, liabilities: p.totalLiabilities, netWorth: p.netWorth }; });
}

// ---------- debts: upcoming payments ----------
export function nextDueDate(debt, today) {
  if (debt.dueDay) {
    const [y, m] = today.split('-').map(Number);
    const clamp = (yy, mm) => { const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate(); return fromUTC(new Date(Date.UTC(yy, mm - 1, Math.min(debt.dueDay, last)))); };
    const thisMonth = clamp(y, m);
    return thisMonth >= today ? thisMonth : clamp(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1);
  }
  return debt.dueDate || null;
}
export function upcomingPayments(st, today) {
  const bal = balances(st, today).debt;
  const mFrom = monthStart(today), mTo = monthEnd(today);
  return st.debts.filter((d) => (bal.get(d.id) ?? 0) > 0 && (d.monthlyPayment || d.dueDay || d.dueDate)).map((d) => {
    const due = nextDueDate(d, today);
    const paidThisMonth = st.entries.filter((e) => e.type === 'repayment' && e.debtId === d.id && inRange(e.date, mFrom, mTo)).reduce((a, e) => a + entryTotal(e), 0);
    return { debt: d, balance: bal.get(d.id), due, daysAway: due ? daysBetween(today, due) : null, amount: d.monthlyPayment || null, paidThisMonth, overdue: !!due && due < today };
  }).sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : 1);
}

// ---------- observations: plain rules, every number traceable ----------
export function staleAssets(st, asOf) {
  const bal = balances(st, asOf).asset;
  return st.assets.filter((a) => !a.archived && bal.has(a.id)).map((a) => ({ asset: a, date: assetValuationDate(a, asOf), days: daysBetween(assetValuationDate(a, asOf), asOf) })).filter((x) => x.days > st.settings.staleDays);
}

export function observations(st, from, to, today, fmt = (n) => formatMoney(n, st.settings.digits), fd = (d) => d) {
  const out = [];
  const add = (id, tone, title, detail) => out.push({ id, tone, title, detail });
  const start = trackingStart(st);
  const sp = spendingReport(st, from, to);
  // An unfinished period is compared with the same number of days of the one before, not the whole of it.
  const unfinished = to > today && from <= today;
  const effTo = unfinished ? today : to;
  const len = daysBetween(from, effTo) + 1;
  const wholeMonth = from === monthStart(from) && to === monthEnd(from);
  const prevFrom = wholeMonth ? addMonths(from, -1) : addDays(from, -len);
  let prevTo = wholeMonth ? monthEnd(prevFrom) : addDays(from, -1);
  if (wholeMonth && unfinished) { const same = addDays(prevFrom, len - 1); if (same < prevTo) prevTo = same; }
  const pct = (a, b) => (b > 0 ? ` (${ratioPct(Math.abs(a - b), b)}%)` : '');
  const versus = unfinished ? 'the same days of the previous period' : 'the previous period';

  // 1. spending vs previous period
  if (prevTo < start) {
    add('spend', 'info', `You spent ${fmt(sp.spending)} in this period.`, `There is no earlier period to compare with: your records begin on ${fd(start)}.`);
  } else {
    const prev = spendingReport(st, prevFrom, prevTo);
    const diff = sp.spending - prev.spending;
    const partial = prevFrom < start ? ` The earlier period is only recorded from ${fd(start)}, so this comparison is incomplete.` : '';
    const title = diff === 0 ? `Spending was the same as ${versus}: ${fmt(sp.spending)}.`
      : `Spending was ${fmt(Math.abs(diff))} ${diff > 0 ? 'higher' : 'lower'} than ${versus}${pct(sp.spending, prev.spending)}.`;
    add('spend', diff > 0 ? 'down' : diff < 0 ? 'up' : 'info', title, `${fmt(sp.spending)} now, ${fmt(prev.spending)} from ${fd(prevFrom)} to ${fd(prevTo)}.${partial}`);
  }

  // 2. debt
  const dr = debtReport(st, from, to);
  const activity = dr.borrowed + dr.charged - dr.principal;
  if (!st.debts.length) add('debt', 'info', 'No debts are recorded.', 'If you owe money, add it under Debts so it counts toward your net worth.');
  else {
    const title = activity === 0 ? `Your debt did not change: you owe ${fmt(dr.end)}.`
      : `Your debt ${activity > 0 ? 'went up' : 'went down'} by ${fmt(Math.abs(activity))}, to ${fmt(dr.end)}.`;
    let detail = `New borrowing ${fmt(dr.borrowed)} + purchases on credit ${fmt(dr.charged)} − principal repaid ${fmt(dr.principal)}.`;
    if (dr.newOpening) detail += ` Separately, you first recorded ${fmt(dr.newOpening)} of existing debt in this period; that is not new borrowing.`;
    add('debt', activity > 0 ? 'down' : activity < 0 ? 'up' : 'info', title, detail);
  }

  // 3. net worth
  const nw = netWorthChange(st, from, to);
  {
    const a = nw.fromActivity;
    const title = a === 0 ? `Your net worth did not change from recorded activity: ${fmt(nw.end.netWorth)}.`
      : `Your net worth ${a > 0 ? 'rose' : 'fell'} by ${fmt(Math.abs(a))}, to ${fmt(nw.end.netWorth)}.`;
    let detail = `Income ${fmt(nw.income)} − spending ${fmt(nw.spending)} ${nw.revaluation < 0 ? '−' : '+'} asset value changes ${fmt(Math.abs(nw.revaluation))}.`;
    if (nw.openingsAdded) detail += ` Opening balances first recorded in this period (${fmt(nw.openingsAdded)} net) are left out: they are money and debts you already had, not a gain or loss.`;
    add('networth', a > 0 ? 'up' : a < 0 ? 'down' : 'info', title, detail);
  }

  // 4. income vs spending
  if (sp.income === 0 && sp.spending === 0) add('balance', 'info', 'No income or spending is recorded in this period.', 'Add transactions to see how the period went.');
  else if (sp.spending > sp.income) add('balance', 'down', `Recorded spending exceeded recorded income by ${fmt(sp.spending - sp.income)}.`, `Income ${fmt(sp.income)}, spending ${fmt(sp.spending)}. This only reflects what has been entered.`);
  else add('balance', 'up', `Recorded income covered recorded spending, with ${fmt(sp.income - sp.spending)} left over.`, `Income ${fmt(sp.income)}, spending ${fmt(sp.spending)}. This only reflects what has been entered.`);

  // 5. data quality
  if (from < start) add('q_start', 'warn', `Your records begin on ${fd(start)}.`, `Part of this period is before that date, so its totals cover only ${fd(start)} onward. Nothing is estimated for earlier dates.`);
  if (to > today) add('q_future', 'warn', 'This period has not finished yet.', `Totals include entries up to ${fd(today)} only.`);
  const stale = staleAssets(st, to > today ? today : to);
  if (stale.length) add('q_stale', 'warn', `${stale.length} asset value${stale.length > 1 ? 's are' : ' is'} more than ${st.settings.staleDays} days old.`, `${stale.map((s) => `${s.asset.name} (valued ${fd(s.date)})`).join(', ')}. Net worth and the debt-to-assets ratio use these old figures until you update them.`);
  const lastEntry = st.entries.filter((e) => inRange(e.date, from, to)).reduce((m, e) => (e.date > m ? e.date : m), '');
  const end = to > today ? today : to;
  if (lastEntry && daysBetween(lastEntry, end) > 14) add('q_gap', 'warn', `Nothing is recorded after ${fd(lastEntry)}.`, `The last ${daysBetween(lastEntry, end)} days of this period have no entries. If you spent or earned money then, these totals are too low.`);
  return out;
}

// ---------- validation ----------
function checkTarget(st, kind, id, date, errors, field, label) {
  const list = { account: st.accounts, asset: st.assets, debt: st.debts, receivable: st.receivables }[kind];
  const item = list && byId(list, id);
  if (!item) { errors[field] = `Choose ${label}.`; return null; }
  if (isDate(date) && date < item.openingDate) errors.date = `"${item.name || item.lender || item.person}" is only tracked from ${item.openingDate}. Pick a later date or change its start date.`;
  return item;
}

/** Returns {errors:{field:msg}, warnings:[msg]}. An entry with errors must not be saved. */
export function validateEntry(st, e, today = '9999-12-31') {
  const errors = {}, warnings = [];
  const amt = (v, field, allowZero = false) => { if (!isMoney(v) || v < 0 || (!allowZero && v === 0)) errors[field] = allowZero ? 'Enter 0 or more.' : 'Enter an amount greater than 0.'; };
  if (!ENTRY_TYPES[e.type]) { errors.type = 'Unknown transaction type.'; return { errors, warnings }; }
  if (!isDate(e.date)) errors.date = 'Enter a valid date.';
  else if (e.date > today) errors.date = 'The date cannot be in the future.';
  const bal = isDate(e.date) ? balances({ ...st, entries: st.entries.filter((x) => x.id !== e.id) }, today < '9999' ? today : e.date) : null;
  const cat = (kind) => {
    const c = getCategory(st, e.categoryId);
    if (!c || c.kind !== kind) errors.categoryId = 'Choose a category.';
    else if (e.subId && !c.subs.some((s) => s.id === e.subId)) errors.subId = 'That subcategory does not belong to this category.';
  };
  switch (e.type) {
    case 'expense': {
      amt(e.amount, 'amount'); cat('expense');
      if (!e.source || !['account', 'debt'].includes(e.source.kind)) { errors.source = 'Choose what you paid with.'; break; }
      const item = checkTarget(st, e.source.kind, e.source.id, e.date, errors, 'source', 'what you paid with');
      if (item && bal && e.source.kind === 'account' && isMoney(e.amount) && (bal.account.get(item.id) ?? 0) < e.amount) warnings.push(`This is more than the balance of ${item.name}. Saving will show the account as overdrawn.`);
      break;
    }
    case 'income': amt(e.amount, 'amount'); cat('income'); checkTarget(st, 'account', e.accountId, e.date, errors, 'accountId', 'the account that received it'); break;
    case 'transfer': {
      amt(e.amount, 'amount');
      const ok = (x) => x && ['account', 'asset'].includes(x.kind);
      if (!ok(e.from)) errors.from = 'Choose where the money came from.'; else checkTarget(st, e.from.kind, e.from.id, e.date, errors, 'from', 'where the money came from');
      if (!ok(e.to)) errors.to = 'Choose where the money went.'; else checkTarget(st, e.to.kind, e.to.id, e.date, errors, 'to', 'where the money went');
      if (ok(e.from) && ok(e.to) && e.from.kind === e.to.kind && e.from.id === e.to.id) errors.to = 'Choose a different destination from the source.';
      break;
    }
    case 'borrow': amt(e.amount, 'amount'); checkTarget(st, 'debt', e.debtId, e.date, errors, 'debtId', 'the debt'); checkTarget(st, 'account', e.accountId, e.date, errors, 'accountId', 'the account that received the money'); break;
    case 'repayment': {
      amt(e.principal, 'principal', true); amt(e.interest, 'interest', true); amt(e.fee, 'fee', true);
      if (!errors.principal && !errors.interest && !errors.fee && e.principal + e.interest + e.fee === 0) errors.principal = 'Enter at least one amount.';
      const d = checkTarget(st, 'debt', e.debtId, e.date, errors, 'debtId', 'the debt');
      checkTarget(st, 'account', e.accountId, e.date, errors, 'accountId', 'the account you paid from');
      if (d && bal && isMoney(e.principal) && e.principal > (bal.debt.get(d.id) ?? 0)) warnings.push(`The principal is more than the outstanding balance of ${d.lender}. Saving will show this debt as overpaid.`);
      break;
    }
    case 'lend': amt(e.amount, 'amount'); checkTarget(st, 'receivable', e.receivableId, e.date, errors, 'receivableId', 'the person'); checkTarget(st, 'account', e.accountId, e.date, errors, 'accountId', 'the account the money left'); break;
    case 'collect': amt(e.amount, 'amount'); checkTarget(st, 'receivable', e.receivableId, e.date, errors, 'receivableId', 'the person'); checkTarget(st, 'account', e.accountId, e.date, errors, 'accountId', 'the account that received it'); break;
    default:
  }
  return { errors, warnings };
}

const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
/** Keep only the fields each entry type uses, so stored data stays tidy. */
export function normalizeEntry(e) {
  const base = { id: e.id || newId('e'), type: e.type, date: e.date, notes: str(e.notes, 1000) };
  switch (e.type) {
    case 'expense': return { ...base, amount: e.amount, categoryId: e.categoryId, subId: e.subId || null, source: { kind: e.source?.kind, id: e.source?.id }, merchant: str(e.merchant), origin: str(e.origin), destination: str(e.destination) };
    case 'income': return { ...base, amount: e.amount, categoryId: e.categoryId, subId: e.subId || null, accountId: e.accountId, merchant: str(e.merchant) };
    case 'transfer': return { ...base, amount: e.amount, from: { kind: e.from?.kind, id: e.from?.id }, to: { kind: e.to?.kind, id: e.to?.id } };
    case 'borrow': return { ...base, amount: e.amount, debtId: e.debtId, accountId: e.accountId };
    case 'repayment': return { ...base, principal: e.principal, interest: e.interest, fee: e.fee, debtId: e.debtId, accountId: e.accountId };
    case 'lend': case 'collect': return { ...base, amount: e.amount, receivableId: e.receivableId, accountId: e.accountId };
    default: return base;
  }
}

function result(errors, warnings = []) { return { ok: Object.keys(errors).length === 0, errors, warnings }; }

export function addEntry(st, raw, today) {
  const e = normalizeEntry({ ...raw, id: undefined });
  const v = validateEntry(st, e, today);
  if (Object.keys(v.errors).length) return result(v.errors, v.warnings);
  st.entries.push(e);
  return { ...result({}, v.warnings), entry: e };
}
export function updateEntry(st, id, raw, today) {
  const i = st.entries.findIndex((x) => x.id === id);
  if (i < 0) return result({ id: 'That transaction no longer exists.' });
  const e = normalizeEntry({ ...raw, id });
  const v = validateEntry(st, e, today);
  if (Object.keys(v.errors).length) return result(v.errors, v.warnings);
  st.entries[i] = e;
  return { ...result({}, v.warnings), entry: e };
}
export function deleteEntry(st, id) {
  const n = st.entries.length;
  st.entries = st.entries.filter((x) => x.id !== id);
  return st.entries.length < n;
}

// ---------- items (accounts, assets, debts, receivables) ----------
const ITEM_LISTS = { account: 'accounts', asset: 'assets', debt: 'debts', receivable: 'receivables' };
const NAME_FIELD = { account: 'name', asset: 'name', debt: 'lender', receivable: 'person' };
const OPEN_FIELD = { account: 'openingBalance', asset: 'openingValue', debt: 'openingBalance', receivable: 'openingBalance' };

export function validateItem(st, kind, it, today = '9999-12-31') {
  const errors = {}, warnings = [];
  const nameF = NAME_FIELD[kind], openF = OPEN_FIELD[kind];
  if (!str(it[nameF])) errors[nameF] = 'Enter a name.';
  if (!isDate(it.openingDate)) errors.openingDate = 'Enter a valid date.';
  else if (it.openingDate > today) errors.openingDate = 'The date cannot be in the future.';
  if (!isMoney(it[openF])) errors[openF] = 'Enter an amount.';
  else if (it[openF] < 0 && kind !== 'account') errors[openF] = 'Enter 0 or more.';
  const types = { account: ACCOUNT_TYPES, asset: ASSET_TYPES, debt: DEBT_TYPES }[kind];
  if (types && !types[it.type]) errors.type = 'Choose a type.';
  if (kind === 'debt') {
    if (it.monthlyPayment != null && (!isMoney(it.monthlyPayment) || it.monthlyPayment < 0)) errors.monthlyPayment = 'Enter 0 or more.';
    if (it.interestRate != null && !(typeof it.interestRate === 'number' && it.interestRate >= 0 && it.interestRate < 1000)) errors.interestRate = 'Enter a yearly rate such as 18.5.';
    if (it.dueDay != null && !(Number.isInteger(it.dueDay) && it.dueDay >= 1 && it.dueDay <= 31)) errors.dueDay = 'Enter a day from 1 to 31.';
    if (it.dueDate && !isDate(it.dueDate)) errors.dueDate = 'Enter a valid date.';
  }
  if (kind === 'receivable' && it.dueDate && !isDate(it.dueDate)) errors.dueDate = 'Enter a valid date.';
  if (it.id && isDate(it.openingDate)) {
    const early = entriesFor(st, kind, it.id).filter((e) => e.date < it.openingDate).length;
    if (early) errors.openingDate = `${early} transaction${early > 1 ? 's are' : ' is'} dated before this. Use an earlier start date.`;
    if (kind === 'asset' && (it.valuations || []).some((v) => v.date < it.openingDate)) errors.openingDate = 'A recorded value is dated before this. Use an earlier start date.';
  }
  // Double-counting guard: the same thing must not be both an account and a manual asset.
  if ((kind === 'asset' || kind === 'account') && str(it.name)) {
    const other = kind === 'asset' ? st.accounts : st.assets;
    if (other.some((o) => o.name.trim().toLowerCase() === str(it.name).toLowerCase())) {
      warnings.push(kind === 'asset'
        ? `You already have an account called "${str(it.name)}". If this is the same money, do not add it again or it will be counted twice.`
        : `You already have an asset called "${str(it.name)}". If this is the same money, remove one of them or it will be counted twice.`);
    }
  }
  return { errors, warnings };
}

export function saveItem(st, kind, raw, today) {
  const list = st[ITEM_LISTS[kind]];
  const existing = raw.id ? byId(list, raw.id) : null;
  const it = { ...(existing || {}), ...raw };
  it[NAME_FIELD[kind]] = str(it[NAME_FIELD[kind]], 80);
  it.notes = str(it.notes, 1000);
  it.archived = !!it.archived;
  if (kind === 'asset') it.valuations = it.valuations || [];
  const v = validateItem(st, kind, it, today);
  if (Object.keys(v.errors).length) return result(v.errors, v.warnings);
  if (existing) Object.assign(existing, it); else { it.id = newId(kind[0]); list.push(it); }
  return { ...result({}, v.warnings), item: existing || it };
}

/** Deleting an item also deletes every entry that touches it, so no balance is left half-recorded. */
export function deleteItem(st, kind, id) {
  const list = ITEM_LISTS[kind];
  const doomed = new Set(entriesFor(st, kind, id).map((e) => e.id));
  st.entries = st.entries.filter((e) => !doomed.has(e.id));
  st[list] = st[list].filter((x) => x.id !== id);
  return doomed.size;
}

export function addValuation(st, assetId, date, value, today = '9999-12-31') {
  const a = getAsset(st, assetId);
  const errors = {};
  if (!a) errors.assetId = 'That asset no longer exists.';
  if (!isDate(date)) errors.date = 'Enter a valid date.';
  else if (date > today) errors.date = 'The date cannot be in the future.';
  else if (a && date < a.openingDate) errors.date = `This asset is tracked from ${a.openingDate}. Pick a later date.`;
  if (!isMoney(value) || value < 0) errors.value = 'Enter 0 or more.';
  if (Object.keys(errors).length) return result(errors);
  a.valuations = a.valuations.filter((v) => v.date !== date);
  a.valuations.push({ id: newId('v'), date, value });
  a.valuations.sort((x, y) => (x.date < y.date ? -1 : 1));
  return result({});
}
export function deleteValuation(st, assetId, valuationId) {
  const a = getAsset(st, assetId);
  if (a) a.valuations = a.valuations.filter((v) => v.id !== valuationId);
}

// ---------- categories ----------
export function categoryUsage(st, catId, subId = null) {
  return st.entries.filter((e) => e.categoryId === catId && (!subId || e.subId === subId)).length;
}
export function saveCategory(st, raw) {
  const name = str(raw.name, 40);
  if (!name) return result({ name: 'Enter a name.' });
  if (st.categories.some((c) => c.id !== raw.id && c.kind === (raw.kind || getCategory(st, raw.id)?.kind) && c.name.toLowerCase() === name.toLowerCase())) return result({ name: 'You already have a category with this name.' });
  if (raw.id) {
    const c = getCategory(st, raw.id);
    if (!c) return result({ name: 'That category no longer exists.' });
    c.name = name; if ('transport' in raw) c.transport = !!raw.transport; if ('archived' in raw && !c.system) c.archived = !!raw.archived;
    return result({});
  }
  if (!['expense', 'income'].includes(raw.kind)) return result({ kind: 'Choose expense or income.' });
  st.categories.push({ id: newId('c'), name, kind: raw.kind, archived: false, subs: [], transport: !!raw.transport });
  return result({});
}
export function saveSubcategory(st, catId, raw) {
  const c = getCategory(st, catId); const name = str(raw.name, 40);
  if (!c) return result({ name: 'That category no longer exists.' });
  if (!name) return result({ name: 'Enter a name.' });
  if (c.subs.some((s) => s.id !== raw.id && s.name.toLowerCase() === name.toLowerCase())) return result({ name: 'This subcategory already exists.' });
  if (raw.id) { const s = c.subs.find((x) => x.id === raw.id); if (s) s.name = name; } else c.subs.push({ id: newId('s'), name, archived: false });
  return result({});
}
export function deleteCategory(st, catId) {
  const c = getCategory(st, catId);
  if (!c || c.system) return result({ name: 'This category is built in and cannot be deleted.' });
  const n = categoryUsage(st, catId);
  if (n) return result({ name: `${n} transaction${n > 1 ? 's use' : ' uses'} this category. Hide it instead, or move those transactions first.` });
  st.categories = st.categories.filter((x) => x.id !== catId);
  return result({});
}
export function deleteSubcategory(st, catId, subId) {
  const c = getCategory(st, catId); if (!c) return result({});
  const n = categoryUsage(st, catId, subId);
  if (n) return result({ name: `${n} transaction${n > 1 ? 's use' : ' uses'} this subcategory. Move those transactions first.` });
  c.subs = c.subs.filter((s) => s.id !== subId);
  return result({});
}

// ---------- whole-state validation (used before restoring a backup) ----------
export function validateState(st) {
  const errs = [];
  const bad = (m) => { if (errs.length < 25) errs.push(m); };
  const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
  if (!isObj(st)) return ['The file does not contain app data.'];
  if (st.schema !== SCHEMA) bad(`Unsupported data version (${st.schema}). This app reads version ${SCHEMA}.`);
  const s = st.settings;
  if (!isObj(s)) bad('Settings are missing.');
  else {
    if (typeof s.currency !== 'string' || !/^[A-Z]{3}$/.test(s.currency)) bad('Currency code is missing or invalid.');
    if (![0, 1, 2, 3].includes(s.digits)) bad('Currency decimal places are invalid.');
    if (!isDate(s.trackingStart)) bad('Tracking start date is invalid.');
    if (s.grossMonthlyIncome != null && !(isMoney(s.grossMonthlyIncome) && s.grossMonthlyIncome >= 0)) bad('Gross monthly income is invalid.');
    if (!(Number.isInteger(s.staleDays) && s.staleDays > 0)) bad('The "outdated value" setting is invalid.');
  }
  for (const k of ['categories', 'accounts', 'assets', 'receivables', 'debts', 'entries']) if (!Array.isArray(st[k])) bad(`The list "${k}" is missing.`);
  if (errs.length) return errs;
  const ids = new Set();
  const uniq = (id, what) => { if (typeof id !== 'string' || !id) bad(`${what} has no id.`); else if (ids.has(id)) bad(`Duplicate id ${id}.`); else ids.add(id); };
  for (const c of st.categories) {
    if (!isObj(c) || !Array.isArray(c.subs)) { bad('A category is malformed.'); continue; }
    uniq(c.id, 'A category');
    if (typeof c.name !== 'string' || !['expense', 'income'].includes(c.kind)) bad(`Category ${c.id} is malformed.`);
    for (const sub of c.subs) { if (!isObj(sub) || typeof sub.name !== 'string') bad(`A subcategory of ${c.id} is malformed.`); else uniq(sub.id, 'A subcategory'); }
  }
  if (!st.categories.some((c) => c.id === INTEREST_CAT)) bad('The built-in "Interest & fees" category is missing.');
  const shell = { ...st, entries: [] };
  for (const kind of Object.keys(ITEM_LISTS)) {
    for (const it of st[ITEM_LISTS[kind]]) {
      if (!isObj(it)) { bad(`A ${kind} is malformed.`); continue; }
      uniq(it.id, `A ${kind}`);
      const v = validateItem(shell, kind, { ...it, id: undefined });
      for (const [f, m] of Object.entries(v.errors)) bad(`${kind} "${it[NAME_FIELD[kind]] ?? it.id}": ${f} — ${m}`);
      if (kind === 'asset') {
        if (!Array.isArray(it.valuations)) bad(`Asset ${it.id} has no value history.`);
        else for (const val of it.valuations) if (!isObj(val) || !isDate(val.date) || !isMoney(val.value) || val.value < 0 || val.date < it.openingDate) bad(`Asset "${it.name}" has an invalid recorded value.`);
      }
    }
  }
  if (errs.length) return errs;
  for (const e of st.entries) {
    if (!isObj(e)) { bad('A transaction is malformed.'); continue; }
    uniq(e.id, 'A transaction');
    const v = validateEntry(shell, e);
    for (const [f, m] of Object.entries(v.errors)) bad(`Transaction on ${e.date} (${e.type}): ${f} — ${m}`);
  }
  return errs;
}

// ---------- backup, CSV ----------
export function exportBackup(st, nowIso = new Date().toISOString()) {
  return JSON.stringify({ app: APP_ID, kind: 'full-backup', format: 1, exportedAt: nowIso, demo: !!st.settings.demo, data: st }, null, 1);
}
/** Parse and fully validate backup text. Never touches existing data. */
export function parseBackup(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { return { ok: false, errors: ['This is not a backup file: it could not be read as JSON.'] }; }
  if (!obj || obj.app !== APP_ID || obj.kind !== 'full-backup') return { ok: false, errors: ['This file was not made by Plain Money\'s "Full backup".'] };
  if (obj.format !== 1) return { ok: false, errors: [`Backup format ${obj.format} is newer than this app understands.`] };
  const errors = validateState(obj.data);
  if (errors.length) return { ok: false, errors };
  const st = JSON.parse(JSON.stringify(obj.data));
  const dates = st.entries.map((e) => e.date).sort();
  return {
    ok: true, state: st, exportedAt: obj.exportedAt, demo: !!obj.demo,
    summary: { currency: st.settings.currency, entries: st.entries.length, accounts: st.accounts.length, assets: st.assets.length, debts: st.debts.length, receivables: st.receivables.length, firstEntry: dates[0] || null, lastEntry: dates[dates.length - 1] || null },
  };
}

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; // stop spreadsheets running it as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function nameOf(st, kind, id) {
  const it = byId(st[ITEM_LISTS[kind]] || [], id);
  return it ? it[NAME_FIELD[kind]] : '(deleted)';
}
export function toCSV(st, entries = st.entries) {
  const d = st.settings.digits, m = (n) => moneyToDecimal(n, d);
  const head = ['date', 'type', 'amount', 'currency', 'category', 'subcategory', 'paid_from_or_received_in', 'other_side', 'merchant_or_person', 'origin', 'destination', 'counts_as_spending', 'counts_as_income', 'principal', 'interest', 'fee', 'notes'];
  const rows = [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((e) => {
    const c = getCategory(st, e.categoryId); const sub = c && e.subId ? c.subs.find((s) => s.id === e.subId) : null;
    let acct = '', other = '';
    if (e.type === 'expense') acct = nameOf(st, e.source.kind, e.source.id);
    else if (e.type === 'transfer') { acct = nameOf(st, e.from.kind, e.from.id); other = nameOf(st, e.to.kind, e.to.id); } else {
      acct = nameOf(st, 'account', e.accountId);
      if (e.debtId) other = nameOf(st, 'debt', e.debtId);
      if (e.receivableId) other = nameOf(st, 'receivable', e.receivableId);
    }
    return [e.date, ENTRY_TYPES[e.type], m(entryTotal(e)), st.settings.currency, c ? c.name : (e.type === 'repayment' ? 'Interest & fees' : ''), sub ? sub.name : '', acct, other, e.merchant || '', e.origin || '', e.destination || '', m(expenseAmount(e)), m(incomeAmount(e)),
      e.type === 'repayment' ? m(e.principal) : '', e.type === 'repayment' ? m(e.interest) : '', e.type === 'repayment' ? m(e.fee) : '', e.notes || ''];
  });
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// ---------- persistence ----------
export function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
/**
 * Real data and demo data live under different keys and never mix.
 * A failed write is reported, never swallowed.
 */
export function createStore(storage, prefix = APP_ID) {
  const key = (slot) => `${prefix}:v${SCHEMA}:${slot}`;
  const read = (k) => { try { return { ok: true, raw: storage.getItem(k) }; } catch (err) { return { ok: false, error: String(err && err.message || err) }; } };
  return {
    key,
    getMode() { const r = read(key('mode')); return r.ok && r.raw === 'demo' ? 'demo' : 'real'; },
    setMode(mode) { try { storage.setItem(key('mode'), mode); return true; } catch { return false; } },
    load(slot) {
      const r = read(key(slot));
      if (!r.ok) return { state: null, error: `Storage is not available (${r.error}).` };
      if (r.raw == null) return { state: null, error: null };
      try {
        const st = JSON.parse(r.raw);
        const errs = validateState(st);
        if (errs.length) return { state: null, error: `Saved data failed its checks: ${errs[0]}`, raw: r.raw };
        return { state: st, error: null };
      } catch { return { state: null, error: 'Saved data could not be read.', raw: r.raw }; }
    },
    save(slot, st) {
      try {
        const text = JSON.stringify(st);
        storage.setItem(key(slot), text);
        if (storage.getItem(key(slot)) !== text) return { ok: false, error: 'The browser did not keep the data.' };
        return { ok: true };
      } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
    },
    remove(slot) { try { storage.removeItem(key(slot)); return true; } catch { return false; } },
  };
}

// ---------- demo data (clearly separate from real data) ----------
export function demoState(today, currency = 'USD', digits = 2) {
  const unit = digits === 0 ? 100 : 10 ** digits; // "1.00" of demo money
  const u = (n) => Math.round(n * unit);
  const start = monthStart(addMonths(today, -4));
  const st = newState({ currency, digits, trackingStart: start, grossMonthlyIncome: u(4200) });
  st.settings.demo = true;
  const acc = (name, type, bal) => saveItem(st, 'account', { name, type, openingBalance: u(bal), openingDate: start }).item.id;
  const wallet = acc('Wallet', 'cash', 180), bank = acc('Everyday account', 'bank', 2650), save = acc('Rainy-day savings', 'savings', 5200);
  const fund = saveItem(st, 'asset', { name: 'Index fund', type: 'investment', openingValue: u(8400), openingDate: start }).item.id;
  const card = saveItem(st, 'debt', { lender: 'Harbour Bank card', type: 'credit_card', openingBalance: u(940), openingDate: start, interestRate: 24.9, monthlyPayment: u(60), dueDay: 18 }).item.id;
  const loan = saveItem(st, 'debt', { lender: 'Aunt Mei', type: 'family_friend', openingBalance: u(3000), openingDate: start, interestRate: null, monthlyPayment: u(250), dueDay: 1 }).item.id;
  const sam = saveItem(st, 'receivable', { person: 'Sam (concert tickets)', openingBalance: u(120), openingDate: start }).item.id;
  let seed = 20240607; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const push = (e) => { if (e.date <= today && e.date >= start) st.entries.push(normalizeEntry(e)); };
  const exp = (date, amt, categoryId, sub, source, merchant, extra = {}) => push({ type: 'expense', date, amount: u(amt), categoryId, subId: sub ? `${categoryId}_${sub}` : null, source, merchant, ...extra });
  const A = (id) => ({ kind: 'account', id }), D = (id) => ({ kind: 'debt', id });
  for (let m = 0; m <= 4; m += 1) {
    const ms = addMonths(start, m); const day = (n) => addDays(ms, n - 1);
    push({ type: 'income', date: day(25), amount: u(3350), categoryId: 'c_salary', accountId: bank, merchant: 'Northwind Ltd' });
    exp(day(1), 1150, 'c_housing', 1, A(bank), 'Landlord');
    exp(day(6), 74 + Math.round(rnd() * 30), 'c_housing', 2, A(bank), 'City Power');
    exp(day(3), 39, 'c_housing', 3, A(bank), 'Fibrenet');
    exp(day(9), 12.99, 'c_fun', 1, D(card), 'Streamly');
    exp(day(15), 45, 'c_health', 3, D(card), 'Gym');
    for (let w = 0; w < 4; w += 1) {
      exp(day(2 + w * 7), 62 + Math.round(rnd() * 40), 'c_food', 1, A(bank), 'Greenmart');
      exp(day(5 + w * 7), 14 + Math.round(rnd() * 22), 'c_food', 2, rnd() > 0.5 ? D(card) : A(wallet), ['Noodle Bar', 'Corner Cafe', 'Dumpling House'][w % 3]);
      exp(day(4 + w * 7), 2.6, 'c_transport', 1, A(wallet), '', { origin: 'Central', destination: 'Harbour East' });
      exp(day(7 + w * 7), 2.6, 'c_transport', 1, A(wallet), '', { origin: 'Harbour East', destination: 'Central' });
    }
    if (m % 2 === 0) exp(day(13), 120 + Math.round(rnd() * 160), 'c_shopping', 1, D(card), 'Loft & Thread');
    if (m === 2) exp(day(20), 389, 'c_shopping', 2, D(card), 'Volt Electronics');
    push({ type: 'transfer', date: day(26), amount: u(300), from: A(bank), to: A(save), notes: 'Monthly saving' });
    push({ type: 'transfer', date: day(10), amount: u(80), from: A(bank), to: A(wallet), notes: 'Cash withdrawal' });
    push({ type: 'repayment', date: day(1), principal: u(250), interest: 0, fee: 0, debtId: loan, accountId: bank });
    push({ type: 'repayment', date: day(18), principal: u(160), interest: u(14 + m), fee: 0, debtId: card, accountId: bank });
    if (m === 1) push({ type: 'transfer', date: day(27), amount: u(400), from: A(bank), to: { kind: 'asset', id: fund }, notes: 'Top-up' });
    if (m === 3) push({ type: 'collect', date: day(8), amount: u(60), receivableId: sam, accountId: bank });
    if (m >= 1 && m <= 3) { const d = monthEnd(ms); if (d <= today) addValuation(st, fund, d, u(8400 + m * 310 + (m >= 1 ? 400 : 0))); }
  }
  return st;
}

// ---------- built-in self-check (the acceptance example, runnable from Settings) ----------
export function selfCheck() {
  const checks = []; const eq = (name, got, want) => checks.push({ name, got, want, pass: got === want });
  const st = newState({ currency: 'USD', digits: 2, trackingStart: '2026-01-01' });
  const bank = saveItem(st, 'account', { name: 'Bank', type: 'bank', openingBalance: 800000, openingDate: '2026-01-01' }).item.id;
  const cash = saveItem(st, 'account', { name: 'Cash', type: 'cash', openingBalance: 200000, openingDate: '2026-01-01' }).item.id;
  const debt = saveItem(st, 'debt', { lender: 'Loan', type: 'personal_loan', openingBalance: 200000, openingDate: '2026-01-01' }).item.id;
  let p = position(st, '2026-01-01');
  eq('Assets start at 10,000.00', p.totalAssets, 1000000); eq('Liabilities start at 2,000.00', p.totalLiabilities, 200000);
  eq('Net worth starts at 8,000.00', p.netWorth, 800000); eq('Debt-to-assets ratio is 20%', ratios(st, '2026-01-01').dta.value, 20);
  addEntry(st, { type: 'repayment', date: '2026-01-10', principal: 50000, interest: 2000, fee: 0, debtId: debt, accountId: bank });
  p = position(st, '2026-01-10');
  eq('Assets become 9,480.00', p.totalAssets, 948000); eq('Debt becomes 1,500.00', p.totalLiabilities, 150000); eq('Net worth becomes 7,980.00', p.netWorth, 798000);
  const cm = cashMovement(st, '2026-01-02', '2026-01-31');
  eq('Repayment cash outflow is 520.00', cm.totalOut, 52000); eq('Only 20.00 counts as an expense', spendingReport(st, '2026-01-02', '2026-01-31').spending, 2000);
  addEntry(st, { type: 'transfer', date: '2026-01-12', amount: 123456, from: { kind: 'account', id: bank }, to: { kind: 'account', id: cash } });
  const q = position(st, '2026-01-12'); const sr = spendingReport(st, '2026-01-12', '2026-01-12');
  eq('A transfer leaves total assets unchanged', q.totalAssets, 948000); eq('A transfer leaves net worth unchanged', q.netWorth, 798000);
  eq('A transfer is not income', sr.income, 0); eq('A transfer is not spending', sr.spending, 0);
  return { pass: checks.every((c) => c.pass), checks };
}
