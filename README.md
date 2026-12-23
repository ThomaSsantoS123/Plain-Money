# Plain Money

A local-only personal finance tracker: spending, assets, debts, net worth and how they change.
No server, no accounts, no dependencies, no network requests.

## Run it

- **Easiest:** open `dist/plain-money.html` in a browser. That single file is the whole app.
- **On your phone:** `npm start` on a computer, then open `http://<computer-ip>:5173` from the phone on the same Wi-Fi,
  or put `dist/plain-money.html` on any static host you control. Each browser keeps its own data; move it with a backup file.
- **Rebuild after editing `src/`:** `npm run build` (Node 18+).

## Check it

- `npm test` — 24 tests of the accounting core (`tests/core.test.mjs`), including the acceptance example
  (10,000 assets / 2,000 debt → repay 500 + 20 → 9,480 / 1,500 / 7,980; outflow 520, expense 20) and transfers.
- `node tests/browser/ui.check.mjs` — optional end-to-end run in Chrome via Playwright: setup, entry, edit, delete,
  reload persistence, backup, erase, restore, demo isolation, and "zero network requests".
- In the app: Settings → "Run self-check" runs the acceptance example against the live code.

## How it is built

| File | Role |
|---|---|
| `src/core.js` | All accounting. Pure functions, no DOM. This is what the tests cover. |
| `src/app.js` | Screens, forms, charts. Calls the core; holds no money logic. |
| `src/styles.css`, `src/index.template.html` | Look and page shell. |
| `build.mjs` | Inlines everything into one HTML file with a Content-Security-Policy that blocks all network access. |

**Stack:** plain HTML, CSS and JavaScript. Nothing to install, update or audit, and it will still open in ten years.

### Data model

One JSON document in the browser's `localStorage`:

- `settings` — currency, decimal places, gross monthly income, optional warning levels.
- `categories` — editable, with subcategories.
- `accounts` — cash, bank, savings: opening balance + opening date.
- `assets` — investments, property, other: values you enter, each with a date.
- `receivables` — money other people owe you.
- `debts` — money you owe: opening balance, rate, monthly payment, due day/date.
- `entries` — the ledger. Seven types: expense, income, transfer, repayment, borrow, lend, collect.

**No balance is ever stored.** Every figure is recomputed from opening balances plus entries, so an edit or
delete cannot leave a stale total. One function, `effects(entry)`, defines what each entry type does to
accounts and debts; `expenseAmount` / `incomeAmount` define what counts as spending and income.

Money is an integer number of minor units (cents). Typed amounts are parsed as text, never as floats.

### Accounting rules, and where they live

| Rule | In the code |
|---|---|
| Opening balances are not income or spending | they are fields on items, not entries |
| Transfers are not income or spending | `transfer` has no expense/income amount |
| Borrowing raises cash and debt equally | `borrow` → account +, debt + |
| Credit purchase = spending now, debt up, no cash | `expense` with `source.kind = 'debt'` |
| Paying the card is not spending again | `repayment.principal` is not an expense |
| Interest and fees are spending | `expenseAmount(repayment) = interest + fee` |
| Valuation changes move net worth only | `assets[].valuations`, reported as "changes in asset values" |
| Overdrawn account = liability | `position()` splits by sign |

## Storage and privacy

Data stays in this browser. It is **not encrypted** and does **not sync**. Clearing site data deletes it.
Use Settings → Download full backup regularly. Restore validates the whole file before replacing anything
and keeps a safety copy of what it replaced.

## Not in this version

- Refunds (record as "Other income → Refunds"; they do not reduce a category's spending).
- Writing off or forgiving a debt or a loan to someone (edit the opening balance as a workaround).
- Automatic interest, recurring transactions, budgets, future-dated entries.
- Multiple currencies; changing the number of decimal places after setup.
- Sync, encryption, passwords, bank import.
