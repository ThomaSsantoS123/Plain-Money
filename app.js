import {
  CURRENCIES, ACCOUNT_TYPES, ASSET_TYPES, DEBT_TYPES, ENTRY_TYPES, INTEREST_CAT,
  localToday, addDays, addMonths, monthStart, monthEnd, daysBetween, isDate,
  parseMoney, formatMoney, moneyToDecimal, newState, getAccount, getAsset, getDebt, getReceivable, getCategory, categoryLabel,
  expenseAmount, entryTotal, entriesFor, assetValuationDate, position, trackingStart, ratios,
  spendingReport, cashMovement, netWorthChange, debtReport, monthlyIncomeSpending, netWorthSeries, upcomingPayments,
  staleAssets, observations, addEntry, updateEntry, deleteEntry, saveItem, deleteItem, addValuation, deleteValuation,
  categoryUsage, saveCategory, saveSubcategory, deleteCategory, deleteSubcategory,
  exportBackup, parseBackup, toCSV, nameOf, memoryStorage, createStore, demoState, selfCheck,
} from './core.js';

// ---------- boot ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => localToday();

let storageWorks = true;
const storage = (() => {
  try { const k = '__pm_probe'; window.localStorage.setItem(k, '1'); window.localStorage.removeItem(k); return window.localStorage; } catch { storageWorks = false; return memoryStorage(); }
})();
const store = createStore(storage);
const embedded = (() => { try { return window.self !== window.top; } catch { return true; } })();

