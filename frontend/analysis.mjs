import { compareGroups, frequencies, groupLimitMessage, histogram, maxGroups, numberFrom, workplaces, workers } from "./data.mjs";
import { evenlySpaced, summarizeBoxes } from "./builder-data.mjs";
import { boundary, format, intervalLabel } from "./format.mjs";

const categoryLimit = 12;
const collator = new Intl.Collator("ko", { numeric: true });
const pointLimit = 800;
const emptyPlot = "선택한 행에 그래프로 표시할 값이 없어요.";
const numberRequired = "숫자형 변수가 있는 데이터를 불러오거나 그래프 종류를 바꾸어 보세요.";

function table(headings, entries, row, label) {
  return {
    headings,
    size: entries.length,
    label,
    read: (start, size) => entries.slice(start, start + size).map(row),
  };
}

function range(items, property, includeZero = false) {
  let minimum = includeZero ? 0 : Infinity;
  let maximum = includeZero ? 0 : -Infinity;
  for (const item of items) {
    minimum = Math.min(minimum, item[property]);
    maximum = Math.max(maximum, item[property]);
  }
  return { yMin: minimum, yMax: maximum };
}

function omitted(groups, skipped, messages) {
  if (groups + skipped) messages.push(`그룹이나 숫자 값이 비어 있는 ${format(groups + skipped)}행은 제외했어요.`);
}

function groupComparison(data, settings) {
  const { group, value, denominator } = settings;
  const result = compareGroups(data, settings);
  const entries = result.entries;
  const valid = entries.filter(entry => entry.value !== null);
  const excluded = entries.length - valid.length;
  const skipped = entries.reduce((sum, entry) => sum + entry.skipped, 0);
  const messages = [];
  if (result.blankGroup) messages.push(`그룹이 비어 있는 ${format(result.blankGroup)}행은 제외했어요.`);
  if (denominator && excluded) messages.push(`값이 비었거나 분모가 0 이하인 행 등이 포함된 ${format(excluded)}개 그룹은 값을 계산하지 않았어요.`);
  if (!denominator && skipped) messages.push(`비교할 값이 없는 ${format(skipped)}행은 합계에서 빠졌어요.`);
  if (valid.length > categoryLimit) messages.push(`값이 큰 ${categoryLimit}개 그룹을 표시했어요. 전체 값은 아래 표에서 볼 수 있어요.`);
  const perTitle = denominator === workplaces ? "사업장 1,000곳당" : denominator === workers ? "근로자 1,000명당" : `${denominator} 1,000 단위당`;
  const headings = [group, denominator ? perTitle : value ? "합계" : "행 개수"];
  if (denominator) headings.push("비교할 값 합계", "분모 합계");
  let rawFirst;
  if (denominator && data.example) {
    for (const entry of entries) {
      if (entry.rawCount && Number.isFinite(entry.rawSum) && (!rawFirst || entry.rawSum > rawFirst.rawSum ||
        (entry.rawSum === rawFirst.rawSum && entry.label.localeCompare(rawFirst.label, "ko") < 0))) rawFirst = entry;
    }
  }
  return {
    entries: valid.slice(0, categoryLimit),
    messages,
    perTitle,
    rawFirst: rawFirst?.label,
    table: table(headings, entries, entry => {
      const row = [entry.label, entry.value === null ? "계산 불가" : format(entry.value)];
      if (denominator) row.push(entry.value === null ? "—" : format(entry.sum), entry.value === null ? "—" : format(entry.base));
      return row;
    }, "그룹 비교 값"),
  };
}

function variableDistribution(data, { column }) {
  const numeric = data.numeric.includes(column);
  const index = data.columns.indexOf(column);
  const result = numeric ? histogram(data.rows, index) : frequencies(data.rows, index);
  const labelOf = entry => numeric ? intervalLabel(entry) : entry.label;
  const entries = result.entries;
  const messages = [];
  if (result.missing) messages.push(`빈칸 또는 읽을 수 없는 값 ${format(result.missing)}행은 제외했어요.`);
  if (entries.length > categoryLimit) messages.push(`개수가 많은 ${categoryLimit}개 항목을 표시했어요. 전체 값은 아래 표에서 볼 수 있어요.`);
  return {
    entries: entries.slice(0, categoryLimit).map(entry => ({ label: labelOf(entry), value: entry.value })),
    messages,
    table: table([numeric ? "값 또는 구간" : "항목", "행 개수"], entries, entry => [labelOf(entry), format(entry.value)], "분포 값"),
  };
}

