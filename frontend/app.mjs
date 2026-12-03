import { buildEdaReport, downloadReportDocx, printReportPdf } from "./report.mjs?v=1.2.1";
import { xlsxToCsv } from "./xlsx.mjs?v=1.2.1";
import { accident, workplaces, workers } from "./data.mjs";
import { exampleDataset, startCsv } from "./dataset.mjs?v=1.2.1";
import { format } from "./format.mjs";
import { setupChartBuilder } from "./builder.mjs";
import { setupDataQuality } from "./quality-view.mjs?v=1.2.1";
import { setupColumnGuide } from "./column-guide.mjs?v=1.2.1";
import { readWorkspace, writeWorkspace } from "./workspace.mjs";

const get = id => document.getElementById(id);
const groupCol = get("group-col");
const valueCol = get("value-col");
const distributionCol = get("distribution-col");
const denomCol = get("denom-col");
const fileInput = get("csv-file");
const chart = get("chart");
const chartTitle = get("chart-title");
const chartCaption = get("chart-caption");
const chartCoverage = get("chart-coverage");
const dataStatus = get("data-status");
const workspaceStatus = get("workspace-status");
const defaultWorkspaceStatus = workspaceStatus.textContent;
const lastSessionKey = "eda-portfolio:last-session";
const uncommitted = new Map();
const maxBars = 12;
const shortFormat = new Intl.NumberFormat("ko-KR", { notation: "compact", maximumFractionDigits: 1 });

let dataset;
let numeric;
let mode = "group";
let denominator = "";
let upload;
let chartRequest = 0;
let workspaceRequest = 0;
let workspaceReady = false;
let workspaceFile = null;
let fileOperation = 0;
let reportInProgress = false;
let workspaceSourceId = null;
let workspaceFingerprint = "";

function element(tag, name, content) {
  const node = document.createElement(tag);
  if (name) node.className = name;
  if (content !== undefined) node.textContent = content;
  return node;
}

function updateStatus(node, message, error = false) {
  node.textContent = message;
  node.hidden = !message;
  node.classList.toggle("error", error);
}

function setOptions(select, values, current, firstLabel) {
  const options = values.map(value => new Option(value, value));
  if (firstLabel) options.unshift(new Option(firstLabel, ""));
  select.replaceChildren(...options);
  if (options.some(option => option.value === current)) select.value = current;
}

function renderTable(target, headings, source, label) {
  const table = element("table");
  table.setAttribute("aria-label", label);
  const header = table.createTHead().insertRow();
  for (const name of headings) {
    const cell = element("th", "", name);
    cell.scope = "col";
    header.append(cell);
  }
  const body = table.createTBody();
  target.replaceChildren(table);
  target.tabIndex = 0;
  const pageSize = 100;
  const size = Array.isArray(source) ? source.length : source.size;
  const pageCount = Math.ceil(size / pageSize);
  const pageLabel = element("span");
  const previous = element("button", "text-button", "이전");
  const next = element("button", "text-button", "다음");
  let page = 0;
  function paint(values) {
    body.replaceChildren();
    for (const record of values) {
      const row = body.insertRow();
      for (const value of record) row.append(element("td", "", value === "" ? "—" : value));
    }
    pageLabel.textContent = `전체 ${format(size)}개 · ${page + 1} / ${pageCount}쪽`;
    previous.disabled = page === 0;
    next.disabled = page + 1 >= pageCount;
  }
  async function move(delta) {
    previous.disabled = true;
    next.disabled = true;
    const start = (page + delta) * pageSize;
    try {
      const values = Array.isArray(source) ? source.slice(start, start + pageSize) : await source.read(start, pageSize);
      if (!table.isConnected) return;
      page += delta;
      paint(values);
    } catch (error) {
      if (!table.isConnected) return;
      pageLabel.textContent = error.message;
      previous.disabled = page === 0;
      next.disabled = page + 1 >= pageCount;
    }
  }
  paint(Array.isArray(source) ? source.slice(0, pageSize) : source.first);
  if (pageCount > 1) {
    const navigation = element("div", "table-pages");
    pageLabel.setAttribute("aria-live", "polite");
    previous.type = "button";
    next.type = "button";
    previous.addEventListener("click", () => move(-1));
    next.addEventListener("click", () => move(1));
    navigation.append(pageLabel, previous, next);
    target.append(navigation);
  }
}