let mode = store.getMode();
let state = null;
let loadProblem = null;
let saveError = null;
let persisted = null;
const ui = {
  screen: 'home',
  tx: { q: '', type: '', cat: '', acct: '', range: 'all', from: '', to: '' },
  report: { mode: 'month', month: today().slice(0, 7), from: monthStart(today()), to: today(), tab: 'overview' },
  open: {},
};
const SCREENS = [
  ['home', 'Dashboard', '<path d="M3 11l9-7 9 7v9H3z"/><path d="M9 20v-6h6v6"/>'],
  ['transactions', 'Transactions', '<path d="M4 6h16M4 12h16M4 18h10"/>'],
  ['accounts', 'Assets', '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 15h2"/>'],
  ['debts', 'Debts', '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>'],
  ['reports', 'Reports', '<path d="M5 20V10M12 20V4M19 20v-7"/>'],
  ['setup', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>'],
];
const FULL_TITLE = { home: 'Dashboard', transactions: 'Transactions', accounts: 'Assets and Accounts', debts: 'Debts', reports: 'Reports', setup: 'Settings and Backup' };

function loadSlot() {
  const r = store.load(mode);
  state = r.state; loadProblem = r.error ? r : null;
  if (!state && mode === 'demo' && !r.error) { mode = 'real'; store.setMode('real'); loadSlot(); }
}
function commit() {
  const r = store.save(mode, state);
  saveError = r.ok ? null : r.error;
  if (r.ok && persisted === null && navigator.storage && navigator.storage.persist) {
    persisted = false;
    navigator.storage.persist().then((ok) => { persisted = !!ok; }).catch(() => {});
  }
  render();
}

// ---------- formatting ----------
const D = () => state.settings.digits;
let symCache = {};
function sym() {
  const c = state.settings.currency;
  if (!(c in symCache)) {
    let s = c + ' ';
    try { const p = new Intl.NumberFormat(undefined, { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((x) => x.type === 'currency'); if (p && p.value && p.value !== c) s = p.value; } catch { /* keep code */ }
    symCache[c] = s;
  }
  return symCache[c];
}
const plain = (n) => formatMoney(n, D());
const money = (n) => (n < 0 ? '−' : '') + sym() + formatMoney(Math.abs(n), D());
const M = (n, cls = '') => `<span class="num ${cls}">${esc(money(n))}</span>`;
const fmtDate = (s) => { if (!isDate(s)) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
const fmtMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
const pctText = (v) => (v == null ? 'Not available' : `${v.toFixed(1)}%`);
const compact = (minor) => { const v = minor / 10 ** D(); try { return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v); } catch { return String(Math.round(v)); } };

// ---------- form helpers ----------
const fld = (label, control, { err, help, cls = '' } = {}) => `<label class="f ${err ? 'bad' : ''} ${cls}"><span>${label}</span>${control}${help ? `<small>${help}</small>` : ''}${err ? `<em>${esc(err)}</em>` : ''}</label>`;
const inp = (name, val, attrs = '') => `<input id="f_${name}" name="${name}" value="${esc(val ?? '')}" ${attrs}>`;
const moneyInp = (name, val, attrs = '') => inp(name, val, `type="text" inputmode="decimal" autocomplete="off" placeholder="${D() ? '0.' + '0'.repeat(D()) : '0'}" ${attrs}`);
const dateInp = (name, val, attrs = '') => inp(name, val, `type="date" max="${today()}" ${attrs}`);
function sel(name, options, val, attrs = '') {
  const opt = ([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
  const body = options.map((o) => (o.group ? (o.options.length ? `<optgroup label="${esc(o.group)}">${o.options.map(opt).join('')}</optgroup>` : '') : opt(o))).join('');
  return `<select id="f_${name}" name="${name}" ${attrs}>${body}</select>`;
}
const live = (list) => list.filter((x) => !x.archived);
const acctOpts = (keepId) => state.accounts.filter((a) => !a.archived || a.id === keepId).map((a) => [a.id, a.name]);
const refOpts = (lists, keep) => lists.map(([group, kind, list, nameKey]) => ({ group, options: list.filter((x) => !x.archived || `${kind}:${x.id}` === keep).map((x) => [`${kind}:${x.id}`, x[nameKey]]) }));
const toRef = (s) => { const [kind, id] = String(s || '').split(':'); return { kind, id }; };
function pm(d, key, errors, { optional = false, negative = false } = {}) {
  const t = String(d[key] ?? '').trim();
  if (optional && t === '') return optional === 'null' ? null : 0;
  const r = parseMoney(t, D());
  if (!r.ok) { errors[key] = r.error; return NaN; }
  if (r.value < 0 && !negative) { errors[key] = 'Enter 0 or more.'; return NaN; }
  return r.value;
}

// ---------- dialogs ----------
let dlg = null;
const dlgEl = () => $('#dlg');
function openDlg(d) { dlg = { errors: {}, warnings: [], ...d }; renderDlg(); const el = dlgEl(); if (!el.open) { if (el.showModal) el.showModal(); else el.setAttribute('open', ''); } const f = $('[data-autofocus]', el); if (f) f.focus(); }
function closeDlg() { dlg = null; const el = dlgEl(); if (el.open) { if (el.close) el.close(); else el.removeAttribute('open'); } }
function renderDlg() { dlgEl().innerHTML = DIALOGS[dlg.kind].view(dlg); }
function readDraft() {
  const form = $('form', dlgEl()); if (!form) return;
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') dlg.draft[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) dlg.draft[el.name] = el.value; } else dlg.draft[el.name] = el.value;
  }
}
const dlgShell = (title, body, foot, sub = '') => `<form novalidate data-form="dlg"><div class="dh"><h2>${title}</h2><button type="button" class="btn small" data-act="close-dlg" aria-label="Close">Close</button></div>${sub ? `<p class="muted">${sub}</p>` : ''}${body}${dlg.warnings.length ? `<div class="notice warn"><div>${dlg.warnings.map(esc).join('<br>')}</div></div>` : ''}${dlg.errors._ ? `<p class="err">${esc(dlg.errors._)}</p>` : ''}<div class="foot">${foot}</div></form>`;
const saveBtn = (label = 'Save') => `<button class="btn primary" type="submit">${dlg.warned ? 'Save anyway' : label}</button>`;

let confirmResolve = null;
function confirmBox({ title, body, yes = 'Delete', danger = true }) {
  const el = $('#confirm');
  el.innerHTML = `<div class="body"><h2>${esc(title)}</h2><div>${body}</div><div class="foot"><button class="btn" data-act="confirm-no">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirm-yes">${esc(yes)}</button></div></div>`;
  if (el.showModal) el.showModal(); else el.setAttribute('open', '');
  return new Promise((res) => { confirmResolve = res; });
}
function confirmDone(v) { const el = $('#confirm'); if (el.open) { if (el.close) el.close(); else el.removeAttribute('open'); } if (confirmResolve) confirmResolve(v); confirmResolve = null; }

// ---------- entry descriptions ----------
function describe(e) {
  const acc = (id) => nameOf(state, 'account', id);
  switch (e.type) {
    case 'expense': {
      const cat = categoryLabel(state, e.categoryId, e.subId);
      const route = e.origin || e.destination ? ` · ${e.origin || '?'} → ${e.destination || '?'}` : '';
      const credit = e.source.kind === 'debt';
      return { title: e.merchant || cat, sub: `${e.merchant ? cat + ' · ' : ''}${credit ? 'on credit: ' : ''}${nameOf(state, e.source.kind, e.source.id)}${route}`, amount: -e.amount, cls: 'out', tag: credit ? 'adds to debt' : '' };
    }
    case 'income': return { title: e.merchant || categoryLabel(state, e.categoryId, e.subId), sub: `${e.merchant ? categoryLabel(state, e.categoryId, e.subId) + ' · ' : ''}into ${acc(e.accountId)}`, amount: e.amount, cls: 'in' };
    case 'transfer': return { title: 'Transfer', sub: `${nameOf(state, e.from.kind, e.from.id)} → ${nameOf(state, e.to.kind, e.to.id)}`, amount: e.amount, cls: '', tag: 'not income or spending', neutral: true };
    case 'repayment': return { title: `Repayment to ${nameOf(state, 'debt', e.debtId)}`, sub: `principal ${plain(e.principal)} · interest ${plain(e.interest)} · fees ${plain(e.fee)} · from ${acc(e.accountId)}`, amount: -(e.principal + e.interest + e.fee), cls: '', tag: `${plain(e.interest + e.fee)} is spending` };
    case 'borrow': return { title: `Borrowed from ${nameOf(state, 'debt', e.debtId)}`, sub: `into ${acc(e.accountId)}`, amount: e.amount, cls: '', tag: 'not income' };
    case 'lend': return { title: `Lent to ${nameOf(state, 'receivable', e.receivableId)}`, sub: `from ${acc(e.accountId)}`, amount: -e.amount, cls: '', tag: 'not spending' };
    case 'collect': return { title: `Paid back by ${nameOf(state, 'receivable', e.receivableId)}`, sub: `into ${acc(e.accountId)}`, amount: e.amount, cls: '', tag: 'not income' };
    default: return { title: e.type, sub: '', amount: 0, cls: '' };
  }
}
function entryLine(e, showDate = false) {
  const d = describe(e);
  const amt = d.neutral ? money(d.amount) : (d.amount > 0 ? '+' : '') + money(d.amount);
  return `<button class="line" data-act="edit-entry" data-id="${esc(e.id)}"><span class="t"><b>${esc(d.title)}</b><small>${showDate ? fmtDate(e.date) + ' · ' : ''}${esc(d.sub)}${e.notes ? ' · ' + esc(e.notes) : ''}</small></span><span class="amt"><span class="num ${d.cls}">${esc(amt)}</span>${d.tag ? `<small>${esc(d.tag)}</small>` : ''}</span></button>`;
}

// ---------- entry dialog ----------
function defaultAccount() {
  const sorted = [...state.entries].reverse();
  for (const e of sorted) { const id = e.accountId || (e.source && e.source.kind === 'account' && e.source.id) || (e.from && e.from.kind === 'account' && e.from.id); if (id && getAccount(state, id) && !getAccount(state, id).archived) return id; }
  const a = live(state.accounts)[0]; return a ? a.id : '';
}
function newEntryDraft(preset = {}) {
  const acct = defaultAccount();
  const exp = live(state.categories).find((c) => c.kind === 'expense' && !c.system);
  return { type: 'expense', date: today(), amount: '', categoryId: exp ? exp.id : '', subId: '', source: acct ? `account:${acct}` : '', accountId: acct, merchant: '', notes: '', origin: '', destination: '', from: acct ? `account:${acct}` : '', to: '', debtId: (live(state.debts)[0] || {}).id || '', receivableId: (live(state.receivables)[0] || {}).id || '', principal: '', interest: '', fee: '', ...preset };
}
function entryToDraft(e) {
  const m = (n) => (n == null ? '' : moneyToDecimal(n, D()));
  return { ...newEntryDraft(), ...e, amount: m(e.amount), principal: m(e.principal), interest: e.interest ? m(e.interest) : '', fee: e.fee ? m(e.fee) : '', source: e.source ? `${e.source.kind}:${e.source.id}` : '', from: e.from ? `${e.from.kind}:${e.from.id}` : '', to: e.to ? `${e.to.kind}:${e.to.id}` : '', subId: e.subId || '' };
}
function draftToEntry(d, errors) {
  const base = { type: d.type, date: d.date, notes: d.notes };
  switch (d.type) {
    case 'expense': return { ...base, amount: pm(d, 'amount', errors), categoryId: d.categoryId, subId: d.subId || null, source: toRef(d.source), merchant: d.merchant, origin: d.origin, destination: d.destination };
    case 'income': return { ...base, amount: pm(d, 'amount', errors), categoryId: d.categoryId, subId: d.subId || null, accountId: d.accountId, merchant: d.merchant };
    case 'transfer': return { ...base, amount: pm(d, 'amount', errors), from: toRef(d.from), to: toRef(d.to) };
    case 'repayment': return { ...base, principal: pm(d, 'principal', errors, { optional: true }), interest: pm(d, 'interest', errors, { optional: true }), fee: pm(d, 'fee', errors, { optional: true }), debtId: d.debtId, accountId: d.accountId };
    case 'borrow': return { ...base, amount: pm(d, 'amount', errors), debtId: d.debtId, accountId: d.accountId };
    default: return { ...base, amount: pm(d, 'amount', errors), receivableId: d.receivableId, accountId: d.accountId };
  }
}
const TYPE_HELP = {
  expense: 'A purchase or bill. Counts as spending whether you pay now or put it on credit.',
  income: 'Money you earned or were given. Record the amount that actually arrived (take-home).',
  transfer: 'Moving your own money between your accounts, or into or out of an investment. Never income or spending.',
  repayment: 'Paying back a debt. The principal reduces what you owe. Only interest and fees count as spending.',
  borrow: 'New borrowed money arriving in an account. Your cash and your debt go up by the same amount. It is not income.',
  lend: 'Money you hand to someone who will pay it back. It leaves your cash but stays yours, so it is not spending.',
  collect: 'Someone returning money they owed you. It is not income.',
};
function entryDialogView(g) {
  const d = g.draft, er = g.errors;
  if (!state.accounts.length) return dlgShell('Add a transaction', '<p>First add the account or cash the money moves through. It takes a few seconds.</p>', '<button type="button" class="btn primary" data-act="add-item" data-kind="account">Add an account</button>');
  const kind = d.type === 'income' ? 'income' : 'expense';
  let cats = state.categories.filter((c) => c.kind === kind && !c.system && (!c.archived || c.id === d.categoryId));
  if (d.type === 'expense' && d.source && d.source.startsWith('debt:')) cats = [...cats, getCategory(state, INTEREST_CAT)];
  if (d.categoryId === INTEREST_CAT && !cats.some((c) => c.id === INTEREST_CAT)) cats.push(getCategory(state, INTEREST_CAT));
  if (!cats.some((c) => c.id === d.categoryId)) d.categoryId = cats[0] ? cats[0].id : '';
  const cat = getCategory(state, d.categoryId);
  const subs = cat ? cat.subs.filter((s) => !s.archived || s.id === d.subId) : [];
  if (!subs.some((s) => s.id === d.subId)) d.subId = '';
  const types = `<div class="seg" role="radiogroup" aria-label="Transaction type">${Object.entries(ENTRY_TYPES).map(([k, l]) => `<label><input type="radio" name="type" value="${k}" ${d.type === k ? 'checked' : ''} data-rerender>${esc(l)}</label>`).join('')}</div><small>${TYPE_HELP[d.type]}</small>`;
  const amount = (label = 'Amount') => fld(`${label} (${esc(state.settings.currency)})`, moneyInp('amount', d.amount, 'data-autofocus'), { err: er.amount, cls: 'amount-big' });
  const date = fld('Date', dateInp('date', d.date), { err: er.date });
  const catRow = `<div class="grid2">${fld('Category', sel('categoryId', cats.map((c) => [c.id, c.name]), d.categoryId, 'data-rerender'), { err: er.categoryId })}${fld('Subcategory (optional)', sel('subId', [['', '—'], ...subs.map((s) => [s.id, s.name])], d.subId), { err: er.subId })}</div>`;
  const acct = (label, err) => fld(label, sel('accountId', acctOpts(d.accountId), d.accountId), { err });
  const notes = fld('Notes (optional)', inp('notes', d.notes, 'type="text" maxlength="1000"'));
  let body = '';
  if (d.type === 'expense') {
    const srcs = refOpts([['Paid from an account', 'account', state.accounts, 'name'], ['Put on credit (adds to this debt)', 'debt', state.debts, 'lender']], d.source);
    body = `${amount()}<div class="grid2">${date}${fld('Paid with', sel('source', srcs, d.source, 'data-rerender'), { err: er.source })}</div>${catRow}
      ${cat && cat.transport ? `<div class="grid2">${fld('From (optional)', inp('origin', d.origin, 'type="text" placeholder="Station A"'))}${fld('To (optional)', inp('destination', d.destination, 'type="text" placeholder="Station B"'))}</div>` : ''}
      ${fld('Merchant or person (optional)', inp('merchant', d.merchant, 'type="text"'))}${notes}`;
  } else if (d.type === 'income') {
    body = `${amount('Amount received')}<div class="grid2">${date}${acct('Received in', er.accountId)}</div>${catRow}${fld('From whom (optional)', inp('merchant', d.merchant, 'type="text"'))}${notes}`;
  } else if (d.type === 'transfer') {
    const lists = [['Accounts', 'account', state.accounts, 'name'], ['Investments and other assets', 'asset', state.assets, 'name']];
    body = `${amount()}${date}<div class="grid2">${fld('From', sel('from', refOpts(lists, d.from), d.from), { err: er.from })}${fld('To', sel('to', [['', 'Choose…'], ...refOpts(lists, d.to)], d.to), { err: er.to })}</div>${notes}`;
  } else if (d.type === 'repayment') {
    if (!state.debts.length) return dlgShell('Add a transaction', `${types}<p>You have no debts recorded yet.</p>`, '<button type="button" class="btn primary" data-act="add-item" data-kind="debt">Add a debt</button>');
    const owed = position(state, today()).balances.debt.get(d.debtId);
    body = `<div class="grid2">${fld('Which debt', sel('debtId', state.debts.filter((x) => !x.archived || x.id === d.debtId).map((x) => [x.id, x.lender]), d.debtId, 'data-rerender'), { err: er.debtId, help: owed != null ? `You owe ${esc(money(owed))}` : '' })}${acct('Paid from', er.accountId)}</div>${date}
      <div class="grid3">${fld('Principal', moneyInp('principal', d.principal, 'data-autofocus'), { err: er.principal, help: 'Reduces the debt' })}${fld('Interest', moneyInp('interest', d.interest), { err: er.interest, help: 'Counts as spending' })}${fld('Fees', moneyInp('fee', d.fee), { err: er.fee, help: 'Counts as spending' })}</div>
      <small>If your statement only shows one payment amount, put it all under Principal unless the lender tells you the interest part.</small>${notes}`;
  } else if (d.type === 'borrow') {
    if (!state.debts.length) return dlgShell('Add a transaction', `${types}<p>Add the debt first, choosing “I am receiving this money now”.</p>`, '<button type="button" class="btn primary" data-act="add-item" data-kind="debt">Add a debt</button>');
    body = `${amount('Amount received')}${date}<div class="grid2">${fld('Borrowed from', sel('debtId', state.debts.filter((x) => !x.archived || x.id === d.debtId).map((x) => [x.id, x.lender]), d.debtId), { err: er.debtId })}${acct('Received in', er.accountId)}</div>${notes}`;
  } else {
    if (!state.receivables.length) return dlgShell('Add a transaction', `${types}<p>First add the person who owes you, under Assets and Accounts.</p>`, '<button type="button" class="btn primary" data-act="add-item" data-kind="receivable">Add someone who owes me</button>');
    body = `${amount()}${date}<div class="grid2">${fld('Person', sel('receivableId', state.receivables.filter((x) => !x.archived || x.id === d.receivableId).map((x) => [x.id, x.person]), d.receivableId), { err: er.receivableId })}${acct(d.type === 'lend' ? 'Paid from' : 'Received in', er.accountId)}</div>${notes}`;
  }
  const foot = `${g.id ? '<button type="button" class="btn danger left" data-act="delete-entry">Delete</button>' : ''}${g.id ? '' : '<button class="btn" type="submit" name="again" value="1" data-again>Save and add another</button>'}${saveBtn()}`;
  return dlgShell(g.id ? 'Edit transaction' : 'Add a transaction', types + body, foot);
}
function entryDialogSubmit(g, again) {
  const errors = {};
  const e = draftToEntry(g.draft, errors);
  const r = g.id ? updateEntryDry(g.id, e) : addEntryDry(e);
  g.errors = { ...r.errors, ...errors }; g.warnings = r.warnings || [];
  if (Object.keys(g.errors).length) { g.warned = false; return false; }
  if (g.warnings.length && !g.warned) { g.warned = true; return false; }
  if (g.id) updateEntry(state, g.id, e, today()); else addEntry(state, e, today());
  if (again) { dlg = { kind: 'entry', errors: {}, warnings: [], draft: newEntryDraft({ type: g.draft.type, date: g.draft.date, source: g.draft.source, accountId: g.draft.accountId, categoryId: g.draft.categoryId, debtId: g.draft.debtId, receivableId: g.draft.receivableId }), flash: 'Saved.' }; commit(); renderDlg(); const f = $('[data-autofocus]', dlgEl()); if (f) f.focus(); return 'stay'; }
  return true;
}
// validate without changing data
function addEntryDry(e) { const copy = { ...state, entries: [...state.entries] }; return addEntry(copy, e, today()); }
function updateEntryDry(id, e) { const copy = { ...state, entries: [...state.entries] }; return updateEntry(copy, id, e, today()); }

// ---------- item dialogs ----------
const ITEM_TITLES = { account: 'account', asset: 'asset', debt: 'debt', receivable: 'person who owes me' };
function itemDraft(kind, it) {
  const m = (n) => (n == null ? '' : moneyToDecimal(n, D()));
  const start = today();
  if (!it) return { how: 'existing', name: '', lender: '', person: '', type: { account: 'bank', asset: 'investment', debt: 'credit_card' }[kind] || '', amount: '', openingDate: start, accountId: defaultAccount(), interestRate: '', monthlyPayment: '', dueDay: '', dueDate: '', notes: '', archived: false };
  return { ...it, how: 'existing', amount: m(kind === 'asset' ? it.openingValue : it.openingBalance), interestRate: it.interestRate ?? '', monthlyPayment: m(it.monthlyPayment), dueDay: it.dueDay ?? '', dueDate: it.dueDate || '', accountId: defaultAccount() };
}
function itemDialogView(g) {
  const d = g.draft, er = g.errors, k = g.itemKind, editing = !!g.id;
  const isNow = !editing && d.how === 'now';
  const amountErr = er.amount || er.openingBalance || er.openingValue;
  const notes = fld('Notes (optional)', inp('notes', d.notes, 'type="text" maxlength="1000"'));
  const archive = editing ? `<label class="check"><input type="checkbox" name="archived" ${d.archived ? 'checked' : ''}><span>Hide from pickers (closed). It still counts toward totals while it has a balance.</span></label>` : '';
  let body = '';
  if (k === 'account') {
    body = `${fld('Name', inp('name', d.name, 'type="text" data-autofocus placeholder="e.g. Everyday account"'), { err: er.name })}
      ${fld('Type', sel('type', Object.entries(ACCOUNT_TYPES), d.type), { err: er.type })}
      <div class="grid2">${fld('Balance when you start tracking it', moneyInp('amount', d.amount), { err: amountErr })}${fld('Balance as of', dateInp('openingDate', d.openingDate), { err: er.openingDate })}</div>
      <small>This is money you already have, so it is not counted as income. From this date on, the balance is worked out from your transactions.</small>${notes}${archive}`;
  } else if (k === 'asset') {
    body = `<div class="notice"><small><b>Do not add cash, bank or savings accounts here.</b> Those go under Accounts. Adding them twice would count the same money twice.</small></div>
      ${fld('Name', inp('name', d.name, 'type="text" data-autofocus placeholder="e.g. Index fund"'), { err: er.name })}
      ${fld('Type', sel('type', Object.entries(ASSET_TYPES), d.type), { err: er.type })}
      <div class="grid2">${fld(editing ? 'First recorded value' : 'Estimated value now', moneyInp('amount', d.amount), { err: amountErr })}${fld('Value as of', dateInp('openingDate', d.openingDate), { err: er.openingDate })}</div>
      <small>You enter this value yourself. The app does not look up prices. Use “Update value” whenever you re-estimate it.</small>${notes}${archive}`;
  } else if (k === 'receivable') {
    const how = editing ? '' : `<div class="seg"><label><input type="radio" name="how" value="existing" ${!isNow ? 'checked' : ''} data-rerender>They already owe me</label><label><input type="radio" name="how" value="now" ${isNow ? 'checked' : ''} data-rerender>I am lending the money now</label></div>`;
    body = `${fld('Who owes you', inp('person', d.person, 'type="text" data-autofocus placeholder="e.g. Sam"'), { err: er.person })}${how}
      <div class="grid2">${fld(isNow ? 'Amount you are lending' : 'Amount they owe you', moneyInp('amount', d.amount), { err: amountErr })}${fld(isNow ? 'Date' : 'Owed as of', dateInp('openingDate', d.openingDate), { err: er.openingDate || er.date })}</div>
      ${isNow ? fld('Paid from', sel('accountId', acctOpts(), d.accountId), { err: er.accountId, help: 'The money leaves this account. It is not spending, because it is still yours.' }) : '<small>Already-owed money is added to your assets without touching your cash.</small>'}
      ${fld('Expected back by (optional)', inp('dueDate', d.dueDate, 'type="date"'), { err: er.dueDate })}${notes}${archive}`;
  } else {
    const how = editing ? '' : `<div class="seg"><label><input type="radio" name="how" value="existing" ${!isNow ? 'checked' : ''} data-rerender>I already owe this</label><label><input type="radio" name="how" value="now" ${isNow ? 'checked' : ''} data-rerender>I am receiving this money now</label></div>
      <small>${isNow ? 'The borrowed money is added to the account you choose and to your debt. It is not income.' : 'An existing debt is added to what you owe without changing your cash. For a credit card you owe nothing on yet, enter 0.'}</small>`;
    body = `${fld('Who you owe', inp('lender', d.lender, 'type="text" data-autofocus placeholder="e.g. Harbour Bank card"'), { err: er.lender })}
      ${fld('Type', sel('type', Object.entries(DEBT_TYPES), d.type), { err: er.type })}${how}
      <div class="grid2">${fld(isNow ? 'Amount borrowed' : (editing ? 'Balance when first recorded' : 'Outstanding balance'), moneyInp('amount', d.amount), { err: amountErr })}${fld(isNow ? 'Date received' : 'Balance as of', dateInp('openingDate', d.openingDate), { err: er.openingDate || er.date })}</div>
      ${isNow ? fld('Received in', sel('accountId', acctOpts(), d.accountId), { err: er.accountId }) : ''}
      <div class="grid2">${fld('Interest rate, % per year (optional)', inp('interestRate', d.interestRate, 'type="text" inputmode="decimal" placeholder="e.g. 18.5"'), { err: er.interestRate, help: 'For your reference. Interest is not added automatically.' })}${fld('Required monthly payment (optional)', moneyInp('monthlyPayment', d.monthlyPayment), { err: er.monthlyPayment, help: 'Used for the debt-to-income ratio.' })}</div>
      <div class="grid2">${fld('Payment due each month on day (optional)', inp('dueDay', d.dueDay, 'type="number" min="1" max="31" inputmode="numeric" placeholder="1–31"'), { err: er.dueDay })}${fld('Or one due date (optional)', inp('dueDate', d.dueDate, 'type="date"'), { err: er.dueDate })}</div>${notes}${archive}`;
  }
  if (isNow && !state.accounts.length) body += '<p class="err">Add an account first so the money has somewhere to go.</p>';
  const foot = `${editing ? '<button type="button" class="btn danger left" data-act="delete-item">Delete</button>' : ''}${saveBtn()}`;
  return dlgShell(`${editing ? 'Edit' : 'Add'} ${ITEM_TITLES[k]}`, body, foot);
}
function itemDialogSubmit(g) {
  const d = g.draft, k = g.itemKind, errors = {};
  const isNow = !g.id && d.how === 'now';
  const amount = pm(d, 'amount', errors, { negative: k === 'account' });
  const raw = { id: g.id, notes: d.notes, archived: !!d.archived, openingDate: d.openingDate };
  if (k === 'account') Object.assign(raw, { name: d.name, type: d.type, openingBalance: amount });
  if (k === 'asset') Object.assign(raw, { name: d.name, type: d.type, openingValue: amount });
  if (k === 'receivable') Object.assign(raw, { person: d.person, openingBalance: isNow ? 0 : amount, dueDate: d.dueDate || null });
  if (k === 'debt') {
    let rate = null;
    if (String(d.interestRate).trim() !== '') { rate = Number(String(d.interestRate).replace(',', '.')); if (!Number.isFinite(rate)) { rate = null; errors.interestRate = 'Enter a number such as 18.5.'; } }
    const day = String(d.dueDay).trim() === '' ? null : Number(d.dueDay);
    Object.assign(raw, { lender: d.lender, type: d.type, openingBalance: isNow ? 0 : amount, interestRate: rate, monthlyPayment: pm(d, 'monthlyPayment', errors, { optional: 'null' }), dueDay: day, dueDate: d.dueDate || null });
  }
  if (isNow && amount === 0) errors.amount = 'Enter an amount greater than 0.';
  const trial = JSON.parse(JSON.stringify(state));
  let r = saveItem(trial, k, raw, today());
  let merged = { ...r.errors, ...errors };
  let entry = null;
  if (r.ok && isNow && !Object.keys(errors).length) {
    entry = k === 'debt' ? { type: 'borrow', date: d.openingDate, amount, debtId: r.item.id, accountId: d.accountId } : { type: 'lend', date: d.openingDate, amount, receivableId: r.item.id, accountId: d.accountId };
    const er = addEntry(trial, entry, today());
    merged = { ...merged, ...er.errors };
  }
  g.errors = merged; g.warnings = r.warnings || [];
  if (Object.keys(merged).length) { g.warned = false; return false; }
  if (g.warnings.length && !g.warned) { g.warned = true; return false; }
  state = trial; // both the item and its first entry were applied together
  return true;
}

function valuationView(g) {
  const a = getAsset(state, g.id), d = g.draft;
  return dlgShell(`Update value of ${esc(a.name)}`, `<div class="grid2">${fld('Estimated value', moneyInp('value', d.value, 'data-autofocus'), { err: g.errors.value })}${fld('Value as of', dateInp('date', d.date), { err: g.errors.date })}</div><small>A change in value changes your net worth. It is not income and does not touch your cash.</small>`, saveBtn('Save value'));
}
function valuationSubmit(g) {
  const errors = {}; const value = pm(g.draft, 'value', errors);
  const trial = JSON.parse(JSON.stringify(state));
  const r = addValuation(trial, g.id, g.draft.date, value, today());
  g.errors = { ...r.errors, ...errors };
  if (Object.keys(g.errors).length) return false;
  state = trial; return true;
}

function categoryView(g) {
  const d = g.draft, c = g.id ? getCategory(state, g.id) : null;
  const subs = c ? `<h3>Subcategories</h3><div class="ledger">${c.subs.map((s) => `<div><span class="t">${esc(s.name)}</span><span class="row"><button type="button" class="btn small" data-act="rename-sub" data-id="${esc(s.id)}">Rename</button><button type="button" class="btn small danger" data-act="delete-sub" data-id="${esc(s.id)}">Delete</button></span></div>`).join('') || '<p class="empty">None yet.</p>'}</div>
    <div class="row"><div class="grow">${inp('newSub', d.newSub || '', 'type="text" placeholder="New subcategory" aria-label="New subcategory"')}</div><button type="button" class="btn" data-act="add-sub">Add</button></div>` : '';
  const body = `${fld('Name', inp('name', d.name, 'type="text" data-autofocus'), { err: g.errors.name })}
    ${c ? '' : fld('Used for', sel('kind', [['expense', 'Spending'], ['income', 'Income']], d.kind))}
    ${(c ? c.kind : d.kind) === 'expense' ? `<label class="check"><input type="checkbox" name="transport" ${d.transport ? 'checked' : ''}><span>Ask for “from” and “to” places (for travel)</span></label>` : ''}
    ${c && !c.system ? `<label class="check"><input type="checkbox" name="archived" ${d.archived ? 'checked' : ''}><span>Hide from the category list (past transactions keep it)</span></label>` : ''}${subs}`;
  return dlgShell(c ? 'Edit category' : 'Add category', body, `${c && !c.system ? '<button type="button" class="btn danger left" data-act="delete-category">Delete</button>' : ''}${saveBtn()}`);
}
function categorySubmit(g) {
  const d = g.draft;
  const r = saveCategory(state, g.id ? { id: g.id, name: d.name, transport: !!d.transport, archived: !!d.archived } : { name: d.name, kind: d.kind, transport: !!d.transport });
  g.errors = r.errors; return r.ok;
}

function restoreView(g) {
  const body = `<p>Choose a backup file made by this app, or paste its text. The file is checked completely before anything is replaced.</p>
    ${fld('Backup file', '<input id="f_file" type="file" accept=".json,application/json" data-file>')}
    ${fld('Or paste backup text', `<textarea id="f_text" name="text" rows="4" spellcheck="false">${esc(g.draft.text || '')}</textarea>`)}
    ${g.problems ? `<div class="notice bad"><div><b>This backup was not restored.</b><ul class="plain">${g.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div></div>` : ''}`;
  return dlgShell('Restore from backup', body, '<button class="btn primary" type="submit">Check backup</button>');
}
async function restoreSubmit(g) {
  const r = parseBackup(g.draft.text || '');
  if (!r.ok) { g.problems = r.errors; return false; }
  const s = r.summary;
  const cur = state ? `<p>Your current data (${state.entries.length} transactions) will be <b>replaced</b>. A safety copy of it is kept on this device until the next restore.</p>` : '';
  const ok = await confirmBox({ title: 'Replace data with this backup?', yes: 'Replace my data', body: `<ul class="plain"><li>Saved on ${esc(String(r.exportedAt).slice(0, 10))}${r.demo ? ' — <b>this is demo data</b>' : ''}</li><li>${s.entries} transactions${s.firstEntry ? `, ${fmtDate(s.firstEntry)} to ${fmtDate(s.lastEntry)}` : ''}</li><li>${s.accounts} accounts, ${s.assets} other assets, ${s.debts} debts, ${s.receivables} people who owe you</li><li>Currency ${esc(s.currency)}</li></ul>${cur}` });
  if (!ok) return 'stay';
  if (state) store.save('safety', state);
  state = r.state; state.settings.demo = mode === 'demo'; symCache = {};
  return true;
}

const DIALOGS = {
  entry: { view: entryDialogView, submit: entryDialogSubmit },
  item: { view: itemDialogView, submit: itemDialogSubmit },
  valuation: { view: valuationView, submit: valuationSubmit },
  category: { view: categoryView, submit: categorySubmit },
  restore: { view: restoreView, submit: restoreSubmit },
};

// ---------- charts ----------
const charts = new Map();
function lineChart(id, pts) {
  if (!pts.length) return '<p class="empty">Nothing to chart yet.</p>';
  const W = 720, H = 250, L = 46, R = 96, T = 12, B = 26;
  const series = [['netWorth', 'Net worth', 'var(--s1)'], ['assets', 'Assets', 'var(--s3)'], ['liabilities', 'Liabilities', 'var(--s2)']];
  const vals = pts.flatMap((p) => series.map(([k]) => p[k]));
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals); if (hi === lo) hi = lo + 10 ** D();
  const rough = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= rough);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const x = (i) => (pts.length === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const ticks = []; for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);
  const grid = ticks.map((t) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text x="${L - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${esc(compact(t))}</text>`).join('');
  // end labels, nudged apart so they never overlap
  const ends = series.map(([k, name, color]) => ({ name, color, y: y(pts[pts.length - 1][k]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i += 1) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  const lines = series.map(([k, , color]) => `${pts.length > 1 ? `<polyline class="ln" stroke="${color}" points="${pts.map((p, i) => `${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ')}"/>` : ''}<circle cx="${x(pts.length - 1).toFixed(1)}" cy="${y(pts[pts.length - 1][k]).toFixed(1)}" r="4" fill="${color}" stroke="var(--surface)" stroke-width="2"/>`).join('');
  const labels = ends.map((e) => `<text class="lbl" x="${W - R + 10}" y="${(e.y + 4).toFixed(1)}">${e.name}</text>`).join('');
  const xl = [0, pts.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : 'end'}">${esc(fmtDate(pts[i].date))}</text>`).join('');
  charts.set(id, { pts, x, W, L, R });
  return `<div class="chart" data-chart="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Net worth, assets and liabilities over time">${grid}${lines}${labels}${xl}<line class="grid cross" x1="0" x2="0" y1="${T}" y2="${H - B}" style="display:none;stroke:var(--muted)"/></svg><div class="tip"></div></div>
    <div class="legend">${series.map(([, n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')}</div>
    <details><summary>Show these figures as a table</summary><div class="table"><table><tr><th>Date</th><th class="num">Assets</th><th class="num">Liabilities</th><th class="num">Net worth</th></tr>${pts.map((p) => `<tr><td>${fmtDate(p.date)}</td><td class="num">${plain(p.assets)}</td><td class="num">${plain(p.liabilities)}</td><td class="num">${plain(p.netWorth)}</td></tr>`).join('')}</table></div></details>`;
}
function chartHover(ev) {
  const box = ev.target.closest && ev.target.closest('[data-chart]'); if (!box) return;
  const c = charts.get(box.dataset.chart); if (!c) return;
  const rect = $('svg', box).getBoundingClientRect();
  const px = ((ev.clientX - rect.left) / rect.width) * c.W;
  let best = 0; c.pts.forEach((p, i) => { if (Math.abs(c.x(i) - px) < Math.abs(c.x(best) - px)) best = i; });
  const p = c.pts[best], cross = $('.cross', box), tip = $('.tip', box);
  cross.style.display = ''; cross.setAttribute('x1', c.x(best)); cross.setAttribute('x2', c.x(best));
  tip.innerHTML = `<b>${fmtDate(p.date)}</b><div><span>Net worth</span><span class="num">${plain(p.netWorth)}</span></div><div><span>Assets</span><span class="num">${plain(p.assets)}</span></div><div><span>Liabilities</span><span class="num">${plain(p.liabilities)}</span></div>`;
  tip.style.display = 'block';
  const left = (c.x(best) / c.W) * rect.width;
  tip.style.left = `${Math.max(0, Math.min(rect.width - 180, left + (left > rect.width / 2 ? -190 : 12)))}px`;
}
function chartLeave(ev) { const box = ev.target.closest && ev.target.closest('[data-chart]'); if (!box) return; $('.tip', box).style.display = 'none'; $('.cross', box).style.display = 'none'; }
const bars = (rows, cls = '') => { const max = Math.max(1, ...rows.map((r) => r.value)); return rows.map((r) => `<div class="barrow"><span>${esc(r.label)}</span><div class="track"><div class="bar ${cls}" style="width:${Math.max(0, (r.value / max) * 100).toFixed(1)}%"></div></div>${M(r.value)}</div>`).join(''); };

// ---------- screens ----------
function notices() {
  const out = [];
  if (mode === 'demo') out.push('<div class="notice demo"><span>Demo data. Nothing here is your real money, and your real data is untouched.</span><button class="btn small" data-act="exit-demo">Exit demo</button></div>');
  if (!storageWorks) out.push('<div class="notice bad"><span><b>This browser is not letting the app save.</b> Anything you enter will be lost when you close this page. Check that private browsing is off, or copy a backup from Settings before leaving.</span></div>');
  if (saveError) out.push(`<div class="notice bad"><span><b>Your last change was not saved</b> (${esc(saveError)}). Make a backup from Settings now.</span></div>`);
  return out.join('');
}
function ratioCard(r, warnAt) {
  const over = r.value != null && warnAt != null && r.value > warnAt;
  return `<div class="card"><h3>${r.name}</h3><div class="row"><b class="num" style="font-size:24px">${pctText(r.value)}</b>${over ? `<span class="pill warn">above your ${warnAt}% level</span>` : ''}</div>
    ${r.reason ? `<p>${esc(r.reason)}</p>` : `<p class="muted">${esc(r.meaning)}</p>`}
    <details><summary>How this is calculated</summary><div class="formula">${esc(r.formula)}</div>
    <div class="ledger">${r.inputs.map(([l, v]) => `<div><span>${esc(l)}</span>${v == null ? '<span class="muted">not entered</span>' : M(v)}</div>`).join('')}</div>
    ${r.value != null ? `<div class="formula">${esc(plain(r.inputs[0][1]))} ÷ ${esc(plain(r.inputs[1][1]))} × 100 = ${pctText(r.value)}</div>` : ''}
    ${(r.notes || []).map((n) => `<small>${esc(n)}</small>`).join('')}
    <small>${r.reason ? esc(r.meaning) + ' ' : ''}There is no single level that is safe for everyone, so the app shows no built-in limit. You can set your own warning level in Settings.</small></details></div>`;
}
function home() {
  const t = today(), r = ratios(state, t), p = r.position;
  const month = spendingReport(state, monthStart(t), t);
  const up = upcomingPayments(state, t);
  const stale = staleAssets(state, t);
  const start = trackingStart(state);
  const series = netWorthSeries(state, start, t);
  const empty = !state.accounts.length && !state.assets.length && !state.debts.length && !state.receivables.length;
  const lastB = state.settings.lastBackupAt;
  const backupDue = mode === 'real' && state.entries.length > 0 && (!lastB || daysBetween(lastB.slice(0, 10), t) > 30);
  return `<div class="head"><div><h1>Dashboard</h1><p>${fmtDate(t)} · tracking since ${fmtDate(start)}</p></div></div>
    ${empty ? `<div class="card"><h2>Start with what you have today</h2><p>Add each place you keep money, then anything you owe. Balances you enter now are your starting point. They are not counted as income or spending.</p><div class="row"><button class="btn primary" data-act="add-item" data-kind="account">Add an account or cash</button><button class="btn" data-act="add-item" data-kind="debt">Add a debt</button><button class="btn" data-act="add-item" data-kind="asset">Add an investment or other asset</button></div></div>` : ''}
    <div class="card hero"><h3>Net worth</h3><div class="big">${esc(money(p.netWorth))}</div>
      <div class="eq"><span>Total assets <b>${esc(money(p.totalAssets))}</b></span><span>− Total liabilities <b>${esc(money(p.totalLiabilities))}</b></span></div>
      <details><summary>What is included</summary><div class="ledger"><div><span>Cash, bank and savings</span>${M(p.accountsPositive)}</div><div><span>Investments and other assets (your estimates)</span>${M(p.manualAssets)}</div><div><span>Money other people owe you</span>${M(p.receivables)}</div>${p.overpaidDebts ? `<div><span>Overpaid debts (owed back to you)</span>${M(p.overpaidDebts)}</div>` : ''}<div class="total"><span>Total assets</span>${M(p.totalAssets)}</div><div><span>Debts</span>${M(p.debts)}</div>${p.overdrafts + p.otherNegative ? `<div><span>Overdrawn accounts</span>${M(p.overdrafts + p.otherNegative)}</div>` : ''}<div class="total"><span>Total liabilities</span>${M(p.totalLiabilities)}</div></div></details></div>
    ${stale.length ? `<div class="notice warn"><span>${stale.length} asset value${stale.length > 1 ? 's are' : ' is'} more than ${state.settings.staleDays} days old (${esc(stale.map((s) => s.asset.name).join(', '))}). Net worth uses the old figure${stale.length > 1 ? 's' : ''}.</span><a class="btn small" href="#accounts">Update</a></div>` : ''}
    <div class="cards">
      <div class="card tile"><h3>Available cash and bank</h3><b>${esc(money(p.cash))}</b><small>${state.accounts.length} account${state.accounts.length === 1 ? '' : 's'}${p.overdrafts ? ', after overdrafts' : ''}</small></div>
      <div class="card tile"><h3>Income this month</h3><b class="in">${esc(money(month.income))}</b><small>Recorded take-home, ${fmtMonth(t.slice(0, 7))}</small></div>
      <div class="card tile"><h3>Spending this month</h3><b class="out">${esc(money(month.spending))}</b><small>${month.onCredit ? `${esc(money(month.onCredit))} of it on credit` : 'Purchases, interest and fees'}</small></div>
    </div>
    <div class="two">${ratioCard(r.dta, state.settings.warnDebtToAssets)}${ratioCard(r.dti, state.settings.warnDebtToIncome)}</div>
    <div class="card"><h2>Upcoming debt payments</h2>${up.length ? `<div class="ledger">${up.map((u) => `<div><span class="t"><b>${esc(u.debt.lender)}</b><small>${u.due ? `due ${fmtDate(u.due)}${u.overdue ? '' : u.daysAway === 0 ? ' (today)' : ` (in ${u.daysAway} day${u.daysAway === 1 ? '' : 's'})`}` : 'no due date set'} · you owe ${esc(money(u.balance))} · paid this month ${esc(money(u.paidThisMonth))}</small></span><span class="amt">${u.amount ? M(u.amount) : '<small>no amount set</small>'}${u.overdue ? '<small><span class="pill bad">past due date</span></small>' : ''}</span></div>`).join('')}</div>` : '<p class="empty">No debts with a monthly payment or due date.</p>'}</div>
    <div class="card"><h2>Net worth since you started tracking</h2><small>History begins on ${fmtDate(start)}. Nothing is estimated for earlier dates.</small>${lineChart('home', series)}</div>
    ${backupDue ? `<div class="notice"><span>${lastB ? `Your last backup was ${daysBetween(lastB.slice(0, 10), t)} days ago.` : 'You have not made a backup yet.'} Your data exists only in this browser.</span><a class="btn small" href="#setup">Back up</a></div>` : ''}`;
}

function txFiltered() {
  const f = ui.tx, t = today();
  let from = '', to = '';
  if (f.range === 'this') { from = monthStart(t); to = monthEnd(t); }
  if (f.range === 'last') { from = monthStart(addMonths(t, -1)); to = monthEnd(from); }
  if (f.range === 'custom') { from = f.from; to = f.to; }
  const q = f.q.trim().toLowerCase();
  return state.entries.filter((e) => {
    if (f.type && e.type !== f.type) return false;
    if (from && e.date < from) return false;
    if (to && e.date > to) return false;
    if (f.cat && !(e.categoryId === f.cat || (f.cat === INTEREST_CAT && e.type === 'repayment' && e.interest + e.fee > 0))) return false;
    if (f.acct) { const [kind, id] = f.acct.split(':'); if (!entriesFor({ entries: [e] }, kind, id).length) return false; }
    if (q) { const d = describe(e); const hay = `${d.title} ${d.sub} ${e.notes || ''} ${e.origin || ''} ${e.destination || ''} ${moneyToDecimal(entryTotal(e), D())} ${ENTRY_TYPES[e.type]}`.toLowerCase(); if (!q.split(/\s+/).every((w) => hay.includes(w))) return false; }
    return true;
  }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
function txList() {
  const list = txFiltered();
  if (!list.length) return `<p class="empty">${state.entries.length ? 'No transactions match these filters.' : 'No transactions yet. Use “Add transaction” to record your first one.'}</p>`;
  const spend = list.reduce((a, e) => a + expenseAmount(e), 0), inc = list.reduce((a, e) => a + (e.type === 'income' ? e.amount : 0), 0);
  let html = `<div class="row muted"><span>${list.length} shown</span><span>· spending ${M(spend)}</span><span>· income ${M(inc)}</span></div><div class="ledger">`;
  let day = '';
  for (const e of list.slice(0, 500)) { if (e.date !== day) { day = e.date; html += `<div class="day"><span>${fmtDate(day)}</span></div>`; } html += entryLine(e); }
  return html + `</div>${list.length > 500 ? '<p class="muted">Showing the newest 500. Narrow the filters to see older ones.</p>' : ''}`;
}
function transactions() {
  const f = ui.tx;
  const cats = [['', 'All categories'], ...state.categories.map((c) => [c.id, c.name])];
  const accts = [['', 'All accounts and debts'], ...refOpts([['Accounts', 'account', state.accounts, 'name'], ['Debts', 'debt', state.debts, 'lender'], ['Other assets', 'asset', state.assets, 'name'], ['People who owe me', 'receivable', state.receivables, 'person']], f.acct)];
  return `<div class="head"><div><h1>Transactions</h1><p>Everything you have recorded. Tap a line to change or delete it.</p></div><div class="row"><button class="btn" data-act="csv" data-scope="shown">Export shown as CSV</button><button class="btn primary" data-act="add-entry">Add transaction</button></div></div>
    <div class="card"><input id="tx_q" type="search" placeholder="Search merchant, notes, place, amount…" value="${esc(f.q)}" data-tx="q" aria-label="Search transactions">
      <div class="cards" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${sel('tx_type', [['', 'All types'], ...Object.entries(ENTRY_TYPES)], f.type, 'data-tx="type" aria-label="Type"')}${sel('tx_cat', cats, f.cat, 'data-tx="cat" aria-label="Category"')}${sel('tx_acct', accts, f.acct, 'data-tx="acct" aria-label="Account or debt"')}${sel('tx_range', [['all', 'All dates'], ['this', 'This month'], ['last', 'Last month'], ['custom', 'Custom dates']], f.range, 'data-tx="range" aria-label="Dates"')}</div>
      ${f.range === 'custom' ? `<div class="grid2">${fld('From', `<input id="tx_from" type="date" value="${esc(f.from)}" data-tx="from">`)}${fld('To', `<input id="tx_to" type="date" value="${esc(f.to)}" data-tx="to">`)}</div>` : ''}
      <div id="txlist">${txList()}</div></div>`;
}

function historyBlock(kind, id, label = 'History') {
  const list = entriesFor(state, kind, id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const key = `${kind}:${id}`;
  return `<details data-keep="${esc(key)}" ${ui.open[key] ? 'open' : ''}><summary>${label} (${list.length})</summary><div class="ledger">${list.slice(0, 100).map((e) => entryLine(e, true)).join('') || '<p class="empty">Nothing recorded yet.</p>'}</div></details>`;
}
function accounts() {
  const t = today(), p = position(state, t), b = p.balances;
  const acc = state.accounts.map((a) => { const v = b.account.get(a.id) ?? 0; return `<div><span class="t"><b>${esc(a.name)} ${a.archived ? '<span class="pill">hidden</span>' : ''}${v < 0 ? '<span class="pill bad">overdrawn</span>' : ''}</b><small>${ACCOUNT_TYPES[a.type]} · started at ${esc(money(a.openingBalance))} on ${fmtDate(a.openingDate)}</small>${historyBlock('account', a.id, 'Transactions')}</span><span class="amt">${M(v)}<small><button class="btn small" data-act="edit-item" data-kind="account" data-id="${esc(a.id)}">Edit</button></small></span></div>`; }).join('');
  const ast = state.assets.map((a) => {
    const v = b.asset.get(a.id) ?? 0, vd = assetValuationDate(a, t), old = daysBetween(vd, t) > state.settings.staleDays;
    const key = `val:${a.id}`;
    const hist = [{ date: a.openingDate, value: a.openingValue, first: true }, ...a.valuations].sort((x, y) => (x.date < y.date ? 1 : -1));
    return `<div><span class="t"><b>${esc(a.name)} ${old ? '<span class="pill warn">value may be outdated</span>' : ''}</b><small>${ASSET_TYPES[a.type]} · your estimate from ${fmtDate(vd)}${v !== (hist[0].value) ? ', plus money moved in or out since' : ''}</small>
      <details data-keep="${esc(key)}" ${ui.open[key] ? 'open' : ''}><summary>Value history (${hist.length})</summary><div class="ledger">${hist.map((h) => `<div><span>${fmtDate(h.date)}${h.first ? ' · first recorded' : ''}</span><span class="row">${M(h.value)}${h.first ? '' : `<button class="btn small danger" data-act="delete-valuation" data-asset="${esc(a.id)}" data-id="${esc(h.id)}">Remove</button>`}</span></div>`).join('')}</div></details>${historyBlock('asset', a.id, 'Money moved in or out')}</span>
      <span class="amt">${M(v)}<small class="row" style="justify-content:flex-end"><button class="btn small primary" data-act="value-asset" data-id="${esc(a.id)}">Update value</button><button class="btn small" data-act="edit-item" data-kind="asset" data-id="${esc(a.id)}">Edit</button></small></span></div>`;
  }).join('');
  const rec = state.receivables.map((r) => { const v = b.receivable.get(r.id) ?? 0; return `<div><span class="t"><b>${esc(r.person)} ${v === 0 ? '<span class="pill">settled</span>' : ''}</b><small>${r.dueDate ? `expected back by ${fmtDate(r.dueDate)}` : 'no date set'}${r.notes ? ' · ' + esc(r.notes) : ''}</small>${historyBlock('receivable', r.id)}</span><span class="amt">${M(v)}<small class="row" style="justify-content:flex-end"><button class="btn small primary" data-act="add-entry" data-type="collect" data-receivable="${esc(r.id)}">Got paid back</button><button class="btn small" data-act="add-entry" data-type="lend" data-receivable="${esc(r.id)}">Lend more</button><button class="btn small" data-act="edit-item" data-kind="receivable" data-id="${esc(r.id)}">Edit</button></small></span></div>`; }).join('');
  return `<div class="head"><div><h1>Assets and Accounts</h1><p>What you own. Each thing is listed in exactly one section so nothing is counted twice.</p></div><div class="num" style="font-size:20px;font-weight:650">${esc(money(p.totalAssets))}</div></div>
    <div class="card"><div class="row"><h2 class="grow">Cash, bank and savings</h2>${M(p.cash)}<button class="btn small" data-act="add-item" data-kind="account">Add account</button></div><small>Balances are calculated: starting balance plus everything you have recorded since.</small><div class="ledger">${acc || '<p class="empty">No accounts yet.</p>'}</div></div>
    <div class="card"><div class="row"><h2 class="grow">Investments and other assets</h2>${M(p.manualAssets)}<button class="btn small" data-act="add-item" data-kind="asset">Add asset</button></div><small>Values are your own estimates on the date shown. No live prices are used.</small><div class="ledger">${ast || '<p class="empty">Nothing here yet.</p>'}</div></div>
    <div class="card"><div class="row"><h2 class="grow">Money other people owe me</h2>${M(p.receivables)}<button class="btn small" data-act="add-item" data-kind="receivable">Add person</button></div><small>Kept separate from your cash. Money you owe to others is under <a href="#debts">Debts</a>.</small><div class="ledger">${rec || '<p class="empty">Nobody owes you money.</p>'}</div></div>`;
}

function debts() {
  const t = today(), p = position(state, t), dr = debtReport(state, trackingStart(state), t);
  const rows = dr.rows.map((r) => {
    const d = r.debt, v = p.balances.debt.get(d.id) ?? 0, due = upcomingPayments(state, t).find((u) => u.debt.id === d.id);
    return `<div><span class="t"><b>${esc(d.lender)} ${v === 0 ? '<span class="pill">paid off</span>' : ''}${v < 0 ? '<span class="pill warn">overpaid</span>' : ''}</b>
      <small>${DEBT_TYPES[d.type]}${d.interestRate != null ? ` · ${d.interestRate}% a year` : ''}${d.monthlyPayment ? ` · ${esc(money(d.monthlyPayment))} required each month` : ''}${due && due.due ? ` · next due ${fmtDate(due.due)}` : ''}${d.notes ? ' · ' + esc(d.notes) : ''}</small>
      ${r.progressPct != null ? `<div class="progress" role="img" aria-label="${r.progressPct}% of principal repaid"><i style="width:${r.progressPct}%"></i></div><small>${esc(money(r.everRepaid))} of ${esc(money(r.everOwed))} principal repaid (${r.progressPct}%) · interest and fees paid so far ${esc(money(r.interest + r.fees))}</small>` : ''}
      ${historyBlock('debt', d.id, 'Repayments and charges')}</span>
      <span class="amt">${M(v)}<small class="row" style="justify-content:flex-end"><button class="btn small primary" data-act="add-entry" data-type="repayment" data-debt="${esc(d.id)}">Record repayment</button><button class="btn small" data-act="add-entry" data-type="borrow" data-debt="${esc(d.id)}">Borrow more</button><button class="btn small" data-act="edit-item" data-kind="debt" data-id="${esc(d.id)}">Edit</button></small></span></div>`;
  }).join('');
  return `<div class="head"><div><h1>Debts</h1><p>Money <b>you owe</b> to others. Money others owe you is under <a href="#accounts">Assets and Accounts</a>.</p></div><div class="row"><span class="num" style="font-size:20px;font-weight:650">${esc(money(p.totalLiabilities))}</span><button class="btn primary" data-act="add-item" data-kind="debt">Add debt</button></div></div>
    <div class="card"><div class="ledger">${rows || '<p class="empty">No debts recorded.</p>'}</div>${p.overdrafts ? `<div class="notice warn"><span>Overdrawn accounts add ${esc(money(p.overdrafts))} to your liabilities.</span></div>` : ''}
    <small>To buy something with a credit card, add an Expense and choose the card under “Paid with”. Interest charged to a card is an Expense in “Interest &amp; fees” paid with the card.</small></div>`;
}

function reportRange() {
  const r = ui.report;
  if (r.mode === 'month') return [r.month + '-01', monthEnd(r.month + '-01')];
  return [r.from, r.to];
}
function reports() {
  const r = ui.report, t = today();
  let [from, to] = reportRange();
  const bad = !isDate(from) || !isDate(to) || from > to;
  const head = `<div class="head"><div><h1>Reports</h1><p>${bad ? 'Choose a valid date range.' : `${fmtDate(from)} to ${fmtDate(to)}`}</p></div></div>
    <div class="card"><div class="row"><div class="seg"><button data-act="rep-mode" data-mode="month" aria-pressed="${r.mode === 'month'}">Month</button><button data-act="rep-mode" data-mode="custom" aria-pressed="${r.mode === 'custom'}">Custom dates</button></div>
      ${r.mode === 'month' ? `<button class="btn small" data-act="rep-month" data-step="-1" aria-label="Previous month">‹ Earlier</button><b>${fmtMonth(r.month)}</b><button class="btn small" data-act="rep-month" data-step="1" aria-label="Next month" ${r.month >= t.slice(0, 7) ? 'disabled' : ''}>Later ›</button>` : `<div class="row">${`<input id="rep_from" type="date" value="${esc(r.from)}" data-rep="from" aria-label="From" style="width:auto">`}<span>to</span>${`<input id="rep_to" type="date" value="${esc(r.to)}" data-rep="to" aria-label="To" style="width:auto">`}</div>`}</div>
      <div class="seg">${[['overview', 'Summary'], ['spending', 'Spending'], ['cash', 'Cash movement'], ['debts', 'Debts'], ['worth', 'Net worth']].map(([k, l]) => `<button data-act="rep-tab" data-tab="${k}" aria-pressed="${r.tab === k}">${l}</button>`).join('')}</div></div>`;
  if (bad) return head;
  const sp = spendingReport(state, from, to);
  let body = '';
  if (r.tab === 'overview') {
    const obs = observations(state, from, to, t, money, fmtDate);
    const months = monthlyIncomeSpending(state, from, to);
    body = `<div class="card"><h2>What your records show</h2>${obs.map((o) => `<div class="obs ${o.tone}"><b>${esc(o.title)}</b><small>${esc(o.detail)}</small></div>`).join('')}<small>These lines are simple comparisons of the figures you entered. Each shows the numbers it used. They are not advice.</small></div>
      <div class="card"><h2>Income versus expenses</h2><div class="ledger"><div><span>Recorded income</span>${M(sp.income, 'in')}</div><div><span>Recorded spending</span>${M(sp.spending, 'out')}</div><div class="total"><span>${sp.net >= 0 ? 'Left over' : 'Shortfall'}</span>${M(sp.net)}</div></div>
      ${months.length > 1 ? `<h3>By month</h3>${months.map((m) => `<div><small>${fmtMonth(m.month)}</small>${bars([{ label: 'Income', value: m.income }], 'b3')}${bars([{ label: 'Spending', value: m.spending }], 'b2')}</div>`).join('')}` : `${bars([{ label: 'Income', value: sp.income }, { label: 'Spending', value: sp.spending }].slice(0, 1), 'b3')}${bars([{ label: 'Spending', value: sp.spending }], 'b2')}`}
      ${sp.incomeByCategory.length ? `<h3>Income by category</h3><div class="ledger">${sp.incomeByCategory.map((c) => `<div><span>${esc(c.name)}</span>${M(c.total)}</div>`).join('')}</div>` : ''}</div>`;
  } else if (r.tab === 'spending') {
    body = `<div class="card"><h2>Spending by category</h2><small>What you bought in this period, whether you paid straight away or put it on credit. For money actually leaving your accounts, see Cash movement.</small>
      ${sp.byCategory.length ? bars(sp.byCategory.map((c) => ({ label: c.name, value: c.total }))) : '<p class="empty">No spending recorded in this period.</p>'}
      ${sp.byCategory.map((c) => (c.subs.length > 1 || c.subs[0].subId ? `<details><summary>${esc(c.name)} in detail</summary><div class="ledger">${c.subs.map((s) => `<div><span>${esc(s.name)}</span>${M(s.total)}</div>`).join('')}</div></details>` : '')).join('')}
      <div class="ledger"><div><span>Paid from your accounts</span>${M(sp.paidFromAccounts)}</div><div><span>Put on credit (not yet paid for)</span>${M(sp.onCredit)}</div><div class="total"><span>Total spending</span>${M(sp.spending)}</div></div></div>
      <div class="card"><h2>Largest expenses</h2><div class="ledger">${sp.largest.slice(0, 10).map((x) => `<button class="line" data-act="edit-entry" data-id="${esc(x.entry.id)}"><span class="t"><b>${esc(x.label)}</b><small>${fmtDate(x.entry.date)} · ${esc(categoryLabel(state, x.categoryId, x.entry.subId))}</small></span>${M(x.amount, 'out')}</button>`).join('') || '<p class="empty">None.</p>'}</div></div>`;
  } else if (r.tab === 'cash') {
    const c = cashMovement(state, from, to);
    const line = (l, v, note = '') => (v ? `<div><span class="t">${l}${note ? `<small>${note}</small>` : ''}</span>${M(v)}</div>` : '');
    body = `<div class="card"><h2>Cash movement</h2><small>Money that actually entered or left your cash, bank and savings accounts. This is different from spending: paying a credit card bill moves cash but is not a new purchase, and a purchase on credit is spending but moves no cash yet.</small>
      <div class="ledger"><div><span>In your accounts at the start</span>${M(c.opening)}</div>${line('Accounts first recorded in this period', c.newAccountBalances, 'Starting balances, not income')}
      <div><span><h3>Money in</h3></span><span></span></div>${line('Income', c.in.income)}${line('Borrowed', c.in.borrowed, 'Not income')}${line('Paid back to you', c.in.collected, 'Not income')}${line('Taken out of investments and other assets', c.in.fromAssets)}<div class="total"><span>Total in</span>${M(c.totalIn)}</div>
      <div><span><h3>Money out</h3></span><span></span></div>${line('Purchases paid from accounts', c.out.purchases)}${line('Debt repaid: principal', c.out.debtPrincipal, 'Not spending')}${line('Debt repaid: interest', c.out.debtInterest, 'Spending')}${line('Debt repaid: fees', c.out.debtFees, 'Spending')}${line('Lent to others', c.out.lent, 'Not spending')}${line('Moved into investments and other assets', c.out.toAssets, 'Not spending')}<div class="total"><span>Total out</span>${M(c.totalOut)}</div>
      <div class="total"><span>In your accounts at the end</span>${M(c.closing)}</div></div>
      <small>${c.internalTransfers ? `${esc(money(c.internalTransfers))} moved between your own accounts and is left out because it nets to zero. ` : ''}${c.onCreditNotCash ? `${esc(money(c.onCreditNotCash))} of purchases went on credit and have not left your accounts.` : ''}</small>
      <div class="formula">${esc(plain(c.opening))}${c.newAccountBalances ? ' + ' + esc(plain(c.newAccountBalances)) : ''} + ${esc(plain(c.totalIn))} − ${esc(plain(c.totalOut))} = ${esc(plain(c.closing))} ${c.reconciles ? '✓' : '✗ does not add up — please report this'}</div></div>`;
  } else if (r.tab === 'debts') {
    const d = debtReport(state, from, to);
    body = `<div class="card"><h2>Debt balances and repayment progress</h2>${d.rows.length ? `<div class="table"><table><tr><th>Debt</th><th class="num">At start</th><th class="num">Borrowed or charged</th><th class="num">Principal repaid</th><th class="num">Interest and fees</th><th class="num">At end</th><th class="num">Repaid overall</th></tr>
      ${d.rows.map((x) => `<tr><td>${esc(x.debt.lender)}${x.isNew ? ' <span class="pill">first recorded</span>' : ''}</td><td class="num">${plain(x.start)}</td><td class="num">${plain(x.borrowed + x.charged)}</td><td class="num">${plain(x.principal)}</td><td class="num">${plain(x.interest + x.fees)}</td><td class="num">${plain(x.end)}</td><td class="num">${x.progressPct == null ? '—' : x.progressPct + '%'}</td></tr>`).join('')}
      <tr><th>Total</th><th class="num">${plain(d.start)}</th><th class="num">${plain(d.borrowed + d.charged)}</th><th class="num">${plain(d.principal)}</th><th class="num">${plain(d.interest + d.fees)}</th><th class="num">${plain(d.end)}</th><th></th></tr></table></div>
      <small>“Repaid overall” is principal repaid since tracking began ÷ everything owed on that debt since tracking began.</small>` : '<p class="empty">No debts recorded in this period.</p>'}</div>`;
  } else {
    const n = netWorthChange(state, from, to), end = to > t ? t : to;
    body = `<div class="card"><h2>Assets, liabilities and net worth</h2>${lineChart('rep', netWorthSeries(state, from, end))}</div>
      <div class="card"><h2>Why net worth changed</h2><div class="ledger"><div><span>Net worth at the start</span>${M(n.start.netWorth)}</div><div><span>+ Income</span>${M(n.income)}</div><div><span>− Spending</span>${M(n.spending)}</div><div><span class="t">± Changes in asset values<small>Your re-estimates. Not income.</small></span>${M(n.revaluation)}</div>${n.openingsAdded ? `<div><span class="t">± Opening balances first recorded<small>Money and debts you already had</small></span>${M(n.openingsAdded)}</div>` : ''}<div class="total"><span>Net worth at the end</span>${M(n.end.netWorth)}</div></div>
      <div class="ledger"><div><span>Total assets</span><span>${M(n.start.totalAssets)} → ${M(n.end.totalAssets)}</span></div><div><span>Total liabilities</span><span>${M(n.start.totalLiabilities)} → ${M(n.end.totalLiabilities)}</span></div></div>
      <small>Transfers, borrowing and repaying principal are missing from this list on purpose: they move money around without changing what you are worth.</small></div>`;
  }
  return head + body;
}

function setup() {
  const s = state.settings, t = today();
  const sameDigits = CURRENCIES.filter((c) => c[1] === s.digits).map((c) => [c[0], `${c[0]} — ${c[2]}`]);
  if (!sameDigits.some((c) => c[0] === s.currency)) sameDigits.unshift([s.currency, s.currency]);
  const m = (n) => (n == null ? '' : moneyToDecimal(n, D()));
  const catList = (kind) => state.categories.filter((c) => c.kind === kind).map((c) => `<div><span class="t"><b>${esc(c.name)} ${c.archived ? '<span class="pill">hidden</span>' : ''}${c.system ? '<span class="pill">built in</span>' : ''}</b><small>${esc(c.subs.map((x) => x.name).join(', ')) || 'no subcategories'} · used ${categoryUsage(state, c.id)} time${categoryUsage(state, c.id) === 1 ? '' : 's'}</small></span><button class="btn small" data-act="edit-category" data-id="${esc(c.id)}">Edit</button></div>`).join('');
  const safety = store.load('safety').state;
  return `<div class="head"><div><h1>Settings and Backup</h1></div></div>
    <div class="card"><h2>Where your data lives</h2>
      <ul class="plain"><li>Everything you enter is saved in this browser on this device (its “local storage”). Nothing is sent anywhere. The app makes no network requests.</li>
      <li><b>It does not sync.</b> Your phone and your computer each keep their own separate copy. Move data between them with a backup file.</li>
      <li><b>It is not encrypted or password-protected.</b> Anyone who can open this browser profile can read it, and a backup file is plain readable text. Protect the device with its own lock, and store backup files somewhere private.</li>
      <li>Clearing browsing data, private-browsing mode, or uninstalling the browser deletes it. That is why backups matter.</li>
      <li>${storageWorks ? (persisted ? 'This browser has agreed not to clear the data automatically.' : 'The browser may still clear stored data if the device runs very low on space.') : '<b class="err">Storage is not working in this browser right now.</b>'}</li></ul>
      ${embedded ? '<div class="notice warn"><span>You are using the app inside a preview frame. File downloads are blocked here and stored data is less dependable. Use “Copy” for backups, or open the standalone file for everyday use.</span></div>' : ''}</div>
    <div class="card"><h2>Backup and restore</h2><small>Last backup: ${s.lastBackupAt ? fmtDate(s.lastBackupAt.slice(0, 10)) : 'never'}. A full backup contains everything: accounts, debts, transactions, categories and settings.</small>
      <div class="row"><button class="btn primary" data-act="backup" data-how="file">Download full backup</button><button class="btn" data-act="backup" data-how="copy">Copy backup text</button><button class="btn" data-act="restore">Restore from backup…</button></div>
      <div class="row"><button class="btn" data-act="csv" data-scope="all" data-how="file">Download transactions as CSV</button><button class="btn" data-act="csv" data-scope="all" data-how="copy">Copy CSV</button></div>
      <small>CSV is for opening in a spreadsheet. It cannot be restored. Use the full backup for that.</small>
      ${safety ? `<div class="notice"><span>A safety copy from before your last restore is kept on this device (${safety.entries.length} transactions).</span><button class="btn small" data-act="undo-restore">Put it back</button></div>` : ''}<p id="flash" class="muted" role="status"></p></div>
    <form class="card" data-form="settings" novalidate><h2>Currency and income</h2>
      <div class="grid2 stack">${fld('Currency', sel('currency', sameDigits, s.currency), { help: 'This only changes the label. Amounts are not converted, so the list shows currencies with the same number of decimal places.' })}
      ${fld('Gross monthly income (before tax)', moneyInp('gross', m(s.grossMonthlyIncome)), { err: ui.setErr && ui.setErr.gross, help: 'Used only for the debt-to-income ratio. It is separate from the take-home pay you record as income.' })}</div>
      <h2>Assessment settings</h2>
      <div class="grid3">${fld('Flag asset values older than (days)', inp('staleDays', s.staleDays, 'type="number" min="1" max="3650" inputmode="numeric"'), { err: ui.setErr && ui.setErr.staleDays })}
      ${fld('Warn when debt-to-assets is above (%)', inp('warnDTA', s.warnDebtToAssets ?? '', 'type="number" min="0" step="0.1" inputmode="decimal" placeholder="off"'))}
      ${fld('Warn when debt-to-income is above (%)', inp('warnDTI', s.warnDebtToIncome ?? '', 'type="number" min="0" step="0.1" inputmode="decimal" placeholder="off"'))}</div>
      <small>Warning levels are off unless you set them. They are your own choice, not a standard: what is manageable depends on your income stability, interest rates, dependants and plans. Lenders use different limits from each other. A ratio under your level does not mean a debt is affordable.</small>
      <div class="row"><button class="btn primary" type="submit">Save settings</button></div></form>
    <div class="card"><div class="row"><h2 class="grow">Categories</h2><button class="btn small" data-act="add-category">Add category</button></div><h3>Spending</h3><div class="ledger">${catList('expense')}</div><h3>Income</h3><div class="ledger">${catList('income')}</div></div>
    <div class="card"><h2>Demo data</h2><p class="muted">A made-up set of accounts and four months of transactions, kept completely separate from your real data.</p><div class="row">${mode === 'demo' ? '<button class="btn primary" data-act="exit-demo">Exit demo</button><button class="btn" data-act="reset-demo">Reset demo data</button>' : '<button class="btn" data-act="enter-demo">Open demo data</button>'}</div></div>
    <div class="card"><h2>Check the calculations</h2><p class="muted">Runs the built-in worked example (10,000 in assets, 2,000 of debt, a 500 + 20 repayment, and a transfer) against the same code that calculates your figures. It does not touch your data.</p><div class="row"><button class="btn" data-act="self-check">Run self-check</button></div><div id="selfcheck"></div></div>
    <div class="card"><h2>Erase</h2><div class="row"><button class="btn danger" data-act="erase">Erase all ${mode === 'demo' ? 'demo' : 'my'} data on this device…</button></div></div>
    <small>Plain Money · tracking since ${fmtDate(trackingStart(state))} · ${t}</small>`;
}

function welcome() {
  let guess = 'USD';
  try { const region = (new Intl.Locale(navigator.language).maximize().region) || ''; guess = { HK: 'HKD', GB: 'GBP', CN: 'CNY', JP: 'JPY', KR: 'KRW', TW: 'TWD', SG: 'SGD', AU: 'AUD', NZ: 'NZD', CA: 'CAD', CH: 'CHF', IN: 'INR', MY: 'MYR', TH: 'THB', PH: 'PHP', VN: 'VND', ID: 'IDR', AE: 'AED', BR: 'BRL', MX: 'MXN', ZA: 'ZAR', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', IE: 'EUR', AT: 'EUR', BE: 'EUR', PT: 'EUR', FI: 'EUR' }[region] || 'USD'; } catch { /* default */ }
  const er = ui.setErr || {};
  return `<div class="setup"><div><h1>Plain Money</h1><p class="muted">See where your money goes, what you own, what you owe, and how that changes.</p></div>
    ${loadProblem ? `<div class="notice bad"><div><b>Your saved data could not be opened.</b> ${esc(loadProblem.error)} It has not been deleted. Restore a backup below, or copy the raw data to keep it safe.${loadProblem.raw ? `<textarea readonly rows="3" aria-label="Raw saved data">${esc(loadProblem.raw)}</textarea>` : ''}</div></div>` : ''}
    ${!storageWorks ? '<div class="notice bad"><span><b>This browser is blocking storage</b>, so nothing you enter can be kept after you close the page. Turn off private browsing or allow site data, then reload.</span></div>' : ''}
    <form class="card" data-form="welcome" novalidate><h2>Set up</h2>
      ${fld('Your currency', `<select id="f_currency" name="currency">${CURRENCIES.map((c) => `<option value="${c[0]}" ${c[0] === guess ? 'selected' : ''}>${c[0]} — ${esc(c[2])}</option>`).join('')}</select>`, { help: 'One currency for everything. Choose carefully: the number of decimal places cannot be changed later.' })}
      ${fld('Gross monthly income, before tax (optional)', '<input id="f_gross" name="gross" type="text" inputmode="decimal" autocomplete="off">', { err: er.gross, help: 'Only used for the debt-to-income ratio. You can add it later.' })}
      <button class="btn primary" type="submit">Start tracking</button></form>
    <div class="card"><h2>Before you start</h2><ul class="plain"><li>You type everything in yourself. There are no bank connections, accounts, ads or online services.</li><li>Your data is saved only in this browser on this device. It does not sync to your other devices.</li><li>It is stored as plain data, not encrypted. Browser data can be cleared, so make a backup file from Settings now and then.</li></ul>
      <div class="row"><button class="btn" data-act="enter-demo">Look around with demo data</button><button class="btn" data-act="restore">Restore from a backup</button></div></div></div>`;
}

// ---------- render ----------
function render() {
  const app = $('#app');
  if (!state) { app.style.display = 'block'; app.innerHTML = welcome(); return; }
  app.style.display = '';
  const nav = (cls) => `<nav class="${cls}" aria-label="Main">${cls === 'side' ? `<div class="brand">Plain Money<span>${esc(state.settings.currency)} · ${mode === 'demo' ? 'DEMO' : 'on this device'}</span></div>` : ''}${SCREENS.map(([k, label, icon]) => `<a href="#${k}" ${ui.screen === k ? 'aria-current="page"' : ''} title="${FULL_TITLE[k]}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${cls === 'side' ? FULL_TITLE[k] : label}</span></a>`).join('')}${cls === 'side' ? '<button class="btn primary addbtn" data-act="add-entry">+ Add transaction</button>' : ''}</nav>`;
  const screens = { home, transactions, accounts, debts, reports, setup };
  const keep = document.activeElement && document.activeElement.id;
  app.innerHTML = `${nav('side')}<main id="main">${notices()}${screens[ui.screen]()}</main>${nav('bottom')}<button class="btn primary fab" data-act="add-entry" aria-label="Add transaction">+ Add</button>`;
  if (keep) { const el = document.getElementById(keep); if (el && el.focus) { el.focus(); if (el.setSelectionRange && el.type === 'search') { const n = el.value.length; el.setSelectionRange(n, n); } } }
}
function route() {
  let h = ''; try { h = (location.hash || '').slice(1); } catch { /* ignore */ }
  ui.screen = SCREENS.some((s) => s[0] === h) ? h : 'home';
  render(); window.scrollTo(0, 0);
}
function flash(msg) { const el = $('#flash'); if (el) el.textContent = msg; }

// ---------- export helpers ----------
function download(name, text, mime) {
  try { const url = URL.createObjectURL(new Blob([text], { type: mime })); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); return true; } catch { return false; }
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch { return false; }
  }
}
async function deliver(how, name, text, mime, what) {
  if (how === 'copy') { flash((await copyText(text)) ? `${what} copied. Paste it into a note or file and keep it somewhere safe.` : 'Copying was blocked by the browser. Use the download button instead.'); return; }
  const ok = download(name, text, mime);
  flash(ok ? `${what} saved as ${name}${embedded ? '. If no file appeared, this preview blocks downloads: use Copy instead.' : '.'}` : 'The download was blocked. Use Copy instead.');
}

// ---------- actions ----------
const ACT = {
  'close-dlg': () => closeDlg(),
  'confirm-yes': () => confirmDone(true),
  'confirm-no': () => confirmDone(false),
  'add-entry': (b) => {
    const preset = {};
    if (b.dataset.type) preset.type = b.dataset.type;
    if (b.dataset.debt) preset.debtId = b.dataset.debt;
    if (b.dataset.receivable) preset.receivableId = b.dataset.receivable;
    openDlg({ kind: 'entry', draft: newEntryDraft(preset) });
  },
  'edit-entry': (b) => { const e = state.entries.find((x) => x.id === b.dataset.id); if (e) openDlg({ kind: 'entry', id: e.id, draft: entryToDraft(e) }); },
  'delete-entry': async () => {
    const id = dlg.id, e = state.entries.find((x) => x.id === id), d = describe(e);
    if (!(await confirmBox({ title: 'Delete this transaction?', body: `<p>${esc(d.title)} · ${fmtDate(e.date)} · ${esc(money(entryTotal(e)))}</p><p>Balances and reports will be recalculated as if it never happened.</p>` }))) return;
    deleteEntry(state, id); closeDlg(); commit();
  },
  'add-item': (b) => openDlg({ kind: 'item', itemKind: b.dataset.kind, draft: itemDraft(b.dataset.kind) }),
  'edit-item': (b) => { const k = b.dataset.kind; const it = { account: getAccount, asset: getAsset, debt: getDebt, receivable: getReceivable }[k](state, b.dataset.id); if (it) openDlg({ kind: 'item', itemKind: k, id: it.id, draft: itemDraft(k, it) }); },
  'delete-item': async () => {
    const k = dlg.itemKind, id = dlg.id, n = entriesFor(state, k, id).length;
    const name = nameOf(state, k, id);
    if (!(await confirmBox({ title: `Delete “${name}”?`, body: `<p>${n ? `This also deletes the <b>${n} transaction${n > 1 ? 's' : ''}</b> recorded against it, including the other side of any transfers. Past reports will change.` : 'Nothing is recorded against it.'}</p><p>${n ? 'To keep the history, tick “Hide from pickers” instead.' : ''}</p>`, yes: n ? `Delete it and ${n} transaction${n > 1 ? 's' : ''}` : 'Delete' }))) return;
    deleteItem(state, k, id); closeDlg(); commit();
  },
  'value-asset': (b) => { const a = getAsset(state, b.dataset.id); const cur = position(state, today()).balances.asset.get(a.id) ?? 0; openDlg({ kind: 'valuation', id: a.id, draft: { value: moneyToDecimal(cur, D()), date: today() } }); },
  'delete-valuation': async (b) => { if (await confirmBox({ title: 'Remove this recorded value?', body: '<p>Net worth history will be recalculated without it.</p>', yes: 'Remove' })) { deleteValuation(state, b.dataset.asset, b.dataset.id); commit(); } },
  'add-category': () => openDlg({ kind: 'category', draft: { name: '', kind: 'expense', transport: false } }),
  'edit-category': (b) => { const c = getCategory(state, b.dataset.id); openDlg({ kind: 'category', id: c.id, draft: { name: c.name, transport: !!c.transport, archived: !!c.archived, newSub: '' } }); },
  'delete-category': async () => { const r = deleteCategory(state, dlg.id); if (!r.ok) { dlg.errors = r.errors; renderDlg(); return; } closeDlg(); commit(); },
  'add-sub': () => { readDraft(); const r = saveSubcategory(state, dlg.id, { name: dlg.draft.newSub }); dlg.errors = r.ok ? {} : { _: r.errors.name }; if (r.ok) { dlg.draft.newSub = ''; store.save(mode, state); } renderDlg(); },
  'rename-sub': (b) => { readDraft(); const c = getCategory(state, dlg.id), s = c.subs.find((x) => x.id === b.dataset.id); const name = dlg.draft.newSub; if (!String(name || '').trim()) { dlg.errors = { _: `Type the new name for “${s.name}” in the box below, then press Rename again.` }; renderDlg(); return; } const r = saveSubcategory(state, dlg.id, { id: s.id, name }); dlg.errors = r.ok ? {} : { _: r.errors.name }; if (r.ok) { dlg.draft.newSub = ''; store.save(mode, state); } renderDlg(); },
  'delete-sub': (b) => { readDraft(); const r = deleteSubcategory(state, dlg.id, b.dataset.id); dlg.errors = r.ok ? {} : { _: r.errors.name }; if (r.ok) store.save(mode, state); renderDlg(); },
  backup: async (b) => {
    const now = new Date().toISOString();
    state.settings.lastBackupAt = now; const r = store.save(mode, state); saveError = r.ok ? null : r.error;
    await deliver(b.dataset.how, `plain-money-backup-${today()}${mode === 'demo' ? '-DEMO' : ''}.json`, exportBackup(state, now), 'application/json', 'Backup');
  },
  csv: async (b) => {
    const list = b.dataset.scope === 'shown' ? txFiltered() : state.entries;
    const text = toCSV(state, list);
    if (b.dataset.scope === 'shown') { if (!download(`plain-money-transactions-${today()}.csv`, text, 'text/csv') || embedded) await copyText(text); return; }
    await deliver(b.dataset.how, `plain-money-transactions-${today()}.csv`, text, 'text/csv', 'CSV');
  },
  restore: () => openDlg({ kind: 'restore', draft: { text: '' } }),
  'undo-restore': async () => {
    const s = store.load('safety').state; if (!s) return;
    if (!(await confirmBox({ title: 'Put the safety copy back?', body: `<p>This replaces what you see now with the ${s.entries.length} transactions you had before your last restore.</p>`, yes: 'Replace', danger: true }))) return;
    state = s; store.remove('safety'); symCache = {}; commit();
  },
  'enter-demo': () => {
    mode = 'demo'; store.setMode('demo');
    const existing = store.load('demo').state;
    const real = store.load('real').state;
    state = existing || demoState(today(), real ? real.settings.currency : 'USD', real ? real.settings.digits : 2);
    symCache = {}; ui.screen = 'home'; try { location.hash = 'home'; } catch { /* ignore */ }
    commit();
  },
  'reset-demo': async () => { if (!(await confirmBox({ title: 'Reset the demo data?', body: '<p>Any changes you made to the demo are discarded. Your real data is not affected.</p>', yes: 'Reset demo' }))) return; state = demoState(today(), state.settings.currency, state.settings.digits); commit(); },
  'exit-demo': () => { mode = 'real'; store.setMode('real'); symCache = {}; loadSlot(); ui.screen = 'home'; try { location.hash = 'home'; } catch { /* ignore */ } render(); },
  erase: async () => {
    const what = mode === 'demo' ? 'the demo data' : 'all your data';
    if (!(await confirmBox({ title: `Erase ${what}?`, body: `<p>This permanently removes ${state.entries.length} transactions, ${state.accounts.length} accounts, ${state.debts.length} debts and everything else from this browser, including the restore safety copy. <b>It cannot be undone.</b></p><p>Download a backup first if you might want it back.</p>`, yes: 'Erase everything' }))) return;
    store.remove(mode); if (mode === 'real') store.remove('safety');
    if (mode === 'demo') { ACT['exit-demo'](); return; }
    state = null; render();
  },
  'self-check': () => { const r = selfCheck(); $('#selfcheck').innerHTML = `<div class="notice ${r.pass ? '' : 'bad'}"><b>${r.pass ? 'All checks passed.' : 'A check failed. Please do not rely on the figures.'}</b></div><div class="ledger">${r.checks.map((c) => `<div><span>${c.pass ? '✓' : '✗'} ${esc(c.name)}</span><span class="num">${esc(String(c.got))}</span></div>`).join('')}</div>`; },
  'rep-mode': (b) => { ui.report.mode = b.dataset.mode; render(); },
  'rep-month': (b) => { ui.report.month = addMonths(ui.report.month + '-01', Number(b.dataset.step)).slice(0, 7); render(); },
  'rep-tab': (b) => { ui.report.tab = b.dataset.tab; render(); },
};

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-act]');
  if (b && ACT[b.dataset.act]) { if (b.tagName !== 'A') ev.preventDefault(); ACT[b.dataset.act](b); return; }
  const again = ev.target.closest('[data-again]'); if (again && dlg) dlg.again = true;
});
document.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = ev.target, kind = form.dataset.form;
  if (kind === 'dlg' && dlg) {
    readDraft();
    const again = !!dlg.again; dlg.again = false;
    const g = dlg;
    const res = await DIALOGS[g.kind].submit(g, again);
    if (res === 'stay') return;
    if (res) { closeDlg(); commit(); } else if (dlg === g) { renderDlg(); const bad = $('.f.bad input, .f.bad select', dlgEl()); if (bad) bad.focus(); }
  } else if (kind === 'welcome') {
    const cur = CURRENCIES.find((c) => c[0] === form.currency.value) || CURRENCIES[1];
    const t = String(form.gross.value).trim(); let gross = null;
    if (t) { const r = parseMoney(t, cur[1]); if (!r.ok || r.value < 0) { ui.setErr = { gross: r.error || 'Enter 0 or more.' }; render(); return; } gross = r.value; }
    ui.setErr = null; mode = 'real'; store.setMode('real'); loadProblem = null;
    state = newState({ currency: cur[0], digits: cur[1], trackingStart: today(), grossMonthlyIncome: gross });
    commit();
  } else if (kind === 'settings') {
    const s = state.settings, errs = {};
    const g = String(form.gross.value).trim(); let gross = null;
    if (g) { const r = parseMoney(g, D()); if (!r.ok || r.value < 0) errs.gross = r.error || 'Enter 0 or more.'; else gross = r.value; }
    const stale = Number(form.staleDays.value);
    if (!(Number.isInteger(stale) && stale >= 1 && stale <= 3650)) errs.staleDays = 'Enter a whole number of days from 1 to 3650.';
    const lvl = (v) => { const n = Number(v); return String(v).trim() === '' || !Number.isFinite(n) || n < 0 ? null : n; };
    ui.setErr = Object.keys(errs).length ? errs : null;
    if (!ui.setErr) { s.currency = form.currency.value; s.grossMonthlyIncome = gross; s.staleDays = stale; s.warnDebtToAssets = lvl(form.warnDTA.value); s.warnDebtToIncome = lvl(form.warnDTI.value); symCache = {}; }
    commit(); if (!ui.setErr) flash('Settings saved.');
  }
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.rerender !== undefined && dlg) { readDraft(); dlg.errors = {}; dlg.warnings = []; dlg.warned = false; renderDlg(); return; }
  if (el.dataset.file !== undefined && el.files && el.files[0]) { const rd = new FileReader(); rd.onload = () => { if (dlg) { dlg.draft.text = String(rd.result); dlg.problems = null; renderDlg(); } }; rd.readAsText(el.files[0]); return; }
  if (el.dataset.tx && el.dataset.tx !== 'q') { ui.tx[el.dataset.tx] = el.value; render(); return; }
  if (el.dataset.rep) { ui.report[el.dataset.rep] = el.value; render(); }
});
document.addEventListener('input', (ev) => { if (ev.target.dataset.tx === 'q') { ui.tx.q = ev.target.value; const box = $('#txlist'); if (box) box.innerHTML = txList(); } });
document.addEventListener('toggle', (ev) => { const k = ev.target.dataset && ev.target.dataset.keep; if (k) ui.open[k] = ev.target.open; }, true);
document.addEventListener('pointermove', chartHover);
document.addEventListener('pointerdown', chartHover);
document.addEventListener('pointerleave', chartLeave, true);
document.addEventListener('cancel', (ev) => { if (ev.target.id === 'dlg') dlg = null; if (ev.target.id === 'confirm') { if (confirmResolve) confirmResolve(false); confirmResolve = null; } }, true);
window.addEventListener('hashchange', route);

loadSlot();
route();
