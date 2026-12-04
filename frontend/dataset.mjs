import { analyze } from "./analysis.mjs";
import { numericColumns, sampleData } from "./data.mjs";
import { findDuplicateGroups, findQualityRows, inspectDuplicates, inspectQuality } from "./quality.mjs?v=1.2.1";
import { profileColumns } from "./column-profile.mjs?v=1.4.5";

export function exampleDataset() {
  const data = { ...sampleData, numeric: numericColumns(sampleData) };
  let report;
  let duplicateReport;
  let profiles;
  const quality = () => report ??= inspectQuality(data);
  return {
    ...data,
    rowCount: data.rows.length,
    preview: data.rows.slice(0, 8),
    readRows: (start, end) => Promise.resolve(data.rows.slice(start, end)),
    async columnProfiles() { return profiles ??= profileColumns(data); },
    async inspectQuality() { return quality(); },
    async qualityRows(query) { return findQualityRows(data, quality(), query); },
    async inspectDuplicates() {
      const report = duplicateReport ??= inspectDuplicates(data);
      return { ...report.summary, first: findDuplicateGroups(data, report, { start: 0, limit: 50 }).matches };
    },
    async duplicateRows(query) { return findDuplicateGroups(data, duplicateReport ??= inspectDuplicates(data), query); },
    async chart(settings) {
      const result = analyze(data, settings);
      if (result.table) result.table.first = result.table.read(0, 100);
      return result;
    },
    close() {},
  };
}

function cancelled() {
  return new DOMException("새 요청이 이전 요청을 대체했어요.", "AbortError");
}

export function startCsv(file, onProgress) {
  const worker = new Worker(new URL("./dataset-worker.mjs?v=1.4.5", import.meta.url), { type: "module" });
  const pending = new Map();
  let sequence = 0;
  let closed = false;
  let activeChart = false;
  let queuedChart;
  function request(type, payload) {
    if (closed) return Promise.reject(cancelled());
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, type, payload });
    });
  }
  function close(error = cancelled()) {
    if (closed) return;
    closed = true;
    worker.terminate();
    for (const job of pending.values()) job.reject(error);
    pending.clear();
    if (queuedChart) queuedChart.reject(error);
    queuedChart = undefined;
  }
  worker.addEventListener("message", ({ data }) => {
    if (data.progress !== undefined) {
      onProgress(data.progress);
      return;
    }
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    if (data.error) job.reject(new Error(data.error));
    else job.resolve(data.value);
  });
  worker.addEventListener("error", () => close(new Error("브라우저에서 CSV 작업을 계속할 수 없어요. 파일을 다시 불러와 주세요.")));

  async function runChart({ settings, resolve, reject }) {
    activeChart = true;
    try {
      const result = await request("chart", settings);
      if (result.table) {
        const { id } = result.table;
        result.table.read = (start, size) => request("table", { table: id, start, size });
      }
      resolve(result);
    } catch (error) {
      reject(error);
    } finally {
      activeChart = false;
      if (queuedChart) {
        const next = queuedChart;
        queuedChart = undefined;
        runChart(next);
      }
    }
  }

  function chart(settings) {
    if (closed) return Promise.reject(cancelled());
    return new Promise((resolve, reject) => {
      const job = { settings, resolve, reject };
      if (activeChart) {
        if (queuedChart) queuedChart.reject(cancelled());
        queuedChart = job;
      } else runChart(job);
    });
  }

  const ready = request("load", file).then(meta => ({
    ...meta,
    chart,
    readRows: (start, end) => request("rows", { start, end }),
    columnProfiles: () => request("column-profiles"),
    inspectQuality: () => request("quality"),
    qualityRows: query => request("quality-rows", query),
    inspectDuplicates: () => request("duplicates"),
    duplicateRows: query => request("duplicate-rows", query),
    close,
  }));
  return { ready, close };
}