function useDataset(data, view = {}) {
  dataset?.close();
  dataset = data;
  numeric = data.numeric;
  mode = ["group", "distribution", "builder"].includes(view.mode) ? view.mode : "group";
  builder.setDataset(data, view.builder);
  get("data-preview").open = view.dataOpen === true;
  get("chart-values").open = view.valuesOpen === true;
  chart.replaceChildren(element("p", "chart-empty", "그래프를 계산하고 있어요."));
  chartTitle.textContent = "";
  chartCaption.textContent = "";
  clearChartTable();
  coverage([]);
  denominator = view.denominator ?? "";
  const category = data.columns.find(column => !numeric.includes(column));
  setOptions(groupCol, data.columns, view.group ?? category);
  const compareValue = data.example ? accident : numeric.find(column => column !== groupCol.value) ?? "";
  setOptions(valueCol, numeric, view.value ?? compareValue, "데이터 행 개수");
  setOptions(distributionCol, data.columns, view.distribution ?? (data.example ? accident : numeric[0]));
  get("data-heading").textContent = data.name;
  get("data-meta").textContent = [
    data.example ? "가상 예시" : "불러온 데이터",
    `${format(data.rowCount)}행`,
    `${format(data.columns.length)}개 변수`,
  ].join(" · ");
  get("data-context").textContent = data.example
    ? "연습용 가상 데이터예요. 한 행은 같은 한 해의 지역 1곳 × 사업장 규모 1개 구간을 나타내요. 처음 8행을 보여줘요."
    : "처음 8행을 보여줘요. 한 행이 무엇을 나타내는지, 같은 사업장이 반복되는지 팀원과 확인하세요.";
  renderTable(get("data-table"), data.columns, data.preview, "데이터 미리보기");
  columnGuide.setDataset(data, view.columnGuide);
  quality.setDataset(data);
  renderChart();
}

function niceStep(range) {
  if (range <= 0 || !Number.isFinite(range)) return 1;
  const step = range / 4;
  const power = 10 ** Math.floor(Math.log10(step));
  if (!power) return range;
  return ([1, 2, 2.5, 5, 10].find(multiplier => multiplier >= step / power) ?? 10) * power;
}

function renderBars(entries, unit) {
  const visible = entries.filter(entry => entry.value !== null).slice(0, maxBars);
  if (visible.length === 0) {
    chart.replaceChildren(element("p", "chart-empty", "그래프에 표시할 값이 없어요. 변수나 분모를 바꿔 보세요."));
    return;
  }
  const values = visible.map(entry => entry.value);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const range = high - low;
  const scale = range > 0 && (range > 1e280 || range < 1e-280) ? Math.max(Math.abs(low), high) : 1;
  const scaledLow = low / scale;
  const scaledHigh = range ? high / scale : 1;
  const step = niceStep(scaledHigh - scaledLow);
  const minIndex = Math.floor(scaledLow / step);
  const maxIndex = Math.ceil(scaledHigh / step);
  const positions = Array.from({ length: maxIndex - minIndex + 1 }, (_, index) => (index + minIndex) * step);
  const minimum = positions[0];
  const maximum = positions.at(-1);
  const percent = value => 100 * (value - minimum) / (maximum - minimum);
  const baseline = percent(0);
  const bars = element("div", "bars");
  for (const entry of visible) {
    const fullLabel = format(entry.value) + unit;
    const label = element("span", "bar-label", entry.label);
    label.title = entry.label;
    const value = element("span", "bar-value", Math.abs(entry.value) >= 1000000 ? shortFormat.format(entry.value) + unit : fullLabel);
    value.title = fullLabel;
    if (value.textContent !== fullLabel) value.setAttribute("aria-label", fullLabel);
    const row = element("div", "bar-row");
    const track = element("span", "bar-track");
    track.setAttribute("aria-hidden", "true");
    for (const position of positions.slice(1, -1)) {
      const line = element("span", "gridline");
      line.style.left = `${percent(position)}%`;
      track.append(line);
    }
    const fill = element("span", "bar-fill");
    const position = percent(entry.value / scale);
    fill.style.left = `${Math.min(baseline, position)}%`;
    fill.style.width = `${Math.abs(position - baseline)}%`;
    track.append(fill);
    row.append(label, track, value);
    bars.append(row);
  }

  const axis = element("div", "bar-axis");
  axis.setAttribute("aria-hidden", "true");
  const ticks = element("div", "ticks");
  for (const position of positions) {
    const tick = position * scale;
    const label = !Number.isFinite(tick) ? "…" : Math.abs(tick) >= 10000 ? shortFormat.format(tick) : format(tick);
    ticks.append(element("span", "", label));
  }
  axis.append(element("span"), ticks);
  chart.replaceChildren(bars, axis);
}