function chartRows(data, selection) {
  const changed = new Set(selection.changed);
  return {
    *entries() {
      if (!selection.all && changed.size <= 512) {
        for (const index of [...changed].sort((a, b) => a - b)) {
          const [row] = data.rows.slice(index, index + 1);
          if (row) yield [index, row];
        }
        return;
      }
      for (const [index, row] of data.rows.entries()) {
        if (selection.all !== changed.has(index)) yield [index, row];
      }
    },
    *[Symbol.iterator]() {
      for (const [, row] of this.entries()) yield row;
    },
  };
}

function builderHistogram(data, rows, { x, bins }) {
  const result = { title: x ? `${x} 히스토그램` : "히스토그램", caption: x ? `히스토그램 · 열(X) ${x} · 행(Y) 행 개수` : "히스토그램 · 숫자형 변수가 필요해요." };
  if (!x) return { ...result, empty: numberRequired };
  const { entries, missing } = histogram(rows, data.columns.indexOf(x), bins);
  if (!entries.length) return { ...result, empty: emptyPlot };
  const messages = [entries.length === 1 ? "숫자 값이 모두 같아서 한 구간에 모였어요." : `같은 너비의 ${entries.length}개 구간으로 나눴어요. 경계값은 오른쪽 구간에, 최댓값은 마지막 구간에 들어가요.`];
  if (missing) messages.push(`숫자가 없는 ${format(missing)}행은 제외했어요.`);
  return {
    ...result,
    messages,
    plot: {
      kind: "histogram",
      values: entries.map(entry => ({ ...entry, label: intervalLabel(entry) })),
      bounds: { ...range(entries, "value", true), xMin: entries[0].lower, xMax: entries.at(-1).upper },
      description: result.title,
    },
    table: table(["값 구간", "행 개수"], entries, entry => [intervalLabel(entry), format(entry.value)], "히스토그램 구간별 값"),
  };
}

function scatter(data, rows, { x, y, selection }) {
  const result = { title: x && y ? `${x}와 ${y}` : "산점도", caption: x && y ? `산점도 · 열(X) ${x} · 행(Y) ${y}` : "산점도 · 숫자형 변수 두 개가 필요해요." };
  if (data.numeric.length < 2) return { ...result, empty: "숫자형 변수가 두 개 이상인 데이터를 불러오거나 그래프 종류를 바꾸어 보세요." };
  const xIndex = data.columns.indexOf(x);
  const yIndex = data.columns.indexOf(y);
  function* points() {
    for (const [index, row] of rows.entries()) {
      const a = numberFrom(row[xIndex]);
      const b = numberFrom(row[yIndex]);
      if (a !== null && b !== null) yield { x: a, y: b, rowNumber: index + 1 };
    }
  }
  const bounds = { xMin: Infinity, xMax: -Infinity, yMin: Infinity, yMax: -Infinity };
  const stride = Math.max(1, Math.ceil(selection.count / pointLimit));
  const visible = [];
  const firstRows = [];
  let size = 0;
  const formatRow = point => [format(point.rowNumber), format(point.x), format(point.y)];
  for (const point of points()) {
    if (size % stride === 0) visible.push(point);
    if (size < 100) firstRows.push(formatRow(point));
    size++;
    bounds.xMin = Math.min(bounds.xMin, point.x);
    bounds.xMax = Math.max(bounds.xMax, point.x);
    bounds.yMin = Math.min(bounds.yMin, point.y);
    bounds.yMax = Math.max(bounds.yMax, point.y);
  }
  if (!size) return { ...result, empty: "선택한 행 중 두 축에 숫자가 함께 있는 행이 없어요." };
  const messages = ["점 하나가 데이터 한 행이에요. 값이 같으면 점이 겹칠 수 있어요."];
  if (selection.count > size) messages.push(`축 값이 비어 있는 ${format(selection.count - size)}행은 제외했어요.`);
  if (size > visible.length) messages.push(`${format(size)}행 중 ${format(visible.length)}개 점을 일정 간격으로 표시했어요. 전체 좌표는 표에서 볼 수 있어요.`);
  return {
    ...result,
    messages,
    plot: { kind: "scatter", description: result.title + " 산점도", values: visible, bounds },
    table: {
      headings: ["데이터 행", `${x} (X)`, `${y} (Y)`],
      size,
      label: "산점도 좌표",
      read(start, limit) {
        if (start === 0 && limit <= 100) return firstRows.slice(0, limit);
        const page = [];
        let index = 0;
        for (const point of points()) {
          if (index++ < start) continue;
          page.push(formatRow(point));
          if (page.length === limit) break;
        }
        return page;
      },
    },
  };
}

