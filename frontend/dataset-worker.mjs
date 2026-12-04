import { analyze } from "./analysis.mjs";
import { openCsv } from "./csv.mjs";
import { findDuplicateGroups, findQualityRows, inspectDuplicates, inspectQuality } from "./quality.mjs?v=1.2.1";
import { profileColumns } from "./column-profile.mjs?v=1.4.5";

let dataset;
let activeTable;
let qualityReport;
let duplicateReport;
let profiles;

self.addEventListener("message", async ({ data: message }) => {
  const { id, type, payload } = message;
  try {
    let value;
    if (type === "load") {
      let previous = -1;
      dataset = await openCsv(payload, percent => {
        if (percent !== previous) {
          previous = percent;
          self.postMessage({ progress: percent });
        }
      });
      const { rows, ...metadata } = dataset;
      value = metadata;
    } else if (type === "rows") {
      value = dataset.rows.slice(payload.start, payload.end);
    } else if (type === "column-profiles") {
      value = profiles ??= profileColumns(dataset);
    } else if (type === "quality") {
      value = qualityReport ??= inspectQuality(dataset);
    } else if (type === "quality-rows") {
      qualityReport ??= inspectQuality(dataset);
      value = findQualityRows(dataset, qualityReport, payload);
    } else if (type === "duplicates") {
      duplicateReport ??= inspectDuplicates(dataset);
      value = { ...duplicateReport.summary, first: findDuplicateGroups(dataset, duplicateReport, { start: 0, limit: 50 }).matches };
    } else if (type === "duplicate-rows") {
      duplicateReport ??= inspectDuplicates(dataset);
      value = findDuplicateGroups(dataset, duplicateReport, payload);
    } else if (type === "chart") {
      const { table, ...result } = analyze(dataset, payload);
      activeTable = table ? { id, table } : undefined;
      value = result;
      if (table) {
        const { headings, label, size } = table;
        value.table = { headings, label, size, id, first: table.read(0, 100) };
      }
    } else if (type === "table") {
      value = activeTable?.id === payload.table ? activeTable.table.read(payload.start, payload.size) : [];
    } else {
      throw new Error("요청한 데이터를 읽을 수 없어요.");
    }
    self.postMessage({ id, value });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
});