function coverage(messages) {
  chartCoverage.textContent = messages.join(" ");
  chartCoverage.hidden = messages.length === 0;
}

function clearChartTable() {
  const target = get("chart-table");
  target.removeAttribute("tabindex");
  target.replaceChildren(element("p", "chart-coverage", "표에 표시할 값이 없어요."));
}

async function runChart(settings, apply) {
  const request = ++chartRequest;
  chart.setAttribute("aria-busy", "true");
  const wait = setTimeout(() => {
    if (request !== chartRequest) return;
    chart.replaceChildren(element("p", "chart-empty", "그래프를 계산하고 있어요."));
    clearChartTable();
    coverage([]);
  }, 180);
  try {
    const result = await dataset.chart(settings);
    if (request !== chartRequest) return;
    if (result.title) chartTitle.textContent = result.title;
    if (result.caption) chartCaption.textContent = result.caption;
    coverage(result.messages ?? []);
    if (result.empty) chart.replaceChildren(element("p", "chart-empty", result.empty));
    else apply(result);
    if (result.table) renderTable(get("chart-table"), result.table.headings, result.table, result.table.label);
    else clearChartTable();
  } catch (error) {
    if (request !== chartRequest || error.name === "AbortError") return;
    chart.replaceChildren(element("p", "chart-empty", error.message));
    coverage([]);
    clearChartTable();
  } finally {
    clearTimeout(wait);
    if (request === chartRequest) chart.removeAttribute("aria-busy");
  }
}

function renderDistribution() {
  const column = distributionCol.value;
  chartTitle.textContent = `${column} 분포`;
  chartCaption.textContent = numeric.includes(column)
    ? "숫자가 어느 구간에 몰려 있는지 살펴보세요. 경계값은 다음 구간에 들어가고, 마지막 구간은 끝값을 포함해요."
    : "각 항목에 속하는 데이터 행의 개수예요.";
  runChart({ mode: "distribution", column }, result => renderBars(result.entries, "행"));
}

function renderGroup() {
  const group = groupCol.value;
  const value = valueCol.value;
  const choices = numeric.filter(column => column !== value && column !== group);
  if (!value || !choices.includes(denominator)) denominator = "";
  const base = denominator;
  const sampleCase = dataset.example && value === accident && choices.includes(workplaces) && choices.includes(workers);
  const unit = !value ? "행" : dataset.example && value === accident ? "건" : "";
  chartTitle.textContent = value ? `${group}별 ${value}` : `${group}별 데이터 행 개수`;
  chartCaption.textContent = value ? `그룹별 ${value} 합계` : "같은 그룹에 속한 CSV 행을 세었어요. 한 행이 무엇을 뜻하는지 확인하세요.";
  get("guide-intro").textContent = sampleCase
    ? "재해가 많이 집계된 그룹에는 사업장이나 근로자가 더 많을 수 있어요. 같은 기간과 범위의 분모를 골라 다시 비교해 보세요."
    : "그룹에 속한 사업장이나 근로자가 많으면 건수도 커질 수 있어요. 같은 기간과 범위에서 집계한 분모로 나누어 다시 비교해 보세요.";
  get("example-metrics").hidden = !sampleCase;
  for (const button of get("example-metrics").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.metric === base));
  }
  get("custom-metrics").hidden = sampleCase || !value || !choices.length;
  setOptions(denomCol, choices, base, "분모 선택 안 함 · 합계");
  let detail = "같은 사업장이나 근로자가 여러 행에 반복되면 분모가 중복될 수 있어요. 집계 범위를 먼저 확인하세요.";
  if (!value) {
    detail = "이 화면은 행 개수를 보여줘요. 비교할 건수 열과 사업장 수·근로자 수 같은 분모 열이 있는지 먼저 확인하세요.";
  } else if (!choices.length) {
    detail = "선택할 수 있는 분모 열이 없어요. 같은 기간, 지역, 그룹 기준으로 집계된 사업장 수나 근로자 수를 찾아보세요.";
  } else if (sampleCase && !base) {
    detail = "두 분모를 차례로 눌러 가장 높은 그룹이 바뀌는지 확인해 보세요.";
  }
  get("guide-detail").textContent = detail;
  runChart({ mode: "group", group, value, denominator: base }, result => {
    if (base) chartCaption.textContent = `${result.perTitle} · ${value} 합계 ÷ ${base} 합계 × 1,000`;
    if (sampleCase && base && result.rawFirst && result.entries.length) {
      get("guide-detail").textContent = `예시에서 재해 합계가 가장 큰 그룹은 ${result.rawFirst}, ${result.perTitle} 재해 건수가 가장 큰 그룹은 ${result.entries[0].label}이에요.`;
    }
    renderBars(result.entries, unit);
  });
}

