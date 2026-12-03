import { treemapLayout } from "./treemap.mjs?v=1.2.2";

const svgNamespace = "http://www.w3.org/2000/svg";
const axisNumber = new Intl.NumberFormat("ko-KR", { maximumSignificantDigits: 4 });

function svgElement(tag, attributes, text) {
  const element = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

function formatTick(value) {
  if (value === 0) return "0";
  return Math.abs(value) >= 1e6 || Math.abs(value) < 0.001 ? value.toExponential(1) : axisNumber.format(value);
}

function numericAxis(min, max, steps) {
  const magnitude = Math.max(Math.abs(min), Math.abs(max));
  const scale = magnitude > 1e250 || (magnitude && magnitude < 1e-250) ? magnitude : 1;
  let low = min / scale;
  let high = max / scale;
  if (low === high) {
    const padding = Math.abs(low) * 0.1 || 1;
    low -= padding;
    high += padding;
  }
  const span = high - low;
  const ideal = span / steps;
  const power = 10 ** Math.floor(Math.log10(ideal));
  const factor = [1, 2, 2.5, 5, 10].find(value => value >= ideal / power) ?? 10;
  const spacing = factor * power;
  const origin = Math.abs(low / spacing) > 1e14 ? low : 0;
  const first = Math.ceil((low - origin) / spacing - 1e-9);
  const last = Math.floor((high - origin) / spacing + 1e-9);
  const ticks = [];
  for (let index = first; index <= last && ticks.length < steps + 2; index++) {
    const number = origin + index * spacing;
    const value = number * scale;
    if (Number.isFinite(value)) ticks.push({ value, position: Math.min(1, Math.max(0, (number - low) / span)) });
  }
  return { position: value => (value / scale - low) / span, ticks };
}

function labelWithin(text, space) {
  const chars = Array.from(text);
  let remaining = space - 8;
  for (const [index, char] of chars.entries()) {
    remaining -= /[^\u0000-\u007f]/.test(char) ? 11 : 7;
    if (remaining < 0) return chars.slice(0, Math.max(1, index - 1)).join("") + "…";
  }
  return text;
}

function estimatedLabelWidth(text, fontSize = 10.5) {
  return Array.from(String(text)).reduce((width, char) =>
    width + (/[^\u0000-\u007f]/.test(char) ? fontSize : fontSize * 0.58), 0);
}

function fullLabel(text, attributes, options = {}) {
  const value = String(text);
  const fontSize = Math.max(options.minFontSize ?? 8.5,
    Math.min(options.maxFontSize ?? 10.5, (options.space ?? 120) / Math.max(1, estimatedLabelWidth(value, 1))));
  const label = svgElement("text", { ...attributes, "font-size": fontSize }, value);
  label.append(svgElement("title", {}, value));
  return label;
}

function mountPlot(target, svg, width) {
  const frame = document.createElement("div");
  frame.className = "plot-scroll";
  if (width > target.clientWidth) {
    frame.tabIndex = 0;
    frame.setAttribute("aria-label", "가로로 스크롤할 수 있는 그래프");
    svg.style.minWidth = `${width}px`;
  }
  frame.append(svg);
  target.replaceChildren(frame);
}

function newPlot(width, height, description) {
  return svgElement("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": description, class: "builder-plot" });
}

function mark(svg, tag, attributes, title) {
  const item = svgElement(tag, attributes);
  if (title) item.append(svgElement("title", {}, title));
  svg.append(item);
}

