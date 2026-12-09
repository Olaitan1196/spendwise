// calculatorModule.js
// Pure functions: they only do maths. They do not save or change anything.

export const WINDOW_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// ---------- Date helpers ----------

// Turn "2026-12-25" into a date at midnight, in the user's time zone.
function parseDate(text) {
  const [year, month, day] = String(text).slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

// Move a date forward by some months. If the day does not exist
// (like the 31st in a short month), use the last day of that month.
function addMonths(date, months) {
  const first = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(date.getDate(), daysInMonth));
}

function roundMoney(number) {
  return Math.round(number * 100) / 100;
}

// ---------- Turning a rule into dates ----------

// Give back every date a rule happens on, from "from" to "to" (both included).
export function getOccurrences(item, from, to) {
  const start = parseDate(item.startDate);
  const end = item.endDate ? parseDate(item.endDate) : null;
  const last = end && end < to ? end : to;
  const dates = [];

  if (start > last) return dates;

  if (item.frequency === "once") {
    if (start >= from) dates.push(start);
    return dates;
  }

  if (item.frequency === "daily") {
    // If the rule started before "from", jump to the first day inside the window.
    const skip = start < from ? Math.round((from - start) / MS_PER_DAY) : 0;
    for (let date = addDays(start, skip); date <= last; date = addDays(date, 1)) {
      dates.push(date);
    }
    return dates;
  }

  if (item.frequency === "weekly") {
    let weeks = 0;
    if (start < from) {
      const days = Math.round((from - start) / MS_PER_DAY);
      weeks = Math.ceil(days / 7);
    }
    for (let date = addDays(start, weeks * 7); date <= last; date = addDays(date, 7)) {
      dates.push(date);
    }
    return dates;
  }

  // monthly or yearly
  const step = item.frequency === "monthly" ? 1 : 12;
  const monthsGap =
    (from.getFullYear() - start.getFullYear()) * 12 + (from.getMonth() - start.getMonth());
  let count = Math.max(0, Math.floor(monthsGap / step) - 1);

  while (true) {
    const date = addMonths(start, count * step);
    if (date > last) break;
    if (date >= from) dates.push(date);
    count++;
  }
  return dates;
}

// ---------- Money maths ----------