function renderChart() {
  if (!dataset) return;
  const comparing = mode === "group";
  const distributing = mode === "distribution";
  const building = mode === "builder";
  get("group-tab").setAttribute("aria-pressed", String(comparing));
  get("distribution-tab").setAttribute("aria-pressed", String(distributing));
  get("builder-tab").setAttribute("aria-pressed", String(building));
  get("group-controls").hidden = !comparing;
  get("distribution-controls").hidden = !distributing;
  get("builder-controls").hidden = !building;
  get("denominator-guide").hidden = !comparing;
  if (building) {
    builder.render();
    return;
  }
  if (comparing) renderGroup();
  else renderDistribution();
}

function captureView() {
  return {
    mode,
    group: groupCol.value,
    value: valueCol.value,
    distribution: distributionCol.value,
    denominator,
    builder: builder.getState(),
    columnGuide: columnGuide.getState(),
    dataOpen: get("data-preview").open,
    valuesOpen: get("chart-values").open,
  };
}

async function persistWorkspace(replaceFile = false) {
  if (!workspaceReady) return;
  const view = captureView();
  const fingerprint = JSON.stringify(view);
  if (!replaceFile && fingerprint === workspaceFingerprint) return;
  workspaceFingerprint = fingerprint;
  const key = activeSession;
  const record = { sourceId: workspaceSourceId, file: workspaceFile, view };
  uncommitted.set(key, record);
  if (replaceFile) updateStatus(workspaceStatus, "이 과제에 작업을 저장하고 있어요.");
  try {
    await writeWorkspace(key, record, replaceFile);
    if (uncommitted.get(key) !== record) return;
    uncommitted.delete(key);
    if (activeSession === key) {
      const message = replaceFile && record.file ? "이 과제에 데이터와 그래프 설정을 저장했어요." : defaultWorkspaceStatus;
      updateStatus(workspaceStatus, message);
    }
  } catch (error) {
    if (activeSession !== key || uncommitted.get(key) !== record) return;
    const message = error.name === "QuotaExceededError"
      ? "브라우저 저장 공간이 부족해 이 작업을 저장하지 못했어요. 이 페이지를 열어 두면 작업을 계속할 수 있어요."
      : "이 작업을 브라우저에 저장하지 못했어요. 이 페이지를 열어 두면 작업을 계속할 수 있어요.";
    updateStatus(workspaceStatus, message, true);
  }
}

function updateChart() {
  renderChart();
  persistWorkspace();
}

for (const chartMode of ["group", "distribution", "builder"]) {
  get(`${chartMode}-tab`).addEventListener("click", () => {
    mode = chartMode;
    updateChart();
  });
}
for (const control of [groupCol, valueCol, distributionCol]) control.addEventListener("change", updateChart);
for (const panel of ["data-preview", "chart-values"]) {
  get(panel).addEventListener("toggle", () => persistWorkspace());
}

denomCol.addEventListener("change", () => {
  denominator = denomCol.value;
  updateChart();
});
get("example-metrics").addEventListener("click", event => {
  const button = event.target.closest("[data-metric]");
  if (!button) return;
  denominator = button.dataset.metric;
  updateChart();
});

