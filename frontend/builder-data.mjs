import { numberFrom, maxGroups, groupLimitMessage } from "./data.mjs";

function quantile(values, fraction) {
  const position = (values.length - 1) * fraction;
  const index = Math.floor(position);
  const weight = position - index;
  return weight ? values[index] * (1 - weight) + values[index + 1] * weight : values[index];
}

export function summarizeBoxes(data, rows, x, y) {
  const xIndex = data.columns.indexOf(x);
  const yIndex = data.columns.indexOf(y);
  const groups = new Map();
  let skipped = 0;
  for (const row of rows) {
    const label = xIndex < 0 ? "전체" : String(row[xIndex]);
    const value = numberFrom(row[yIndex]);
    if (!label || value === null) {
      skipped++;
      continue;
    }
    if (!groups.has(label)) {
      if (groups.size >= maxGroups) throw new Error(groupLimitMessage);
      groups.set(label, []);
    }
    groups.get(label).push(value);
  }

  const boxes = [];
  for (const [label, values] of groups) {
    values.sort((a, b) => a - b);
    const q1 = quantile(values, 0.25);
    const median = quantile(values, 0.5);
    const q3 = quantile(values, 0.75);
    const iqr = q3 - q1;
    const lowerFence = q1 - 1.5 * iqr;
    const upperFence = q3 + 1.5 * iqr;
    const lower = values.find(value => value >= lowerFence);
    const upper = values.findLast(value => value <= upperFence);
    const lowerEnd = values.indexOf(lower);
    const upperStart = values.lastIndexOf(upper) + 1;
    const outlierCount = lowerEnd + values.length - upperStart;
    const markCount = Math.min(outlierCount, 60);
    const outliers = Array.from({ length: markCount }, (_, index) => {
      const offset = markCount > 1 ? Math.round(index * (outlierCount - 1) / (markCount - 1)) : 0;
      return values[offset < lowerEnd ? offset : upperStart + offset - lowerEnd];
    });
    boxes.push({ label, count: values.length, lower, q1, median, q3, upper, outlierCount, outliers });
  }
  boxes.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ko", { numeric: true }));
  return { boxes, skipped };
}

export function evenlySpaced(values, limit) {
  if (values.length <= limit) return values;
  const interval = (values.length - 1) / (limit - 1);
  return Array.from({ length: limit }, (_, index) => values[Math.round(index * interval)]);
}
