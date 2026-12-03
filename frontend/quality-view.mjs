import { countFindings } from "./quality.mjs?v=1.2.1";

const typeLabels = { blank: "빈칸", marker: "결측 표기", unknown: "미상 표기", suspect: "숫자 형식 의심" };
const pageSize = 50;

export function setupDataQuality({ get, format, updateStatus, setOptions, renderTable }) {
  const panel = get("data-quality");
  const status = get("quality-status");
  const results = get("quality-results");
  const details = get("quality-details");
  const column = get("quality-column");
  const filter = get("quality-filter");
  const cellTable = get("quality-value-table");
  const pageLabel = get("quality-page-label");
  const previous = get("quality-prev");
  const next = get("quality-next");
  const duplicatePanel = get("duplicate-rows");
  const duplicateStatus = get("duplicate-status");
  const duplicateResults = get("duplicate-results");
  const duplicateTable = get("duplicate-table");
  const duplicatePages = get("duplicate-pages");
  const duplicatePageLabel = get("duplicate-page-label");
  const duplicatePrevious = get("duplicate-prev");
  const duplicateNext = get("duplicate-next");
  let dataset;
  let report;
  let loading;
  let requestNumber = 0;
  let duplicateRequestNumber = 0;
  let starts = [0];
  let page = 0;
  let duplicateSummary;
  let duplicateLoading;
  let duplicatePage = 0;

  function setDataset(source) {
    dataset = source;
    report = undefined;
    loading = undefined;
    requestNumber++;
    duplicateRequestNumber++;
    results.hidden = true;
    duplicateSummary = undefined;
    duplicateLoading = undefined;
    duplicatePage = 0;
    duplicateResults.hidden = true;
    duplicatePages.hidden = true;
    duplicateTable.replaceChildren();
    updateStatus(duplicateStatus, "");
    panel.removeAttribute("aria-busy");
    duplicatePanel.removeAttribute("aria-busy");
    updateStatus(status, "");
    if (panel.open) loadReport();
    if (duplicatePanel.open) loadDuplicates();
  }

  async function loadDuplicates() {
    if (!dataset || duplicateSummary || duplicateLoading) return;
    const source = dataset;
    const job = Promise.resolve().then(() => source.inspectDuplicates());
    duplicateLoading = job;
    duplicatePanel.setAttribute("aria-busy", "true");
    updateStatus(duplicateStatus, "파일 전체에서 완전히 같은 행을 찾고 있어요.");
    try {
      const found = await job;
      if (duplicateLoading !== job) return;
      duplicateSummary = found;
      get("duplicate-overview").textContent = found.groupCount
        ? `중복 그룹 ${format(found.groupCount)}개 · 중복된 전체 행 ${format(found.duplicatedRowCount)}개 · 첫 행을 남기면 정리 가능한 추가 행 ${format(found.redundantRowCount)}개`
        : `데이터 ${format(source.rowCount)}행에서 완전히 같은 행을 찾지 못했어요.`;
      duplicateResults.hidden = false;
      updateStatus(duplicateStatus, "");
      if (found.groupCount) {
        try {
          paintDuplicatePage({ matches: found.first, total: found.groupCount }, 0);
        } catch {
          duplicatePages.hidden = true;
          duplicateTable.replaceChildren();
          updateStatus(duplicateStatus, "중복 개수는 확인했어요. 행 위치는 표시하지 않아요.");
        }
      }
    } catch {
      if (duplicateLoading === job) updateStatus(duplicateStatus, "중복행을 확인하지 못했어요. 이 영역을 닫았다가 다시 열어 주세요.", true);
    } finally {
      if (duplicateLoading === job) {
        duplicateLoading = undefined;
        duplicatePanel.removeAttribute("aria-busy");
      }
    }
  }

  function paintDuplicatePage(answer, start) {
    const rows = answer.matches.map(item => [
      format(item.group),
      item.rows.map(row => format(row)).join(", ") + (item.rowsOmitted ? ` 외 ${format(item.rowsOmitted)}개` : ""),
      format(item.count),
      item.preview,
    ]);
    renderTable(duplicateTable, ["중복 그룹", "같은 데이터 행", "등장 횟수", "행 전체 값"], rows, "완전히 중복된 행 그룹");
    const first = start + 1;
    const last = start + answer.matches.length;
    duplicatePageLabel.textContent = `${format(first)}–${format(last)} / ${format(answer.total)}개 그룹`;
    duplicatePrevious.disabled = duplicatePage === 0;
    duplicateNext.disabled = last >= answer.total;
    get("duplicate-pages").hidden = answer.total <= pageSize;
    const note = answer.matches.some(item => item.shortened) ? " 긴 행 값은 처음 500자까지 표시해요." : "";
    updateStatus(duplicateStatus, `완전히 같은 행 묶음을 찾았어요.${note}`);
  }

  async function loadDuplicatePage() {
    const request = ++duplicateRequestNumber;
    const start = duplicatePage * pageSize;
    duplicatePrevious.disabled = true;
    duplicateNext.disabled = true;
    updateStatus(duplicateStatus, "중복된 행 번호를 불러오고 있어요.");
    try {
      const answer = await dataset.duplicateRows({ start, limit: pageSize });
      if (request !== duplicateRequestNumber) return;
      paintDuplicatePage(answer, start);
    } catch (error) {
      if (request === duplicateRequestNumber) {
        duplicatePages.hidden = true;
        duplicateTable.replaceChildren();
        updateStatus(duplicateStatus, "중복 개수는 확인했어요. 행 위치는 표시하지 않아요.");
      }
    }
  }

  async function loadReport() {
    if (!dataset || report || loading) return;
    const source = dataset;
    const job = source.inspectQuality();
    loading = job;
    panel.setAttribute("aria-busy", "true");
    updateStatus(status, "파일 전체에서 결측값과 확인할 값을 찾고 있어요.");
    try {
      const found = await job;
      if (loading !== job) return;
      report = found;
      updateStatus(status, "");
      const totals = report.totals;
      get("quality-overview").textContent = [
        `데이터 ${format(source.rowCount)}행 기준`,
        `결측 ${format(countFindings(totals, "missing"))}개`,
        `미상 표기 ${format(totals.unknown)}개`,
        `숫자 형식 의심 ${format(totals.suspect)}개`,
      ].join(" · ");
      const headings = ["열", "결측값 합계", "빈칸", "결측 표기", "미상 표기", "숫자 형식 의심"];
      const rows = report.columns.map((counts, index) => [
        source.columns[index],
        format(countFindings(counts, "missing")),
        format(counts.blank),
        format(counts.marker),
        format(counts.unknown),
        format(counts.suspect),
      ]);
      renderTable(get("quality-summary-table"), headings, rows, "열별 결측값과 확인할 값 집계");
      results.hidden = false;
      const first = report.columns.findIndex(counts => countFindings(counts, "all") > 0);
      details.hidden = first < 0;
      if (first >= 0) {
        setOptions(column, source.columns, source.columns[first]);
        filter.value = "all";
        resetPage();
      }
    } catch {
      if (loading === job) updateStatus(status, "값을 확인하지 못했어요. 이 영역을 닫았다가 다시 열어 주세요.", true);
    } finally {
      if (loading === job) {
        loading = undefined;
        panel.removeAttribute("aria-busy");
      }
    }
  }

  function resetPage() {
    page = 0;
    starts = [0];
    loadPage();
  }

  async function loadPage() {
    const request = ++requestNumber;
    const columnIndex = column.selectedIndex;
    const type = filter.value;
    const total = countFindings(report.columns[columnIndex], type);
    const pager = get("quality-pages");
    pager.hidden = total <= pageSize;
    cellTable.replaceChildren();
    cellTable.removeAttribute("tabindex");
    const detailStatus = get("quality-detail-status");
    if (!total) {
      updateStatus(detailStatus, "이 열에서 선택한 유형의 값은 발견되지 않았어요.");
      return;
    }

    updateStatus(detailStatus, "값이 있는 행 번호를 찾고 있어요.");
    previous.disabled = true;
    next.disabled = true;
    try {
      const answer = await dataset.qualityRows({ column: columnIndex, filter: type, start: starts[page], limit: pageSize });
      if (request !== requestNumber) return;
      starts[page + 1] = answer.next;
      const first = page * pageSize + 1;
      const last = first + answer.matches.length - 1;
      pageLabel.textContent = `${format(first)}–${format(last)} / ${format(total)}개`;
      previous.disabled = page === 0;
      next.disabled = last >= total;
      const rows = answer.matches.map(({ row, value, type }) => [
        format(row), column.value, value === "" ? "(빈칸)" : value, typeLabels[type],
      ]);
      renderTable(cellTable, ["데이터 행", "열", "실제 값", "유형"], rows, "확인할 값과 위치");
      const note = answer.matches.some(row => row.shortened) ? " 긴 값은 처음 300자까지 표시해요." : "";
      updateStatus(detailStatus, `선택한 조건에서 ${format(total)}개를 찾았어요.${note}`);
    } catch {
      if (request === requestNumber) updateStatus(detailStatus, "값의 위치를 확인하지 못했어요. 열이나 유형을 다시 선택해 주세요.", true);
    }
  }

  panel.addEventListener("toggle", () => {
    if (panel.open) loadReport();
  });
  duplicatePanel.addEventListener("toggle", () => {
    if (duplicatePanel.open) loadDuplicates();
  });
  column.addEventListener("change", resetPage);
  filter.addEventListener("change", resetPage);
  for (const [button, offset] of [[previous, -1], [next, 1]]) {
    button.addEventListener("click", () => {
      page += offset;
      loadPage();
    });
  }
  for (const [button, offset] of [[duplicatePrevious, -1], [duplicateNext, 1]]) {
    button.addEventListener("click", () => {
      duplicatePage += offset;
      loadDuplicatePage();
    });
  }

  return { setDataset };
}