function stopUpload() {
  upload?.close();
  upload = undefined;
  fileInput.value = "";
}

async function loadWorkspaceCsv(file, message) {
  updateStatus(dataStatus, message);
  let job;
  try {
    job = startCsv(file, percent => {
      if (upload === job) updateStatus(dataStatus, `${message} ${percent}%`);
    });
    upload = job;
    const data = await job.ready;
    if (upload === job) return data;
    data.close();
  } catch (error) {
    if (upload !== job) return null;
    job?.close();
    throw error;
  } finally {
    if (upload === job) upload = undefined;
  }
  return null;
}

function updateDataActions() {
  get("export-report-pdf").disabled = !workspaceReady || !dataset || reportInProgress;
  get("export-report-docx").disabled = !workspaceReady || !dataset || reportInProgress;
}
function setWorkspaceReady(ready) {
  workspaceReady = ready;
  get("explore").inert = !ready;
  get("upload-button").disabled = !ready;
  get("example-button").disabled = !ready;
  updateDataActions();
}

async function restoreWorkspace(key) {
  const request = ++workspaceRequest;
  ++fileOperation;
  stopUpload();
  setWorkspaceReady(false);
  dataset?.close();
  dataset = undefined;
  columnGuide.setDataset(undefined);
  quality.setDataset(undefined);
  chartRequest++;
  chart.removeAttribute("aria-busy");
  get("data-heading").textContent = "탐색 작업 불러오는 중";
  get("data-meta").textContent = "";
  get("data-context").textContent = "";
  get("data-table").replaceChildren();
  get("denominator-guide").hidden = true;
  chartTitle.textContent = "";
  chartCaption.textContent = "";
  chart.replaceChildren(element("p", "chart-empty", "저장된 작업을 확인하고 있어요."));
  clearChartTable();
  coverage([]);
  updateStatus(dataStatus, "");
  updateStatus(workspaceStatus, defaultWorkspaceStatus);

  let record;
  try {
    record = uncommitted.get(key) ?? await readWorkspace(key);
  } catch {
    if (request === workspaceRequest) {
      updateStatus(workspaceStatus, "이 브라우저에서 저장된 작업을 확인하지 못했어요.", true);
    }
  }
  if (request !== workspaceRequest) return;

  let restoredData;
  if (record?.file) {
    try {
      restoredData = await loadWorkspaceCsv(record.file, "저장한 데이터를 불러오고 있어요.");
    } catch {
      if (request !== workspaceRequest) return;
      record = null;
      updateStatus(dataStatus, "저장된 데이터를 읽지 못했어요. 파일을 다시 불러와 주세요.", true);
    }
    if (request !== workspaceRequest) {
      restoredData?.close();
      return;
    }
  }

  workspaceFile = record?.file ?? null;
  workspaceSourceId = record?.sourceId ?? null;
  useDataset(restoredData ?? exampleDataset(), record?.view);
  workspaceFingerprint = JSON.stringify(captureView());
  setWorkspaceReady(true);
  if (record) {
    updateStatus(dataStatus, record.file ? "저장한 데이터와 그래프 설정을 불러왔어요." : "저장한 그래프 설정을 불러왔어요.");
    if (uncommitted.get(key) === record) {
      updateStatus(workspaceStatus, "이 페이지에 남아 있는 작업을 불러왔어요. 브라우저 저장이 완료되지 않았을 수 있어요.");
    }
  }
}

