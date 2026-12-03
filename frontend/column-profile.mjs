import { missingText, numberFrom } from "./data.mjs";

const categoryLimit = 8;
const distinctBudget = 750000;
const sampleLimit = 3;
const yearFirstDate = /^(\d{4})([-/.])(\d{1,2})(?:\2(\d{1,2}))?$/;
const slashDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const monthLengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isoFormats = { "-": 1, "/": 2, ".": 4 };
const month = 8;
const usDate = 16;
const dayFirst = 32;

function isDate(year, month, day) {
  const lengths = monthLengths[month - 1];
  if (!year || !lengths || day < 1) return false;
  const extraDay = month === 2 && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= lengths + Number(extraDay);
}

function dateFormats(value) {
  const yearMatch = yearFirstDate.exec(value);
  if (yearMatch) {
    const [, year, divider, dateMonth, day] = yearMatch;
    if (!isDate(Number(year), Number(dateMonth), Number(day ?? 1))) return 0;
    return day ? isoFormats[divider] : divider === "-" ? month : 0;
  }
  const slashMatch = slashDate.exec(value);
  if (!slashMatch) return 0;
  const first = Number(slashMatch[1]);
  const second = Number(slashMatch[2]);
  const year = Number(slashMatch[3]);
  return (isDate(year, first, second) ? usDate : 0) | (isDate(year, second, first) ? dayFirst : 0);
}

function dateLabel(formats) {
  if (formats === 1) return "YYYY-MM-DD";
  if (formats === 2) return "YYYY/MM/DD";
  if (formats === 4) return "YYYY.MM.DD";
  if (formats === month) return "YYYY-MM";
  if (formats === usDate) return "MM/DD/YYYY";
  if (formats === dayFirst) return "DD/MM/YYYY";
  return formats === (usDate | dayFirst) ? "월/일 순서 확인 필요" : "";
}

export function profileColumns(data) {
  const numeric = new Set(data.numeric);
  const stats = data.columns.map(name => ({
    numeric: numeric.has(name),
    missing: 0,
    integers: true,
    min: Infinity,
    max: -Infinity,
    formats: null,
    distinct: new Set(),
    distinctLowerBound: 0,
    frequencies: new Map(),
    examples: [],
  }));
  let distinctTracked = 0;
  for (const row of data.rows) {
    for (let index = 0; index < stats.length; index++) {
      const stat = stats[index];
      const value = row[index];
      if (typeof value !== "number" && missingText.test(value)) {
        stat.missing++;
        continue;
      }
      const frequencyKey = typeof value === "number" ? `n:${value}` : `s:${value}`;
      stat.frequencies.set(frequencyKey, (stat.frequencies.get(frequencyKey) ?? 0) + 1);
      if (stat.examples.length < sampleLimit && !stat.examples.includes(value)) stat.examples.push(value);
      if (stat.distinct) {
        const before = stat.distinct.size;
        stat.distinct.add(value);
        if (stat.distinct.size > before && ++distinctTracked >= distinctBudget) {
          const largest = stats.reduce((largest, column) =>
            (column.distinct?.size ?? 0) > largest.distinct.size ? column : largest, stat);
          largest.distinctLowerBound = largest.distinct.size;
          distinctTracked -= largest.distinctLowerBound;
          largest.distinct = null;
        }
      }
      if (stat.numeric) {
        const number = numberFrom(value);
        if (number === null) continue;
        stat.integers &&= Number.isInteger(number);
        stat.min = Math.min(stat.min, number);
        stat.max = Math.max(stat.max, number);
      } else if (stat.formats !== 0) {
        const formats = dateFormats(value);
        stat.formats = stat.formats === null ? formats : stat.formats & formats;
      }
    }
  }
  return stats.map(stat => {
    const date = dateLabel(stat.formats);
    const distinct = stat.distinct?.size ?? stat.distinctLowerBound;
    const empty = distinct === 0;
    const type = empty ? "관측값 없음"
      : stat.numeric ? (stat.integers ? "수치형 (정수)" : "수치형 (소수 포함)")
      : date ? "날짜 형식"
      : stat.distinct && distinct <= categoryLimit ? "범주형" : "문자형";
    let highestFrequency = 0;
    const modes = [];
    for (const [key, count] of stat.frequencies) {
      if (count > highestFrequency) { highestFrequency = count; modes.length = 0; }
      if (count === highestFrequency) modes.push({ value: key.slice(2), count });
    }
    return {
      type,
      date,
      missing: stat.missing,
      min: Number.isFinite(stat.min) ? stat.min : null,
      max: Number.isFinite(stat.max) ? stat.max : null,
      distinct,
      distinctCapped: stat.distinct === null,
      values: stat.examples.map(value => {
        const text = String(value);
        return text.length > 36 ? text.slice(0, 36) + "…" : text;
      }),
      modes,
    };
  });
}
