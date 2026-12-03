import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { exampleDataset } from "../frontend/dataset.mjs";
import { openCsv } from "../frontend/csv.mjs";
import worker, { retentionCutoff, isExpired } from "../api/worker.js";

test("학습용 데이터: 미리보기와 범주별 집계", async () => {
  const data = exampleDataset();
  assert.equal(data.rowCount, 24);
  assert.equal(data.preview.length, 8);
  const result = await data.chart({ mode: "group", group: "사업장 규모", value: "재해발생건수" });
  assert.equal(result.entries.length, 4);
  assert.equal(result.entries.find(entry => entry.label === "5인 미만").value, 420);
});

test("CSV: 브라우저와 동일한 파서로 열과 행을 읽음", async () => {
  const csv = await openCsv(new File(["region,value\nA,100\nB,200\n"], "example.csv"));
  assert.deepEqual(csv.columns, ["region", "value"]);
  assert.equal(csv.rowCount ?? csv.rows?.length, 2);
});

test("7일 경계와 잘못된 날짜", () => {
  const now = Date.parse("2026-01-08T00:00:00.000Z");
  assert.equal(retentionCutoff(now), "2026-01-01T00:00:00.000Z");
  assert.equal(isExpired("2025-12-31T23:59:59.999Z", now), true);
  assert.equal(isExpired(retentionCutoff(now), now), false);
  assert.equal(isExpired("invalid", now), false);
});

test("Worker 예시: 공개 설명만 읽을 수 있고 데이터 쓰기는 없음", async () => {
  const url = "https://example.invalid/retention-policy";
  const response = await worker.fetch(new Request(url));
  assert.deepEqual(await response.json(), { retentionDays: 7, example: true });
  assert.equal((await worker.fetch(new Request(url, { method: "POST" }))).status, 405);
  assert.equal((await worker.fetch(new Request("https://example.invalid/"))).status, 404);
});

test("프런트엔드 모듈에는 서버 요청이 없음", () => {
  const dir = new URL("../frontend/", import.meta.url);
  for (const name of readdirSync(dir, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => entry.parentPath.endsWith("/dictionary") ? `dictionary/${entry.name}` : entry.name)) {
    const contents = readFileSync(new URL(name, dir), "utf8");
    if (/^dictionary\/en-ko-[a-z]+\.mjs$/.test(name)) {
      const match = contents.match(/^\/\/[^\n]*\nexport default (\{[^\n]+\});\n$/);
      assert.ok(match, "dictionary assets must not contain executable instructions");
      assert.ok(Object.values(JSON.parse(match[1])).every(value => typeof value === "string"));
    } else {
      assert.doesNotMatch(contents, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/i);
    }
  }
});

test("가상 CSV에서 중복 위치와 보고서 수치를 확인", async () => {
  const { inspectDuplicates, findDuplicateGroups, inspectQuality } = await import("../frontend/quality.mjs");
  const { buildEdaReport, createReportDocx } = await import("../frontend/report.mjs");
  const f = new File(["지역,장비,검사일,건수\n서울,승강기,2026-11-01,12\n서울,승강기,2026-11-01,12\n부산,승강기,2026-11-02,\n인천,리프트,2026-11-03,3\n"], "예제.csv");
  const data = await openCsv(f);
  const duplicates = inspectDuplicates(data);
  assert.equal(duplicates.summary.redundantRowCount, 1);
  assert.deepEqual(findDuplicateGroups(data, duplicates).matches[0].rows, [1, 2]);
  const { profileColumns } = await import("../frontend/column-profile.mjs");
  const report = await buildEdaReport({ ...data, readRows: (start, end) => data.rows.slice(start, end),
    columnProfiles: () => profileColumns(data), inspectQuality: () => inspectQuality(data), inspectDuplicates: () => duplicates.summary });
  assert.match(JSON.stringify(report), /25%/);
  const raw = new Uint8Array(await createReportDocx(report).arrayBuffer());
  assert.deepEqual([...raw.slice(0, 4)], [80, 75, 3, 4]);
});