get("example-button").addEventListener("click", () => {
  ++fileOperation;
  stopUpload();
  workspaceFile = null;
  workspaceSourceId = null;
  useDataset(exampleDataset(), { mode: mode === "builder" ? mode : "group", builder: { kind: builder.getState().kind } });
  updateDataActions();
  updateStatus(dataStatus, "가상 예시 데이터를 불러왔어요.");
  persistWorkspace(true);
  get("sample-data-options").open = false;
  const dataCard = get("data");
  dataCard.focus({ preventScroll: true });
  dataCard.scrollIntoView({ block: "start" });
});
get("upload-button").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  if (!file || !workspaceReady) return;
  const request = workspaceRequest;
  const operation = ++fileOperation;
  stopUpload();
  const isXlsx = /\.xlsx$/i.test(file.name);
  if (!isXlsx && !/\.csv$/i.test(file.name)) {
    updateStatus(dataStatus, "CSV 또는 XLSX 파일을 선택해 주세요.", true);
    return;
  }
  const maxMb = isXlsx ? 15 : 100;
  if (file.size > maxMb * 1024 * 1024) {
    updateStatus(dataStatus, `${isXlsx ? "XLSX" : "CSV"} 파일은 최대 ${maxMb}MB까지 불러올 수 있어요.`, true);
    return;
  }
  try {
    if (isXlsx) updateStatus(dataStatus, "XLSX의 첫 워크시트를 읽고 있어요.");
    const parsedFile = isXlsx ? await xlsxToCsv(file) : file;
    if (operation !== fileOperation || request !== workspaceRequest) return;
    const data = await loadWorkspaceCsv(parsedFile, "표 데이터를 읽고 있어요.");
    if (!data) return;
    if (operation !== fileOperation || request !== workspaceRequest) return data.close();
    workspaceFile = parsedFile;
    workspaceSourceId = crypto.randomUUID();
    useDataset(data, {
      mode,
      builder: { kind: builder.getState().kind },
      columnGuide: { open: columnGuide.getState().open },
    });
    updateDataActions();
    updateStatus(dataStatus, isXlsx ? "XLSX의 첫 워크시트를 불러왔어요." : "CSV를 불러왔어요.");
    persistWorkspace(true);
  } catch (error) {
    if (operation === fileOperation && request === workspaceRequest) updateStatus(dataStatus, error.message, true);
  }
});

for (const kind of ["pdf", "docx"]) {
  get(`export-report-${kind}`).addEventListener("click", async () => {
    if (!dataset || reportInProgress) return;
    const popup = kind === "pdf" ? window.open("", "_blank") : null;
    if (kind === "pdf" && !popup) {
      updateStatus(get("report-status"), "팝업을 허용한 뒤 다시 누르거나 Word를 선택해 주세요.", true);
      return;
    }
    if (popup) popup.document.body.textContent = "보고서를 만들고 있어요.";
    const source = dataset;
    reportInProgress = true;
    updateDataActions();
    updateStatus(get("report-status"), "요약과 해석을 정리하고 있어요.");
    try {
      const report = await buildEdaReport(source);
      if (kind === "pdf") await printReportPdf(report, popup);
      else await downloadReportDocx(report);
      updateStatus(get("report-status"), kind === "pdf" ? "인쇄 창에서 PDF로 저장을 선택해 주세요." : "Word 보고서를 다운로드했어요.");
    } catch (error) {
      popup?.close();
      updateStatus(get("report-status"), `보고서를 만들지 못했어요. ${error.message || ""}`, true);
    } finally {
      reportInProgress = false;
      updateDataActions();
    }
  });
}

const sessionDate = get("session-date");
const sessionTask = get("session-task");
const form = get("note-form");
const observation = get("observation");
const question = get("question");
const noteStatus = get("note-status");
const taskNames = { A: "과제 A", B: "과제 B", 자유: "자유주제" };
try {
  const customTasks = JSON.parse(localStorage.getItem("eda-portfolio:tasks") || "[]");
  for (const task of customTasks) if (task?.id && task?.name) taskNames[task.id] = task.name;
} catch {}
const taskSelect = sessionTask;
const newTaskName = get("new-task-name");
const addTask = get("add-task");
const memberId = "local-demo";
function renderTaskOptions(selected = taskSelect.value) {
  taskSelect.replaceChildren(...Object.entries(taskNames).map(([value, label]) => {
    const option = document.createElement("option"); option.value = value; option.textContent = label; return option;
  }));
  if (taskNames[selected]) taskSelect.value = selected;
}
function saveCustomTasks() {
  try { localStorage.setItem("eda-portfolio:tasks", JSON.stringify(Object.entries(taskNames).filter(([id]) => !["A", "B", "자유"].includes(id)).map(([id, name]) => ({ id, name })))); } catch {}
}
addTask.addEventListener("click", () => {
  const name = newTaskName.value.trim();
  if (!name) { newTaskName.focus(); return; }
  const id = `custom-${crypto.randomUUID()}`;
  taskNames[id] = name;
  saveCustomTasks(); renderTaskOptions(id); newTaskName.value = ""; switchSession();
});
const notePrefix = "eda-portfolio:session:";
const drafts = new Map();
const memory = new Map();
let editing = "";
let activeSession;