function boxPlots(data, rows, { x, y }) {
  const result = { title: y ? `${x ? x + "별 " : ""}${y} 분포` : "박스플롯", caption: y ? `박스플롯 · 열(X) ${x || "전체"} · 행(Y) ${y}` : "박스플롯 · 숫자형 변수가 필요해요." };
  if (!y) return { ...result, empty: numberRequired };
  const { boxes, skipped } = summarizeBoxes(data, rows, x, y);
  if (!boxes.length) return { ...result, empty: emptyPlot };
  const visible = boxes.slice(0, categoryLimit);
  const bounds = { yMin: Infinity, yMax: -Infinity };
  for (const box of visible) {
    bounds.yMin = Math.min(bounds.yMin, box.lower, box.outliers[0] ?? box.lower);
    bounds.yMax = Math.max(bounds.yMax, box.upper, box.outliers.at(-1) ?? box.upper);
  }
  const messages = ["상자는 가운데 50%, 상자 안의 선은 중앙값, 수염 밖의 점은 이상치 후보예요."];
  omitted(0, skipped, messages);
  if (boxes.length > categoryLimit) messages.push(`행이 많은 ${categoryLimit}개 그룹을 표시했어요. 전체 요약값은 표에 있어요.`);
  if (visible.some(box => box.outlierCount > 60)) messages.push("이상치 후보는 그룹마다 최대 60개 점을 표시했어요.");
  return {
    ...result,
    messages,
    plot: { kind: "box", description: result.title + " 박스플롯", values: visible, bounds },
    table: table([x || "그룹", "행 수", "아래 수염", "제1사분위수", "중앙값", "제3사분위수", "위 수염", "이상치 후보 수"], boxes, box => [
      box.label, format(box.count), boundary(box.lower), boundary(box.q1), boundary(box.median), boundary(box.q3), boundary(box.upper), format(box.outlierCount),
    ], "박스플롯 요약값"),
  };
}

function normalizedAmounts(entries) {
  const max = entries[0]?.value;
  if (!max || entries.at(-1).value < 0) return null;
  let total = 0;
  for (const entry of entries) total += entry.value / max;
  return { max, total };
}

function lineValues(entries, xNumeric) {
  const areDates = !xNumeric && entries.every(entry => /^\d{4}-\d{2}(?:-\d{2})?$/.test(entry.label) && Number.isFinite(Date.parse(entry.label)));
  if (xNumeric || areDates) {
    for (const entry of entries) entry.x = areDates ? Date.parse(entry.label) : numberFrom(entry.label);
    entries.sort((a, b) => a.x - b.x || collator.compare(a.label, b.label));
    return { xAxisKind: areDates ? "date" : "number", entries };
  }
  entries.sort((a, b) => collator.compare(a.label, b.label));
  for (const [index, entry] of entries.entries()) entry.x = index;
  return { xAxisKind: "category", entries };
}