function colorGrid(target, spec, format) {
  const longestRow = Math.max(0, ...spec.yLabels.map(label => estimatedLabelWidth(label)));
  const longestColumn = Math.max(0, ...spec.xLabels.map(label => estimatedLabelWidth(label)));
  const left = Math.max(88, Math.min(230, Math.ceil(longestRow + 18)));
  const top = 31;
  const preferredCellWidth = Math.max(62, Math.min(190, Math.ceil(longestColumn + 20)));
  const width = Math.max(230, target.clientWidth, left + spec.xLabels.length * preferredCellWidth + 8);
  const cellWidth = (width - left - 8) / spec.xLabels.length;
  const cellHeight = 35;
  const height = top + spec.yLabels.length * cellHeight + 7;
  const svg = newPlot(width, height, spec.description);
  const byColumn = new Map();
  for (const cell of spec.values) {
    if (!byColumn.has(cell.column)) byColumn.set(cell.column, new Map());
    byColumn.get(cell.column).set(cell.label, cell.value);
  }
  const { yMin, yMax } = spec.bounds;
  const scale = Math.max(Math.abs(yMin), Math.abs(yMax)) || 1;
  const low = yMin / scale;
  const span = yMax / scale - low;
  for (const [x, column] of spec.xLabels.entries()) {
    const center = left + (x + 0.5) * cellWidth;
    svg.append(fullLabel(column, { x: center, y: 20, "text-anchor": "middle", class: "plot-tick" }, { space: cellWidth - 10 }));
  }
  for (const [y, label] of spec.yLabels.entries()) {
    const cy = top + y * cellHeight;
    svg.append(fullLabel(label, { x: left - 8, y: cy + 22, "text-anchor": "end", class: "plot-tick" }, { space: left - 16 }));
    for (const [x, column] of spec.xLabels.entries()) {
      const cx = left + x * cellWidth;
      const value = byColumn.get(column)?.get(label);
      const amount = value === undefined ? 0 : span ? (value / scale - low) / span : 0.55;
      const fill = value === undefined ? "#fff" : `hsl(149 30% ${91 - amount * 61}%)`;
      const displayed = value === undefined ? "—" : format(value);
      mark(svg, "rect", { x: cx + 1, y: cy + 1, width: cellWidth - 2, height: cellHeight - 2, rx: 3, fill, class: "plot-cell" },
        `${column} × ${label} · ${displayed}`);
      svg.append(svgElement("text", { x: cx + cellWidth / 2, y: cy + 22, "text-anchor": "middle", fill: amount > 0.65 ? "#fff" : "#224936", class: "plot-cell-label" },
        labelWithin(displayed, cellWidth)));
    }
  }
  mountPlot(target, svg, width);
}

const treeColors = ["#245840", "#39705b", "#316853", "#4e6e45", "#37645c", "#436b63", "#355a47"];

function drawTree(target, spec, format) {
  const width = Math.max(230, Math.floor(target.clientWidth));
  const height = width > 520 ? 330 : 285;
  const svg = newPlot(width, height, spec.description);
  const { tiles, adjusted } = treemapLayout(spec.values, width, height);
  const legend = document.createElement("ul");
  legend.className = "treemap-legend";
  legend.setAttribute("aria-label", "트리맵 항목별 실제 비중");
  for (const { item, index, x, y, width: w, height: h } of tiles) {
    const share = `${format(item.share * 100)}%`;
    const color = treeColors[index % treeColors.length];
    const title = `${item.label} · ${item.value === null ? share : `${format(item.value)} · ${share}`}`;
    if (w > 0 && h > 0) {
      mark(svg, "rect", { x, y, width: w, height: h, fill: color, class: "plot-tile" }, title);
      if (w >= 52 && h >= 36) {
        svg.append(svgElement("text", { x: x + 7, y: y + 15, class: "plot-tile-label" }, labelWithin(item.label, w - 12)));
        if (estimatedLabelWidth(share, 11) + 14 <= w) {
          svg.append(svgElement("text", { x: x + 7, y: y + 29, class: "plot-tile-label" }, share));
        }
      }
    }
    const entry = document.createElement("li");
    entry.title = title;
    const swatch = document.createElement("span");
    swatch.className = "treemap-swatch";
    swatch.style.backgroundColor = color;
    swatch.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "treemap-name";
    name.textContent = item.label;
    const shareLabel = document.createElement("strong");
    shareLabel.textContent = share;
    entry.append(swatch, name, shareLabel);
    legend.append(entry);
  }
  mountPlot(target, svg, width);
  if (tiles.length) target.append(legend);
  if (adjusted) {
    const note = document.createElement("p");
    note.className = "treemap-layout-note";
    note.textContent = "작은 항목을 읽기 쉽게 오른쪽 면적을 넓혔어요. 실제 비중은 % 숫자로 확인해 주세요.";
    target.append(note);
  }
}