function todayInKorea() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function getSession() {
  if (memory.has(activeSession)) return memory.get(activeSession);
  try {
    const stored = JSON.parse(localStorage.getItem(activeSession));
    if (stored && Array.isArray(stored.notes)) return stored;
  } catch {
    // The current session still works in memory when browser storage is unavailable.
  }
  return { notes: [], chosen: "" };
}

function writeSession(value, message) {
  try {
    localStorage.setItem(activeSession, JSON.stringify(value));
    memory.delete(activeSession);
    updateStatus(noteStatus, message);
  } catch {
    memory.set(activeSession, value);
    updateStatus(noteStatus, "브라우저 저장 공간을 쓸 수 없어요. 페이지를 닫기 전에 기록을 내보내세요.", true);
  }
  renderNotes();
}

function getMember() {
  const name=String(new FormData(form).get("member")||"").trim();
  if(name) localStorage.setItem("eda-portfolio:member-name",name);
  return name;
}

function setMember(member) {
  get("member-name").value = member || localStorage.getItem("eda-portfolio:member-name") || "";
}

function restoreForm(draft) {
  form.reset();
  setMember(draft?.member);
  observation.value = draft?.observation ?? "";
  question.value = draft?.question ?? "";
  editing = draft?.editing ?? "";
  get("save-note").textContent = editing ? "수정 저장" : "기록 저장";
  get("cancel-edit").hidden = !editing;
}

function switchSession() {
  if (!sessionDate.value) sessionDate.value = todayInKorea();
  const next = `${notePrefix}${sessionDate.value}:${sessionTask.value}`;
  if (activeSession === next) return;
  if (activeSession) {
    drafts.set(activeSession, { member: getMember(), observation: observation.value, question: question.value, editing });
  }
  activeSession = next;
  try {
    localStorage.setItem(lastSessionKey, JSON.stringify({ date: sessionDate.value, task: sessionTask.value }));
  } catch {
    // Task selection is available without persistence.
  }
  restoreForm(drafts.get(activeSession));
  updateStatus(noteStatus, "");
  renderNotes();
  restoreWorkspace(activeSession);
}

function renderNotes() {
  const session = getSession();
  const notes = get("note-list");
  const picked = session.notes.find(note => note.id === session.chosen);
  const chosen = get("chosen-question");
  chosen.hidden = !picked;
  if (picked) chosen.replaceChildren(element("h4", "", "함께 고른 다음 질문"), element("p", "", picked.question));
  get("note-count").textContent = `${format(session.notes.length)}개 기록`;
  get("export-notes").disabled = session.notes.length === 0;
  if (!session.notes.length) {
    notes.replaceChildren(element("p", "note-empty", "첫 관찰과 질문을 남겨 보세요."));
    return;
  }
  const entries = session.notes.map(note => {
    const article = element("article", "note-entry");
    const heading = element("h4", "entry-author", note.member);
    const context = element("p", "entry-context", note.context);
    const fact = element("p", "", `관찰 · ${note.observation}`);
    const followup = element("p", "", `질문 · ${note.question}`);
    const actions = element("div", "entry-actions");
    const pick = element("button", "text-button", picked?.id === note.id ? "선정 취소" : "다음 질문으로 선정");
    pick.type = "button";
    pick.addEventListener("click", () => {
      const current = getSession();
      current.chosen = current.chosen === note.id ? "" : note.id;
      writeSession(current, current.chosen ? "함께 고른 질문을 저장했어요." : "질문 선정을 취소했어요.");
      get("note-list").children[session.notes.indexOf(note)]?.querySelector("button")?.focus();
    });
    const edit = element("button", "text-button", "수정");
    edit.type = "button";
    edit.setAttribute("aria-label", `팀원 ${note.member} 기록 수정`);
    edit.addEventListener("click", () => {
      restoreForm({ ...note, editing: note.id });
      observation.focus();
    });
    const liked = (note.likes || []).includes(memberId);
    const like = element("button", "text-button like-button", `👍 좋아요 ${format((note.likes || []).length)}`);
    like.type = "button"; like.setAttribute("aria-pressed",String(liked));
    like.addEventListener("click",()=>{ const current=getSession(); const target=current.notes.find(item=>item.id===note.id); if(!target)return; target.likes=target.likes||[]; target.likes=target.likes.includes(memberId)?target.likes.filter(id=>id!==memberId):[...target.likes,memberId]; writeSession(current,target.likes.includes(memberId)?"좋아요를 표시했어요.":"좋아요를 취소했어요."); });
    actions.append(like, pick);
    if (note.ownedByMe !== false) actions.append(edit);
    article.append(heading, context, fact, followup, actions);
    return article;
  });
  notes.replaceChildren(...entries);
}