// "rates" tells us what 1 unit of another money is worth in the main money.
// Example: { EUR: 1700 } means 1 EUR = 1700 in the main money.
// Same currency = 1. No rate found = null.
function getRate(currency, baseCurrency, rates) {
  if (currency === baseCurrency) return 1;
  const rate = rates[currency];
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

// ---------- Dated money movements ----------
// One move = { date, kind, id, name, amount }.
// amount is in the main money: + means money in, - means money out.

// Moves for plain rules (incomes and bills): one move for every date the rule happens.
function ruleMoves(items, kind, sign, from, to, baseCurrency, rates, skipped) {
  const moves = [];
  for (const item of items) {
    const dates = getOccurrences(item, from, to);
    if (dates.length === 0) continue;

    const rate = getRate(item.currency, baseCurrency, rates);
    if (rate === null) {
      // We cannot change this money yet. Do not count it, but remember it.
      skipped.push({ id: item.id, name: item.name, currency: item.currency });
      continue;
    }
    for (const date of dates) {
      moves.push({ date, kind, id: item.id, name: item.name, amount: sign * item.amount * rate });
    }
  }
  return moves;
}

// Moves for loans. Payments from the "paid as of" date on are counted off
// the amount left, and the loan stops when the amount left reaches zero.
function loanMoves(loans, from, to, baseCurrency, rates, skipped) {
  const moves = [];
  for (const loan of loans) {
    let left = loan.totalOwed - loan.amountPaid;
    if (left <= 0) continue;

    const since = loan.paidAsOf ? parseDate(loan.paidAsOf) : from;
    const found = [];
    for (const date of getOccurrences(loan, since, to)) {
      if (left <= 0) break;
      const payment = Math.min(loan.amount, left);
      left = roundMoney(left - payment);
      if (date >= from) found.push({ date, payment });
    }
    if (found.length === 0) continue;

    const rate = getRate(loan.currency, baseCurrency, rates);
    if (rate === null) {
      skipped.push({ id: loan.id, name: loan.name, currency: loan.currency });
      continue;
    }
    for (const { date, payment } of found) {
      moves.push({ date, kind: "loan", id: loan.id, name: loan.name, amount: -payment * rate });
    }
  }
  return moves;
}

// Moves for installment plans. Same idea: the plan stops when no payments are left.
function installmentMoves(plans, from, to, baseCurrency, rates, skipped) {
  const moves = [];
  for (const plan of plans) {
    let left = plan.totalPayments - plan.paymentsDone;
    if (left <= 0) continue;

    const since = plan.paidAsOf ? parseDate(plan.paidAsOf) : from;
    const found = [];
    for (const date of getOccurrences(plan, since, to)) {
      if (left <= 0) break;
      left -= 1;
      if (date >= from) found.push(date);
    }
    if (found.length === 0) continue;

    const rate = getRate(plan.currency, baseCurrency, rates);
    if (rate === null) {
      skipped.push({ id: plan.id, name: plan.name, currency: plan.currency });
      continue;
    }
    for (const date of found) {
      moves.push({ date, kind: "installment", id: plan.id, name: plan.name, amount: -plan.amount * rate });
    }
  }
  return moves;
}

// Moves for events: one move on the event date, if it is inside the window.
function eventMoves(events, from, to, baseCurrency, rates, skipped) {
  const moves = [];
  for (const event of events) {
    const date = parseDate(event.date);
    if (date < from || date > to) continue;

    const rate = getRate(event.currency, baseCurrency, rates);
    if (rate === null) {
      skipped.push({ id: event.id, name: event.name, currency: event.currency });
      continue;
    }
    moves.push({ date, kind: "event", id: event.id, name: event.name, amount: -event.amount * rate });
  }
  return moves;
}

// Every dated money move from "from" to "to" (both included), oldest first.
// Money in a currency with no rate is not counted. It is added to "skipped".
// Card 3 (the projection) will use this same list.
export function getMovements(state, from, to, rates = {}, skipped = []) {
  const base = state.settings.baseCurrency;
  const moves = [
    ...ruleMoves(state.incomes || [], "income", 1, from, to, base, rates, skipped),
    ...ruleMoves(state.obligations || [], "bill", -1, from, to, base, rates, skipped),
    ...eventMoves(state.events || [], from, to, base, rates, skipped),
    ...loanMoves(state.loans || [], from, to, base, rates, skipped),
    ...installmentMoves(state.installments || [], from, to, base, rates, skipped),
  ];
  return moves.sort((a, b) => a.date - b.date);
}

// Add up the money of some kinds of moves (always a positive number).
function totalOf(moves, kinds) {
  return moves
    .filter((move) => kinds.includes(move.kind))
    .reduce((sum, move) => sum + Math.abs(move.amount), 0);
}

// How much to set aside each week for an event, in the event's own money.
// Weeks are counted up to the event date. There is always at least 1 week.
export function getWeeklySaving(event, now = new Date()) {
  const days = Math.round((parseDate(event.date) - startOfDay(now)) / MS_PER_DAY);
  if (days < 0) return 0;
  const weeks = Math.max(1, Math.ceil(days / 7));
  return roundMoney(event.amount / weeks);
}

// How much of a loan is still owed today, in the loan's own money.
// Payments from the "paid as of" date up to yesterday count as paid.
export function getLoanLeft(loan, now = new Date()) {
  const today = startOfDay(now);
  const left = loan.totalOwed - loan.amountPaid;
  if (left <= 0) return 0;

  const since = loan.paidAsOf ? parseDate(loan.paidAsOf) : today;
  const paid = getOccurrences(loan, since, addDays(today, -1)).length * loan.amount;
  return Math.max(0, roundMoney(left - paid));
}

// How many installment payments are still left today.
// Payments from the "paid as of" date up to yesterday count as paid.
export function getPaymentsLeft(plan, now = new Date()) {
  const today = startOfDay(now);
  const left = plan.totalPayments - plan.paymentsDone;
  if (left <= 0) return 0;

  const since = plan.paidAsOf ? parseDate(plan.paidAsOf) : today;
  const paid = getOccurrences(plan, since, addDays(today, -1)).length;
  return Math.max(0, left - paid);
}

// Add up the expenses made since the balance date, up to today.
function sumExpenses(expenses, balanceDate, today, baseCurrency, rates, skipped) {
  const since = balanceDate ? parseDate(balanceDate) : today;
  let total = 0;
  for (const expense of expenses) {
    const date = parseDate(expense.date);
    if (date < since || date > today) continue;

    const rate = getRate(expense.currency, baseCurrency, rates);
    if (rate === null) {
      skipped.push({ id: expense.id, name: expense.name, currency: expense.currency });
      continue;
    }
    total += expense.amount * rate;
  }
  return total;
}

// ---------- Forward projection (Card 3) ----------

export const PROJECTION_DAYS = 365;

// Turn a date into "YYYY-MM-DD", in the user's time zone.
function dateText(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// Join some days into one group (a week or a month).
function makeGroup(days) {
  let income = 0;
  let outgoing = 0;
  let lowest = days[0].balance;

  for (const day of days) {
    for (const move of day.moves) {
      if (move.amount > 0) income += move.amount;
      else outgoing -= move.amount;
    }
    if (day.balance < lowest) lowest = day.balance;
  }

  return {
    start: days[0].date,
    end: days[days.length - 1].date,
    endBalance: days[days.length - 1].balance,
    lowest: roundMoney(lowest),
    income: roundMoney(income),
    outgoing: roundMoney(outgoing),
  };
}

// The balance for every day ahead, then grouped into weeks and months.
// Only saved items are used. No spending is guessed.
// The balance of a day is the balance at the END of that day.
// options.now      = a date to use as "today" (useful for testing)
// options.rates    = exchange rates
// options.days     = how many days ahead (default 365)
// options.holidays = { "2026-12-25": ["Christmas Day"] }
export function projectBalance(state, options = {}) {
  const rates = options.rates || {};
  const holidays = options.holidays || {};
  const dayCount = options.days || PROJECTION_DAYS;
  const today = startOfDay(options.now || new Date());
  const lastDay = addDays(today, dayCount - 1);
  const baseCurrency = state.settings.baseCurrency;
  const skipped = [];

  // Start with the balance, minus what was spent since the balance date.
  const spent = sumExpenses(
    state.expenses || [],
    state.settings.balanceDate,
    today,
    baseCurrency,
    rates,
    skipped
  );
  const startBalance = (Number(state.settings.currentBalance) || 0) - spent;

  // Put every move under its day.
  const movesByDay = {};
  for (const move of getMovements(state, today, lastDay, rates, skipped)) {
    const key = dateText(move.date);
    if (!movesByDay[key]) movesByDay[key] = [];
    movesByDay[key].push(move);
  }

  // Walk through the days one by one.
  const days = [];
  let balance = startBalance;
  for (let i = 0; i < dayCount; i++) {
    const key = dateText(addDays(today, i));
    const todaysMoves = movesByDay[key] || [];
    for (const move of todaysMoves) balance += move.amount;

    days.push({
      date: key,
      moves: todaysMoves.map((move) => ({
        kind: move.kind,
        id: move.id,
        name: move.name,
        amount: roundMoney(move.amount),
      })),
      balance: roundMoney(balance),
      holidays: holidays[key] || [],
    });
  }

  // Weeks: blocks of 7 days, starting today. The last block can be shorter.
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(makeGroup(days.slice(i, i + 7)));
  }

  // Months: calendar months. The first and last month can be partial.
  const months = [];
  let current = [];
  for (const day of days) {
    if (current.length > 0 && day.date.slice(0, 7) !== current[0].date.slice(0, 7)) {
      months.push(makeGroup(current));
      current = [];
    }
    current.push(day);
  }
  if (current.length > 0) months.push(makeGroup(current));

  return {
    startDate: dateText(today),
    baseCurrency,
    startBalance: roundMoney(startBalance),
    days,
    weeks,
    months,
    skipped,
  };
}

// The main function. Give it the saved data. It gives back the numbers.
// options.now   = a date to use as "today" (useful for testing)
// options.rates = exchange rates (we will fill this in Week 6)
export function calculateSafeSpending(state, options = {}) {
  const rates = options.rates || {};
  const today = startOfDay(options.now || new Date());
  const lastDay = addDays(today, WINDOW_DAYS - 1);
  const baseCurrency = state.settings.baseCurrency;
  const skipped = [];

  const balance = Number(state.settings.currentBalance) || 0;
  const moves = getMovements(state, today, lastDay, rates, skipped);
  const inflow = totalOf(moves, ["income"]);
  const liabilities = totalOf(moves, ["bill", "event", "loan", "installment"]);
  const breakdown = {
    inflow: roundMoney(inflow),
    bills: roundMoney(totalOf(moves, ["bill"])),
    debts: roundMoney(totalOf(moves, ["loan", "installment"])),
    events: roundMoney(totalOf(moves, ["event"])),
  };
  const spent = sumExpenses(
    state.expenses || [],
    state.settings.balanceDate,
    today,
    baseCurrency,
    rates,
    skipped
  );

  const available = balance + inflow - liabilities - spent;
  const daily = available / WINDOW_DAYS;

  return {
    windowDays: WINDOW_DAYS,
    baseCurrency,
    balance: roundMoney(balance),
    inflow: roundMoney(inflow),
    liabilities: roundMoney(liabilities),
    spent: roundMoney(spent),
    netCashFlow: roundMoney(inflow - liabilities),
    breakdown: { ...breakdown, spent: roundMoney(spent) },
    available: roundMoney(available),
    daily: roundMoney(daily),
    weekly: roundMoney(daily * 7),
    shortfall: available < 0,
    skipped,
  };
}

// ---------- Spending pace and status (Card 2) ----------

export const PACE_DAYS = 7;
// "Be careful" starts when the pace is this share of the safe daily amount.
export const WARN_RATIO = 0.8;

// How much the user spends each day, from the last PACE_DAYS days (today included).
// We always divide by PACE_DAYS, so one big shop does not look like a daily habit.
export function calculateSpendingPace(state, options = {}) {
  const rates = options.rates || {};
  const today = startOfDay(options.now || new Date());
  const since = addDays(today, -(PACE_DAYS - 1));

  const recent = sumExpenses(
    state.expenses || [],
    dateText(since),
    today,
    state.settings.baseCurrency,
    rates,
    []
  );

  return {
    days: PACE_DAYS,
    recent: roundMoney(recent),
    daily: roundMoney(recent / PACE_DAYS),
  };
}

// Give back "ok", "warn" or "danger".
// summary comes from calculateSafeSpending. pace comes from calculateSpendingPace.
export function getSpendingStatus(summary, pace) {
  if (summary.shortfall) return "danger";
  if (pace.daily > summary.daily) return "danger";
  if (pace.daily >= summary.daily * WARN_RATIO) return "warn";
  return "ok";
}