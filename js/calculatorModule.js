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

// Add up all the money for a list of rules inside the window.
function sumItems(items, from, to, baseCurrency, rates, skipped) {
  let total = 0;
  for (const item of items) {
    const times = getOccurrences(item, from, to).length;
    if (times === 0) continue;

    const rate = getRate(item.currency, baseCurrency, rates);
    if (rate === null) {
      // We cannot change this money yet. Do not count it, but remember it.
      skipped.push({ id: item.id, name: item.name, currency: item.currency });
      continue;
    }
    total += item.amount * rate * times;
  }
  return total;
}

// Add up the loan payments that fall inside the window.
// Payments from the "paid as of" date on are counted off the amount left,
// and the loan stops when the amount left reaches zero.
function sumLoans(loans, from, to, baseCurrency, rates, skipped) {
  let total = 0;
  for (const loan of loans) {
    let left = loan.totalOwed - loan.amountPaid;
    if (left <= 0) continue;

    const since = loan.paidAsOf ? parseDate(loan.paidAsOf) : from;
    let inWindow = 0;

    for (const date of getOccurrences(loan, since, to)) {
      if (left <= 0) break;
      const payment = Math.min(loan.amount, left);
      left = roundMoney(left - payment);
      if (date >= from) inWindow += payment;
    }

    if (inWindow === 0) continue;

    const rate = getRate(loan.currency, baseCurrency, rates);
    if (rate === null) {
      skipped.push({ id: loan.id, name: loan.name, currency: loan.currency });
      continue;
    }
    total += inWindow * rate;
  }
  return total;
}

// Add up the installment payments that fall inside the window.
// Payments from the "paid as of" date on are counted off the payments left,
// and the plan stops when no payments are left.
function sumInstallments(plans, from, to, baseCurrency, rates, skipped) {
  let total = 0;
  for (const plan of plans) {
    let left = plan.totalPayments - plan.paymentsDone;
    if (left <= 0) continue;

    const since = plan.paidAsOf ? parseDate(plan.paidAsOf) : from;
    let inWindow = 0;

    for (const date of getOccurrences(plan, since, to)) {
      if (left <= 0) break;
      left -= 1;
      if (date >= from) inWindow += plan.amount;
    }

    if (inWindow === 0) continue;

    const rate = getRate(plan.currency, baseCurrency, rates);
    if (rate === null) {
      skipped.push({ id: plan.id, name: plan.name, currency: plan.currency });
      continue;
    }
    total += inWindow * rate;
  }
  return total;
}

// Add up the events that fall inside the window.
function sumEvents(events, from, to, baseCurrency, rates, skipped) {
  let total = 0;
  for (const event of events) {
    const date = parseDate(event.date);
    if (date < from || date > to) continue;

    const rate = getRate(event.currency, baseCurrency, rates);
    if (rate === null) {
      skipped.push({ id: event.id, name: event.name, currency: event.currency });
      continue;
    }
    total += event.amount * rate;
  }
  return total;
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
  const inflow = sumItems(state.incomes, today, lastDay, baseCurrency, rates, skipped);
  const bills = sumItems(state.obligations, today, lastDay, baseCurrency, rates, skipped);
  const eventCosts = sumEvents(state.events || [], today, lastDay, baseCurrency, rates, skipped);
  const loanCosts = sumLoans(state.loans || [], today, lastDay, baseCurrency, rates, skipped);
  const installmentCosts = sumInstallments(
    state.installments || [],
    today,
    lastDay,
    baseCurrency,
    rates,
    skipped
  );
  const liabilities = bills + eventCosts + loanCosts + installmentCosts;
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
    available: roundMoney(available),
    daily: roundMoney(daily),
    weekly: roundMoney(daily * 7),
    shortfall: available < 0,
    skipped,
  };
}