form.addEventListener("submit", event => {
  event.preventDefault();
  const fact = observation.value.trim();
  const followup = question.value.trim();
  const member = getMember();
  if (!member || !fact || !followup) {
    updateStatus(noteStatus, "작성자 닉네임, 관찰한 사실과 다음 질문을 모두 적어 주세요.", true);
    (!member ? get("member-name") : fact ? question : observation).focus();
    return;
  }
  const session = getSession();
  const oldIndex = session.notes.findIndex(note => note.id === editing);
  const oldNote = session.notes[oldIndex];
  const note = {
    id: oldNote?.id ?? crypto.randomUUID(),
    member,
    observation: fact,
    question: followup,
    likes: oldNote?.likes ?? [],
    ownedByMe: true,
    context: oldNote?.context ?? [dataset?.name, chartTitle.textContent, chartCaption.textContent.split(" · ")[0],
      workspaceReady && mode === "builder" ? get("row-summary").textContent : ""].filter(Boolean).join(" · "),
  };
  if (oldNote) session.notes[oldIndex] = note;
  else session.notes.push(note);
  writeSession(session, oldNote ? "기록을 수정했어요." : "관찰과 질문을 저장했어요.");
  restoreForm({ member });
  observation.focus({ preventScroll: true });
});

get("cancel-edit").addEventListener("click", () => {
  restoreForm({ member: getMember() });
  observation.focus();
});

get("export-notes").addEventListener("click", () => {
  const session = getSession();
  const chosen = session.notes.find(note => note.id === session.chosen);
  const task = taskNames[sessionTask.value];
  const lines = [`EDA 팀 탐색 노트 · ${sessionDate.value} · ${task}`];
  if (chosen) lines.push("", "함께 고른 다음 질문", chosen.question);
  for (const note of session.notes) {
    lines.push("", `${note.member} · 좋아요 ${(note.likes||[]).length}개 · ${note.context}`, `관찰 · ${note.observation}`, `질문 · ${note.question}`);
  }
  const url = URL.createObjectURL(new Blob(["\uFEFF", lines.join("\n"), "\n"], { type: "text/plain;charset=utf-8" }));
  const link = element("a");
  link.href = url;
  link.download = `EDA_팀_탐색_노트_${sessionDate.value}_${task.replaceAll(" ", "_")}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  updateStatus(noteStatus, "오늘의 기록을 텍스트 파일로 내보냈어요.");
});

renderTaskOptions();
sessionDate.value = todayInKorea();
try {
  const remembered = JSON.parse(localStorage.getItem(lastSessionKey));
  if (typeof remembered?.date === "string") sessionDate.value = remembered.date;
  const rememberedTask = remembered?.task ?? localStorage.getItem("eda-portfolio:task");
  if (Object.hasOwn(taskNames, rememberedTask)) sessionTask.value = rememberedTask;
} catch {
  // The first task is selected when browser storage is unavailable.
}
for (const control of [sessionDate, sessionTask]) control.addEventListener("change", switchSession);
window.addEventListener("storage", event => {
  if (event.key === activeSession && !memory.has(activeSession)) renderNotes();
});
const builder = setupChartBuilder({ get, element, setOptions, format, runChart, onChange: persistWorkspace });
const quality = setupDataQuality({ get, format, updateStatus, setOptions, renderTable });
const columnGuide = setupColumnGuide({ get, format, updateStatus, setOptions, renderTable, onChange: persistWorkspace });
switchSession();