function groupedChart(data, rows, { kind, x, y, aggregation }) {
  const names = { bar: "막대그래프", pareto: "파레토 차트", line: "라인 차트", treemap: "트리맵" };
  const method = y ? aggregation === "mean" && (kind === "bar" || kind === "line") ? "평균" : "합계" : "행 개수";
  const metric = y ? `${y} ${method}` : method;
  const result = { title: `${x}별 ${metric}`, caption: `${names[kind]} · ${x} · ${metric}` };
  const xNumeric = data.numeric.includes(x);
  const xIndex = data.columns.indexOf(x);
  let invalidX = 0;
  function* numericalRows() {
    for (const row of rows) {
      if (numberFrom(row[xIndex]) !== null) yield row;
      else invalidX++;
    }
  }
  const chartData = kind === "line" && xNumeric ? numericalRows() : rows;
  const { entries, blankGroup } = compareGroups({ columns: data.columns, rows: chartData }, { group: x, value: y });
  const grouped = entries.filter(entry => entry.value !== null).map(entry => ({
    label: entry.label, value: method === "평균" ? entry.sum / entry.count : entry.value, count: entry.count,
  }));
  if (!grouped.length) return { ...result, empty: emptyPlot };
  grouped.sort((a, b) => b.value - a.value || collator.compare(a.label, b.label));
  const messages = [];
  omitted(blankGroup + invalidX, entries.reduce((sum, entry) => sum + entry.skipped, 0), messages);
  let visible = grouped.slice(0, categoryLimit);
  let bounds = range(visible, "value", true);
  let extra = {};
  const columns = [x, method, "계산에 사용한 행"];
  const row = entry => [entry.label, format(entry.value), format(entry.count)];
  let formatRow = row;

  if (kind === "line") {
    const { xAxisKind } = lineValues(grouped, xNumeric);
    visible = evenlySpaced(grouped, 120);
    bounds = { ...range(grouped, "value"), xMin: grouped[0].x, xMax: grouped.at(-1).x };
    extra = { xAxisKind, categoryCount: grouped.length };
    messages.push(xAxisKind === "category" ? "가로축 항목을 이름 순으로 같은 간격에 연결했어요." : "가로축 값의 크기와 간격에 맞춰 점을 연결했어요.");
    if (visible.length < grouped.length) messages.push(`전체 ${format(grouped.length)}개 중 ${visible.length}개를 간격을 두고 표시했어요. 모든 값은 표에서 볼 수 있어요.`);
  } else if (kind === "pareto" || kind === "treemap") {
    const amounts = normalizedAmounts(grouped);
    if (!amounts) return { ...result, empty: "이 그래프에는 음수가 없는 그룹 집계값과 0보다 큰 전체 합계가 필요해요. 행 개수나 다른 값을 선택해 보세요." };
    const { max, total } = amounts;
    let cumulative = 0;
    for (const entry of grouped) {
      entry.share = (entry.value / max) / total;
      cumulative += entry.share;
      entry.cumulative = Math.min(1, cumulative);
    }
    if (kind === "pareto") {
      grouped.at(-1).cumulative = 1;
      columns.push("누적 비율");
      formatRow = entry => [...row(entry), `${format(entry.cumulative * 100)}%`];
      messages.push("막대는 큰 값부터 정렬돼요. 주황색 선은 전체 합계를 기준으로 한 누적 비율이에요.");
      if (grouped.length > categoryLimit) messages.push(`상위 ${categoryLimit}개 그룹의 막대만 표시했어요. 전체 그룹과 누적 비율은 표에서 볼 수 있어요.`);
    } else {
      const positive = grouped.filter(entry => entry.value > 0);
      visible = positive.slice(0, categoryLimit);
      if (positive.length > categoryLimit) {
        const others = positive.slice(categoryLimit);
        const share = others.reduce((sum, entry) => sum + entry.share, 0);
        const value = others.reduce((sum, entry) => sum + entry.value, 0);
        visible.push({ label: `나머지 ${format(others.length)}개 그룹`, share, value: Number.isFinite(value) ? value : null });
      }
      columns.push("전체 비중");
      formatRow = entry => [...row(entry), `${format(entry.share * 100)}%`];
      messages.push("사각형의 면적은 전체에서 차지하는 비중을 나타내요. 0인 그룹도 표에서 볼 수 있어요.");
    }
  } else {
    result.caption = `막대그래프 · 열(X) ${x} · 행(Y) ${metric}`;
    if (grouped.length > categoryLimit) messages.push(`값이 큰 ${categoryLimit}개 그룹을 표시했어요. 전체 값은 표에서 볼 수 있어요.`);
    if (y && method === "합계") messages.push("건수를 비교할 때는 사업장 수나 근로자 수처럼 집계의 분모도 확인하세요.");
  }
  return { ...result, messages, plot: { kind, description: `${result.title} ${names[kind]}`, values: visible, bounds, ...extra }, table: table(columns, grouped, formatRow, `${names[kind]} 값`) };
}

