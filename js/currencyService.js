// currencyService.js
// Gets exchange rates from Frankfurter and keeps them in LocalStorage.
// It does not draw anything on the screen.

// ---------- Small helper pieces (at the top) ----------

const RATES_URL = "https://api.frankfurter.dev/v2/rates";
const CACHE_KEY = "spendwise_rates_v1";
const CACHE_HOURS = 24;
const OLD_RATE_DAYS = 7;
const TIMEOUT_MS = 8000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ITEM_LISTS = ["incomes", "obligations", "expenses", "events", "loans", "installments"];

// Read the saved rates. Give back null if there is nothing good saved.
function readCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (saved && typeof saved.base === "string" && saved.rates && typeof saved.rates === "object") {
      return saved;
    }
  } catch (error) {
    // Bad or missing data. We act as if nothing was saved.
  }
  return null;
}

function saveCache(cache) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch (error) {
    // Storage is full or blocked. The app still works without a cache.
  }
}

// How many days old is a rate date like "2026-12-08"?
function getRateAgeDays(dateText, now) {
  const [year, month, day] = String(dateText).split("-").map(Number);
  const rateDay = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((today - rateDay) / DAY_MS);
}

// Ask Frankfurter. It gives rows like: 1 BASE = rate QUOTE.
// Our calculator needs the opposite, so we flip each rate:
// 1 unit of the other currency = (1 / rate) of the base currency.
async function requestRates(base, codes, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const url = `${RATES_URL}?base=${encodeURIComponent(base)}&quotes=${codes
      .map(encodeURIComponent)
      .join(",")}`;
    const response = await fetchImpl(url, { signal: controller.signal });
    if (!response.ok) {
      const problem = new Error(`The rates server said ${response.status}.`);
      problem.status = response.status;
      throw problem;
    }

    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error("The rates came back in a shape we do not know.");

    const rates = {};
    for (const row of rows) {
      const rate = Number(row.rate);
      if (row.quote === base || !(rate > 0)) continue;
      rates[row.quote] = { rate: 1 / rate, date: row.date };
    }
    return rates;
  } finally {
    clearTimeout(timer);
  }
}

// Ask for each currency alone. A fake currency fails by itself and the real ones still work.
async function requestEachRate(base, codes, fetchImpl) {
  const rates = {};

  for (const code of codes) {
    try {
      Object.assign(rates, await requestRates(base, [code], fetchImpl));
    } catch (error) {
      // This currency has no rate. We skip it.
    }
  }
  return rates;
}

// ---------- What other files can use ----------

export const RATE_OLD_AFTER_DAYS = OLD_RATE_DAYS;

// Which other currencies do the user's entries use? (Not the main one.)
export function getCurrenciesInUse(state) {
  const base = state.settings.baseCurrency;
  const codes = new Set();

  for (const listName of ITEM_LISTS) {
    for (const item of state[listName] || []) {
      const code = String(item.currency).toUpperCase();
      if (code !== base) codes.add(code);
    }
  }
  return [...codes].sort();
}

// Get the rates for a list of currencies.
// options (all optional): { force, now, fetchImpl }
// Gives back:
//   rates   -> { EUR: 1.085 }  (1 EUR = 1.085 of the base money, ready for the calculator)
//   details -> { EUR: { rate, date, ageDays, isOld } }
//   missing -> currencies we have no rate for
//   fetchedAt, source ("cache" or "network"), error (text or null)
export async function loadRates(base, codes, options = {}) {
  const now = options.now || new Date();
  const fetchImpl = options.fetchImpl || ((url, init) => fetch(url, init));

  let cache = readCache();
  if (cache && cache.base !== base) cache = null;

  const saved = cache ? cache.rates : {};
  const isFresh = cache && now.getTime() - cache.fetchedAt < CACHE_HOURS * 60 * 60 * 1000;
  const hasAll = codes.every((code) => saved[code]);

  let rates = saved;
  let fetchedAt = cache ? cache.fetchedAt : null;
  let source = "cache";
  let error = null;

  if (codes.length > 0 && (options.force || !isFresh || !hasAll)) {
    try {
      let got;
      try {
        got = await requestRates(base, codes, fetchImpl);
      } catch (problem) {
        // 422 means one of the codes is not a real currency. Ask for each one alone.
        if (problem.status !== 422) throw problem;
        got = await requestEachRate(base, codes, fetchImpl);
        if (Object.keys(got).length === 0) throw new Error("No new rates came back.");
      }
      rates = { ...saved, ...got };
      fetchedAt = now.getTime();
      source = "network";
      saveCache({ base, fetchedAt, rates });
    } catch (problem) {
      error = problem.name === "AbortError" ? "The rates took too long." : problem.message;
    }
  }

  const details = {};
  const rateMap = {};
  const missing = [];

  for (const code of codes) {
    const entry = rates[code];
    if (!entry) {
      missing.push(code);
      continue;
    }
    const ageDays = getRateAgeDays(entry.date, now);
    details[code] = { rate: entry.rate, date: entry.date, ageDays, isOld: ageDays > OLD_RATE_DAYS };
    rateMap[code] = entry.rate;
  }

  return { rates: rateMap, details, missing, fetchedAt, source, error };
}