function markLine(svg, points, color) {
  if (points.length > 1) mark(svg, "polyline", { points: points.map(({ x, y }) => `${x},${y}`).join(" "), class: color });
  const pointColor = color === "plot-pareto-line" ? "plot-pareto-point" : "plot-point";
  for (const item of points) mark(svg, "circle", { cx: item.x, cy: item.y, r: points.length > 60 ? 2 : 3.5, class: pointColor }, item.label);
}

export function drawPlot(target, spec, format) {
  if (spec.kind === "heatmap") {
    colorGrid(target, spec, format);
    return;
  }
  if (spec.kind === "treemap") {
    drawTree(target, spec, format);
    return;
  }
  const pareto = spec.kind === "pareto";
  const line = spec.kind === "line";
  const histogram = spec.kind === "histogram";
  const discrete = ["box", "bar", "pareto"].includes(spec.kind);
  const ordinal = line && spec.xAxisKind === "category";
  const dates = line && spec.xAxisKind === "date";
  const xLabels = discrete ? spec.values.map(entry => entry.label) : [];
  const availableWidth = Math.floor(target.clientWidth);
  const width = Math.max(230, availableWidth, xLabels.length * 55 + (pareto ? 92 : 44));
  const height = availableWidth >= 520 ? 286 : 256;
  const bounds = spec.bounds;
  const yAxis = numericAxis(bounds.yMin, bounds.yMax, 5);
  const xAxis = discrete || ordinal ? null : numericAxis(bounds.xMin, bounds.xMax, dates ? (width >= 520 ? 5 : 2) : (width >= 450 ? 5 : 3));
  const left = Math.max(38, ...yAxis.ticks.map(tick => formatTick(tick.value).length * 7 + 12));
  const right = width - (pareto ? 48 : dates ? 37 : discrete || ordinal ? 10 : 29);
  const top = 15;
  const bottom = height - 35;
  const plotWidth = right - left;
  const plotHeight = bottom - top;
  const rowY = position => bottom - position * plotHeight;
  const colX = position => left + position * plotWidth;
  const categoryWidth = plotWidth / Math.max(1, xLabels.length);
  const y = value => rowY(yAxis.position(value));
  const catX = index => left + (index + 0.5) * categoryWidth;
  const ordinalX = entry => left + (entry.x + 0.5) / spec.categoryCount * plotWidth;
  const svg = newPlot(width, height, spec.description);

  for (const tick of yAxis.ticks) {
    const position = rowY(tick.position);
    svg.append(
      svgElement("line", { x1: left, y1: position, x2: right, y2: position, class: tick.value === 0 ? "plot-axis" : "plot-grid" }),
      svgElement("text", { x: left - 7, y: position + 4, "text-anchor": "end", class: "plot-tick" }, formatTick(tick.value)),
    );
  }
  svg.append(svgElement("line", { x1: left, y1: top, x2: left, y2: bottom, class: "plot-axis" }));
  svg.append(svgElement("line", { x1: left, y1: bottom, x2: right, y2: bottom, class: "plot-axis" }));

  if (discrete || ordinal) {
    const labels = discrete ? spec.values : selectedTicks(spec.values, Math.max(2, Math.floor(plotWidth / 63)));
    const labelWidth = discrete ? categoryWidth : plotWidth / labels.length;
    for (const [index, entry] of labels.entries()) {
      const x = ordinal ? ordinalX(entry) : catX(index);
      const tick = svgElement("text", { x, y: bottom + 19, "text-anchor": "middle", class: "plot-tick" }, labelWithin(entry.label, labelWidth));
      tick.append(svgElement("title", {}, entry.label));
      svg.append(tick);
    }
  } else {
    for (const tick of xAxis.ticks) {
      if (dates && !Number.isFinite(new Date(tick.value).valueOf())) continue;
      const position = colX(tick.position);
      svg.append(
        svgElement("line", { x1: position, y1: top, x2: position, y2: bottom, class: "plot-grid" }),
        svgElement("text", { x: position, y: bottom + 19, "text-anchor": "middle", class: "plot-tick" },
          dates ? new Date(tick.value).toISOString().slice(0, 10) : formatTick(tick.value)),
      );
    }
  }

  if (line) {
    const path = spec.values.map(entry => ({
      x: ordinal ? ordinalX(entry) : colX(xAxis.position(entry.x)), y: y(entry.value), label: `${entry.label} · ${format(entry.value)}`,
    }));
    markLine(svg, path, "plot-line");
  } else {
    for (const [index, entry] of spec.values.entries()) {
      if (spec.kind === "scatter") {
        mark(svg, "circle", { cx: colX(xAxis.position(entry.x)), cy: y(entry.y), r: 4, class: "plot-point" },
          `${entry.rowNumber}행 · X ${format(entry.x)} · Y ${format(entry.y)}`);
        continue;
      }
      const center = catX(index);
      const half = Math.min(categoryWidth * 0.28, 24);
      if (spec.kind === "bar" || pareto || histogram) {
        const valueY = y(entry.value);
        const baseline = y(0);
        const isConstant = histogram && entry.lower === entry.upper;
        const x1 = histogram ? (isConstant ? colX(0.34) : colX(xAxis.position(entry.lower))) : center - half;
        const x2 = histogram ? (isConstant ? colX(0.66) : colX(xAxis.position(entry.upper))) : center + half;
        const barWidth = Math.max(0, x2 - x1);
        mark(svg, "rect", {
          x: x1, y: Math.min(valueY, baseline), width: barWidth, height: Math.max(histogram ? 0 : 1, Math.abs(baseline - valueY)),
          rx: histogram ? 0 : 3, class: histogram ? "plot-bin" : "plot-bar",
        }, `${entry.label} · ${format(entry.value)}`);
        continue;
      }
      const box = svgElement("g", {});
      box.append(svgElement("title", {}, `${entry.label} · 중앙값 ${format(entry.median)} · ${entry.count}행`));
      mark(box, "line", { x1: center, y1: y(entry.lower), x2: center, y2: y(entry.upper), class: "plot-whisker" });
      for (const tip of [entry.lower, entry.upper]) {
        mark(box, "line", { x1: center - half / 2, y1: y(tip), x2: center + half / 2, y2: y(tip), class: "plot-whisker" });
      }
      mark(box, "rect", { x: center - half, y: y(entry.q3), width: half * 2, height: Math.max(1, y(entry.q1) - y(entry.q3)), rx: 2, class: "plot-box" });
      mark(box, "line", { x1: center - half, y1: y(entry.median), x2: center + half, y2: y(entry.median), class: "plot-median" });
      for (const value of entry.outliers) {
        mark(box, "circle", { cx: center, cy: y(value), r: 3, class: "plot-outlier" }, `${entry.label} · 이상치 후보 ${format(value)}`);
      }
      svg.append(box);
    }
  }

  if (pareto) {
    mark(svg, "line", { x1: right, y1: top, x2: right, y2: bottom, class: "plot-axis" });
    for (const percent of [0, 25, 50, 75, 100]) {
      const y = rowY(percent / 100);
      svg.append(svgElement("text", { x: right + 6, y: y + 4, class: "plot-tick plot-percent" }, `${percent}%`));
    }
    markLine(svg, spec.values.map((entry, index) => ({
      x: catX(index), y: rowY(entry.cumulative), label: `${entry.label}까지 ${format(entry.cumulative * 100)}%`,
    })), "plot-pareto-line");
  }
  mountPlot(target, svg, width);
}

function selectedTicks(values, limit) {
  if (values.length <= limit) return values;
  return Array.from({ length: limit }, (_, index) => values[Math.round(index * (values.length - 1) / (limit - 1))]);
}
