// chartRenderer.js
// Draws charts with plain HTML and CSS. No chart library.

import { formatMoney } from "./uiComponents.js";

// Draw four bars: money in, bills, debts and events.
// "breakdown" comes from calculateSafeSpending.
export function renderBreakdownChart(container, breakdown, currency) {
  const rows = [
    { key: "inflow", label: "Money in", value: breakdown.inflow },
    { key: "bills", label: "Bills", value: breakdown.bills },
    { key: "debts", label: "Debts (loans and installments)", value: breakdown.debts },
    { key: "events", label: "Events", value: breakdown.events },
    { key: "spent", label: "Spent", value: breakdown.spent },
  ];

  // The biggest number gets a full bar. The others are smaller.
  const biggest = Math.max(...rows.map((row) => row.value), 0);

  container.replaceChildren();

  if (biggest === 0) {
    const empty = document.createElement("p");
    empty.textContent = "Nothing to show yet. Add income, bills, debts or events.";
    container.append(empty);
    return;
  }

  const list = document.createElement("ul");
  list.className = "bar-chart";
  list.setAttribute("aria-label", "Money breakdown for the next 30 days");

  for (const row of rows) {
    const item = document.createElement("li");
    item.className = "bar-row";

    const label = document.createElement("span");
    label.className = "bar-label";
    label.textContent = row.label;

    const track = document.createElement("div");
    track.className = "bar-track";

    const fill = document.createElement("div");
    fill.className = `bar-fill bar-fill--${row.key}`;
    fill.style.width = `${(row.value / biggest) * 100}%`;
    track.append(fill);

    const amount = document.createElement("span");
    amount.className = "bar-amount";
    amount.textContent = formatMoney(row.value, currency);

    item.append(label, track, amount);
    list.append(item);
  }

  container.append(list);
}