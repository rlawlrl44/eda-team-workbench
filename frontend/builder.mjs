import { accident, workers } from "./data.mjs";
import { drawPlot } from "./plot.mjs?v=1.2.2";

const pageSize = 12;

export function setupChartBuilder({ get, element, setOptions, format, runChart, onChange }) {
  const controls = get("builder-controls");
  const kind = get("builder-kind");
  const x = get("builder-x");
  const y = get("builder-y");
  const value = get("builder-metric");
  const bins = get("builder-bins");
  const aggregation = get("builder-aggregation");
  const picker = get("row-picker");
  const pickerTable = get("row-picker-table");
  const chart = get("chart");
  const clearAll = get("clear-all-rows");
  const selectAll = get("select-all-rows");
  const previous = get("previous-rows");
  const next = get("next-rows");
  const plotFields = new Map();
  const changedRows = new Set();
  let dataset;
  let optionsKind;
  let allRows = true;
  let page = 0;
  let selectionCount = 0;
  let plot;
  let plotWidth;
  let rowRequest = 0;

  function setDataset(data, saved = {}) {
    dataset = data;
    kind.value = Array.from(kind.options).some(option => option.value === saved.kind) ? saved.kind : "bar";
    plotFields.clear();
    for (const [name, fields] of Object.entries(saved.fields ?? {})) plotFields.set(name, fields);
    optionsKind = "";
    const lastPage = Math.floor((data.rowCount - 1) / pageSize);
    page = Number.isInteger(saved.page) ? Math.max(0, Math.min(lastPage, saved.page)) : 0;
    allRows = saved.allRows !== false;
    changedRows.clear();
    for (const index of saved.changedRows ?? []) {
      if (Number.isInteger(index) && index >= 0 && index < data.rowCount) changedRows.add(index);
    }
    plot = undefined;
    rowRequest++;
    picker.open = saved.pickerOpen === true;
    pickerTable.replaceChildren();
    pickerTable.removeAttribute("aria-busy");
  }

  function getState() {
    return {
      kind: kind.value,
      fields: Object.fromEntries(plotFields),
      allRows,
      changedRows: [...changedRows],
      page,
      pickerOpen: picker.open,
    };
  }

  function configureAxes() {
    const numeric = dataset.numeric;
    const scatter = kind.value === "scatter";
    const histogram = kind.value === "histogram";
    const box = kind.value === "box";
    const heatmap = kind.value === "heatmap";
    const bySize = kind.value === "treemap";
    const usesAggregation = ["bar", "line", "heatmap"].includes(kind.value);
    const ySupportsCount = !scatter && !box && !heatmap;
    if (optionsKind !== kind.value) {
      const current = plotFields.get(kind.value);
      const categories = dataset.columns.filter(column => !numeric.includes(column));
      const category = categories[0] ?? dataset.columns[0];
      let defaultX = category;
      let defaultY = dataset.example ? accident : numeric[0] ?? "";
      if (scatter) defaultX = dataset.example ? workers : numeric[1];
      if (histogram) defaultX = defaultY;
      if (heatmap) defaultY = categories[1] ?? dataset.columns.find(column => column !== category);
      if (kind.value === "line") defaultX = dataset.example ? workers : dataset.columns[0];
      setOptions(x, scatter || histogram ? numeric : dataset.columns, current?.x ?? defaultX, box ? "전체 (그룹 없음)" : undefined);
      setOptions(y, heatmap ? dataset.columns : numeric, current?.y ?? defaultY, ySupportsCount ? "데이터 행 개수" : undefined);
      setOptions(value, numeric, current?.metric ?? (dataset.example ? accident : ""), "데이터 행 개수");
      aggregation.value = current?.aggregation ?? "sum";
      bins.value = current?.bins ?? "0";
      optionsKind = kind.value;
    }
    x.disabled = !x.options.length;
    y.disabled = !y.options.length;
    get("builder-x-label").textContent = bySize ? "그룹" : "열 (가로축)";
    get("builder-y-label").textContent = bySize ? "크기 값" : "행 (세로축)";
    get("builder-y-control").hidden = histogram;
    get("builder-metric-control").hidden = !heatmap;
    get("builder-bins-control").hidden = !histogram;
    get("builder-aggregation-control").hidden = !usesAggregation;
    aggregation.disabled = !(heatmap ? value.value : y.value);
    plotFields.set(kind.value, { x: x.value, y: y.value, metric: value.value, aggregation: aggregation.value, bins: bins.value });
  }

  function rowSelected(index) {
    return allRows !== changedRows.has(index);
  }

  function renderRowSummary() {
    selectionCount = allRows ? dataset.rowCount - changedRows.size : changedRows.size;
    get("row-summary").textContent = `${format(selectionCount)} / ${format(dataset.rowCount)}행 선택`;
    clearAll.disabled = selectionCount === 0;
    selectAll.disabled = selectionCount === dataset.rowCount;
  }

  async function renderRowPicker() {
    const request = ++rowRequest;
    const columns = dataset.columns;
    const fields = [x.value, y.value];
    if (kind.value === "heatmap") fields.push(value.value);
    const interesting = [...new Set([...fields, ...columns])].filter(Boolean).slice(0, 4);
    const indices = interesting.map(column => columns.indexOf(column));
    const start = page * pageSize;
    const end = Math.min(start + pageSize, dataset.rowCount);
    get("row-page-label").textContent = `${format(start + 1)}–${format(end)}행 보기`;
    get("row-picker-pages").hidden = dataset.rowCount <= pageSize;
    previous.disabled = page === 0;
    next.disabled = end === dataset.rowCount;
    pickerTable.setAttribute("aria-busy", "true");
    try {
      const rows = await dataset.readRows(start, end);
      if (request !== rowRequest) return;
      const table = element("table", "picker-table");
      table.setAttribute("aria-label", "그래프에 사용할 데이터 행");
      const header = table.createTHead().insertRow();
      for (const heading of ["선택", ...interesting]) {
        const cell = element("th", "", heading);
        cell.scope = "col";
        header.append(cell);
      }
      const body = table.createTBody();
      for (const [offset, record] of rows.entries()) {
        const index = start + offset;
        const row = body.insertRow();
        const cell = row.insertCell();
        const label = element("label", "picker-check");
        const checkbox = element("input");
        checkbox.type = "checkbox";
        checkbox.checked = rowSelected(index);
        label.append(checkbox, element("span", "", `${index + 1}행`));
        checkbox.addEventListener("change", () => {
          if (checkbox.checked === allRows) changedRows.delete(index);
          else changedRows.add(index);
          renderRowSummary();
          renderResults();
          onChange();
        });
        cell.append(label);
        for (const column of indices) row.append(element("td", "", record[column] === "" ? "—" : record[column]));
      }
      pickerTable.replaceChildren(table);
    } catch (error) {
      if (request === rowRequest && error.name !== "AbortError") pickerTable.replaceChildren(element("p", "feedback error", error.message));
    } finally {
      if (request === rowRequest) pickerTable.removeAttribute("aria-busy");
    }
  }

  function paintPlot() {
    if (!plot || controls.hidden) return;
    plotWidth = chart.clientWidth;
    drawPlot(chart, plot, format);
  }

  function renderResults() {
    plot = undefined;
    runChart({
      mode: "builder",
      kind: kind.value,
      name: kind.options[kind.selectedIndex].text,
      x: x.value,
      y: y.value,
      metric: value.value,
      bins: Number(bins.value),
      aggregation: aggregation.value,
      selection: { all: allRows, changed: [...changedRows], count: selectionCount },
    }, result => {
      plot = result.plot;
      paintPlot();
    });
  }

  function render() {
    if (controls.hidden) return;
    configureAxes();
    renderRowSummary();
    if (picker.open) renderRowPicker();
    renderResults();
  }

  function chooseAll(selected) {
    allRows = selected;
    changedRows.clear();
    render();
    onChange();
    const focusTarget = selected ? clearAll : selectAll;
    focusTarget.focus();
  }

  for (const select of [kind, x, y, value, aggregation, bins]) {
    select.addEventListener("change", () => {
      if (controls.hidden) return;
      render();
      onChange();
    });
  }
  selectAll.addEventListener("click", () => chooseAll(true));
  clearAll.addEventListener("click", () => chooseAll(false));
  picker.addEventListener("toggle", () => {
    if (controls.hidden) return;
    if (picker.open && !pickerTable.hasAttribute("aria-busy")) renderRowPicker();
    onChange();
  });
  for (const [button, step] of [[previous, -1], [next, 1]]) {
    button.addEventListener("click", () => {
      page += step;
      renderRowPicker();
      onChange();
    });
  }
  new ResizeObserver(() => {
    if (plotWidth !== chart.clientWidth) paintPlot();
  }).observe(chart);

  return { setDataset, getState, render };
}
