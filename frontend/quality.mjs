import { missingText, numberFrom } from "./data.mjs";

const unknownText = /^(?:unknown|unk|unspecified|not[\s_-]*known|missing|none|nat|<na>|미\s*상|미\s*확인|미\s*기재|무\s*응답|알\s*수\s*없음|확인\s*불가|정보\s*없음|응답\s*없음|\?{1,3})$/i;
const kinds = ["blank", "marker", "unknown", "suspect"];

function classify(value) {
  if (typeof value === "number") return "number";
  if (value === "") return "blank";
  if (missingText.test(value)) return "marker";
  if (unknownText.test(value)) return "unknown";
  return numberFrom(value) === null ? "text" : "number";
}

export function countFindings(counts, type) {
  if (type === "missing") return counts.blank + counts.marker;
  if (type === "all") return kinds.reduce((sum, key) => sum + counts[key], 0);
  return counts[type];
}

export function inspectQuality(data) {
  const counts = data.columns.map(() => ({ blank: 0, marker: 0, unknown: 0, text: 0, number: 0 }));
  for (const row of data.rows) {
    for (let column = 0; column < counts.length; column++) counts[column][classify(row[column])]++;
  }
  const columns = counts.map(({ blank, marker, unknown, number, text }) => ({
    blank,
    marker,
    unknown,
    suspect: number >= 2 && number >= (number + text) * 0.8 ? text : 0,
  }));
  const totals = { blank: 0, marker: 0, unknown: 0, suspect: 0 };
  for (const counts of columns) {
    for (const kind of kinds) totals[kind] += counts[kind];
  }
  return { columns, totals };
}

export function findQualityRows(data, report, { column, filter, start, limit }) {
  const counts = report.columns[column];
  const matches = [];
  for (const [index, row] of data.rows.entries(start)) {
    if (index < start) continue;
    const value = row[column];
    let type = classify(value);
    if (type === "number") continue;
    if (type === "text") {
      if (!counts.suspect) continue;
      type = "suspect";
    }
    const contains = filter === "all" || filter === type || (filter === "missing" && (type === "blank" || type === "marker"));
    if (!contains) continue;
    const shortened = typeof value === "string" && value.length > 300;
    matches.push({ row: index + 1, value: shortened ? value.slice(0, 300) + "…" : value, type, shortened });
    if (matches.length === limit) break;
  }
  return { matches, next: matches.at(-1)?.row ?? start };
}