function heatmap(data, rows, { x, y, metric, aggregation }) {
  const method = metric ? aggregation === "mean" ? "평균" : "합계" : "행 개수";
  const result = { title: `${x} × ${y}`, caption: `히트맵 · 열(X) ${x} · 행(Y) ${y} · 색상 ${metric ? metric + " " + method : method}` };
  const xIndex = data.columns.indexOf(x);
  const yIndex = data.columns.indexOf(y);
  const valueIndex = data.columns.indexOf(metric);
  const columns = new Map();
  const rowCounts = new Map();
  let cells = 0;
  let skipped = 0;
  for (const row of rows) {
    const column = String(row[xIndex]);
    const label = String(row[yIndex]);
    const value = valueIndex < 0 ? 1 : numberFrom(row[valueIndex]);
    if (!column || !label || value === null) {
      skipped++;
      continue;
    }
    if (!columns.has(column)) columns.set(column, { count: 0, groups: new Map() });
    const entry = columns.get(column);
    if (!entry.groups.has(label)) {
      if (cells >= maxGroups) throw new Error(groupLimitMessage);
      cells++;
      entry.groups.set(label, { count: 0, sum: 0 });
    }
    const cell = entry.groups.get(label);
    cell.count++;
    cell.sum += value;
    entry.count++;
    rowCounts.set(label, (rowCounts.get(label) ?? 0) + 1);
  }
  if (!cells) return { ...result, empty: emptyPlot };
  const xNames = [...columns].sort((a, b) => b[1].count - a[1].count || collator.compare(a[0], b[0]));
  const yNames = [...rowCounts].sort((a, b) => b[1] - a[1] || collator.compare(a[0], b[0]));
  const xLabels = xNames.slice(0, 8).map(entry => entry[0]);
  const yLabels = yNames.slice(0, 8).map(entry => entry[0]);
  const toCell = (column, label, entry) => {
    const value = method === "평균" ? entry.sum / entry.count : entry.sum;
    return { column, label, value: Number.isFinite(value) ? value : null, count: entry.count };
  };
  const all = [];
  for (const [column, info] of xNames) {
    for (const [label, entry] of info.groups) all.push(toCell(column, label, entry));
  }
  const visible = [];
  for (const label of yLabels) {
    for (const column of xLabels) {
      const entry = columns.get(column).groups.get(label);
      if (entry) visible.push(toCell(column, label, entry));
    }
  }
  const values = visible.filter(entry => entry.value !== null);
  if (!values.length) return { ...result, empty: "표시할 조합의 값을 계산하기 어려워요. 다른 색상 값을 선택해 주세요." };
  const bounds = range(values, "value");
  const messages = [`색이 진할수록 값이 커요. 흰 칸은 값이 없는 조합이에요. 표시 범위 ${format(bounds.yMin)} ~ ${format(bounds.yMax)}.`];
  omitted(0, skipped, messages);
  if (xNames.length > 8 || yNames.length > 8) messages.push("축마다 행이 많은 항목을 최대 8개 표시했어요. 전체 조합은 표에서 볼 수 있어요.");
  return {
    ...result,
    messages,
    plot: { kind: "heatmap", description: `${result.title} 히트맵`, values, bounds, xLabels, yLabels },
    table: table([`${x} (X)`, `${y} (Y)`, method, "계산에 사용한 행"], all, entry => [entry.column, entry.label, entry.value === null ? "계산 불가" : format(entry.value), format(entry.count)], "히트맵 값"),
  };
}

export function analyze(data, settings) {
  if (settings.mode === "group") return groupComparison(data, settings);
  if (settings.mode === "distribution") return variableDistribution(data, settings);
  const { kind, selection } = settings;
  if (!selection.count) return { title: "선택한 데이터 행이 없어요.", caption: settings.name, empty: "데이터 행을 한 개 이상 고르면 그래프가 나타나요." };
  const rows = chartRows(data, selection);
  if (kind === "histogram") return builderHistogram(data, rows, settings);
  if (kind === "scatter") return scatter(data, rows, settings);
  if (kind === "box") return boxPlots(data, rows, settings);
  if (kind === "heatmap") return heatmap(data, rows, settings);
  return groupedChart(data, rows, settings);
}
