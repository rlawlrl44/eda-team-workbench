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
  for (const name of readdirSync(dir)) {
    const contents = readFileSync(new URL(name, dir), "utf8");
    assert.doesNotMatch(contents, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/i);
  }
});
