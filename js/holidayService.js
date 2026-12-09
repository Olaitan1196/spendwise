// holidayService.js
// Gets public holidays from Nager.Date and keeps them in LocalStorage.
// It does not draw anything on the screen.

// ---------- Small helper pieces (at the top) ----------

const HOLIDAYS_URL = "https://date.nager.at/api/v3/PublicHolidays";
const CACHE_KEY = "spendwise_holidays_v1";
const CACHE_DAYS = 30;
const TIMEOUT_MS = 8000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Read the saved holidays. Give back an empty object if there is nothing good saved.
// The saved data looks like: { "NG-2026": { fetchedAt, holidays: [{ date, name }] } }
function readCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (saved && typeof saved === "object" && !Array.isArray(saved)) return saved;
  } catch (error) {
    // Bad or missing data. We act as if nothing was saved.
  }
  return {};
}

function saveCache(cache) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch (error) {
    // Storage is full or blocked. The app still works without a cache.
  }
}

// Ask Nager.Date for one country and one year.
// We keep only days off (Public or Bank). Other types are dropped.
async function requestYear(country, year, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const url = `${HOLIDAYS_URL}/${year}/${encodeURIComponent(country)}`;
    const response = await fetchImpl(url, { signal: controller.signal });
    if (!response.ok) {
      const problem = new Error(`The holiday server said ${response.status}.`);
      problem.status = response.status;
      throw problem;
    }
    if (response.status === 204) return [];

    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error("The holidays came back in a shape we do not know.");

    const list = [];
    for (const row of rows) {
      if (!row.date || !row.name) continue;
      const types = Array.isArray(row.types) ? row.types : [];
      if (types.length > 0 && !types.includes("Public") && !types.includes("Bank")) continue;
      list.push({ date: String(row.date).slice(0, 10), name: row.name });
    }
    return list;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- What other files can use ----------

// Which years do we need for the days ahead? (Example: [2026, 2027])
export function getYearsAhead(days = 365, now = new Date()) {
  const last = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days - 1);
  const years = [];
  for (let year = now.getFullYear(); year <= last.getFullYear(); year++) years.push(year);
  return years;
}

// Get the holidays for a country and a list of years.
// options (all optional): { force, now, fetchImpl }
// Gives back:
//   holidays     -> { "2026-12-25": ["Christmas Day"] }  (ready for projectBalance)
//   source       -> "cache" or "network"
//   missingYears -> years we have no holidays for
//   error        -> text, or null
export async function loadHolidays(country, years, options = {}) {
  const now = options.now || new Date();
  const fetchImpl = options.fetchImpl || ((url, init) => fetch(url, init));
  const code = String(country || "").toUpperCase();

  if (!/^[A-Z]{2}$/.test(code)) {
    return {
      holidays: {},
      source: "cache",
      missingYears: [...years],
      error: "Country must be a 2 letter code, like NG.",
    };
  }

  const cache = readCache();
  const lists = [];
  const missingYears = [];
  let changed = false;
  let source = "cache";
  let error = null;

  for (const year of years) {
    const key = `${code}-${year}`;
    const saved = cache[key];
    const hasSaved = saved && Array.isArray(saved.holidays);
    const isFresh = hasSaved && now.getTime() - saved.fetchedAt < CACHE_DAYS * DAY_MS;

    if (isFresh && !options.force) {
      lists.push(saved.holidays);
      continue;
    }

    try {
      const got = await requestYear(code, year, fetchImpl);
      cache[key] = { fetchedAt: now.getTime(), holidays: got };
      changed = true;
      source = "network";
      lists.push(got);
    } catch (problem) {
      error = problem.name === "AbortError" ? "The holidays took too long." : problem.message;
      // Use the older saved holidays if we have them.
      if (hasSaved) lists.push(saved.holidays);
      else missingYears.push(year);
    }
  }

  if (changed) saveCache(cache);

  const holidays = {};
  for (const list of lists) {
    for (const { date, name } of list) {
      if (!holidays[date]) holidays[date] = [];
      if (!holidays[date].includes(name)) holidays[date].push(name);
    }
  }

  return { holidays, source, missingYears, error };
}