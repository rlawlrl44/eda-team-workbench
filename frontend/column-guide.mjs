import { boundary } from "./format.mjs";

const summaryHeadings = ["컬럼명", "예시", "자료형", "결측값", "고유값 수"];
const definitionHeadings = ["컬럼명", "의미", "단위", "관측 범위·기준"];
const emptyDefinition = { meaning: "", unit: "", rule: "" };
const accidentDefinitions = new Map([
  ["사업장 규모", { meaning: "근로자 수에 따른 사업장 규모 구간", unit: "명(구간)", type: "순서형 범주" }],
  ["지역", { meaning: "사업장이 속한 가상 지역", unit: "해당 없음" }],
  ["재해발생건수", { meaning: "해당 지역과 규모 구간에서 한 해 동안 집계한 재해 건수", unit: "건" }],
  ["사업장 수", { meaning: "해당 지역과 규모 구간에 속한 사업장 수", unit: "곳", rule: "사업장 1,000곳당 재해 비교의 분모" }],
  ["근로자 수", { meaning: "해당 지역과 규모 구간에 속한 근로자 수", unit: "명", rule: "근로자 1,000명당 재해 비교의 분모" }],
]);
const equipmentDefinitions = new Map([
  ["device number", { meaning: "장치 식별번호", unit: "해당 없음", type: "문자형 (식별자)", rule: "장치마다 고유해야 하는 키", identifier: true }],
  ["device type", { meaning: "기본 설비 유형", unit: "해당 없음", type: "범주형" }],
  ["equipment type", { meaning: "상세 설비 유형", unit: "해당 없음", type: "범주형" }],
  ["device status", { meaning: "장치 상태", unit: "해당 없음", type: "범주형" }],
  ["status date", { meaning: "상태 기록일", unit: "일", date: "MM/DD/YYYY" }],
  ["borough", { meaning: "뉴욕시 자치구", unit: "해당 없음", type: "범주형" }],
  ["periodic latest inspection date", { meaning: "최근 정기 점검일", unit: "일", date: "MM/DD/YYYY" }],
  ["periodic report year", { meaning: "정기 점검 보고연도", unit: "년", type: "수치형 (연도)", year: true }],
  ["latitude", { meaning: "위치의 위도", unit: "도(°)" }],
  ["longitude", { meaning: "위치의 경도", unit: "도(°)" }],
  ["경과일", { meaning: "기준일에서 최근 정기 점검일을 뺀 일수", unit: "일", rule: "유효한 점검일을 기준으로 계산" }],
  ["경과일 구간", { meaning: "경과일을 나눈 구간", unit: "일(구간)", type: "순서형 범주" }],
  ["장기 경과", { meaning: "경과일이 기준을 넘겼는지 표시", unit: "해당 없음", rule: "첨부 안내서의 예시 기준은 경과일 365일 초과" }],
]);

function normalize(name) {
  return name.toLowerCase().replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ").replaceAll("-", " ").replace(/\s*\(파생\)$/, "").trim().replace(/\s+/g, " ");
}

const englishMeaning = new Map([
  ["device", "장치"], ["number", "번호"], ["type", "유형"], ["equipment", "설비"],
  ["status", "상태"], ["date", "날짜"], ["year", "연도"], ["report", "보고"],
  ["periodic", "정기"], ["latest", "최근"], ["inspection", "점검"], ["borough", "자치구"],
  ["latitude", "위도"], ["longitude", "경도"], ["count", "건수"], ["id", "식별자"],
  ["name", "이름"], ["category", "범주"], ["value", "값"], ["amount", "금액"],
  ["total", "합계"], ["filed", "제출"], ["latest", "최근"], ["inspection", "점검"],
  ["accessibility", "접근성"], ["lift", "승강기"], ["platform", "플랫폼"], ["stairway", "계단"],
  ["chair", "의자"], ["location", "위치"], ["coordinate", "좌표"], ["code", "코드"],
  ["report", "보고"], ["periodic", "정기"], ["cat1", "1차 분류"], ["cat5", "5차 분류"],
  ["latest", "최근"], ["filed", "제출된"], ["inspection", "점검"]
]);

function automaticDefinition(name) {
  const normalized = normalize(name);
  const exact = {
    "periodic report year": "정기 점검 결과를 보고한 연도",
    "cat1 report year": "1차 분류 보고서가 작성된 연도",
    "cat1 report filed date": "1차 분류 보고서가 제출된 날짜",
    "cat5 latest report filed date": "5차 분류의 최근 보고서 제출 날짜",
    "periodic latest inspection date": "최근 정기 점검이 이루어진 날짜",
    "device number": "장치마다 부여된 고유 식별번호",
    "device type": "장치의 기본 유형 또는 종류",
    "equipment type": "설비의 상세 유형 또는 종류",
    "device status": "장치의 현재 운영 상태",
    "status date": "장치 상태가 기록된 날짜",
    "borough": "장치가 위치한 뉴욕시 자치구"
  };
  if (exact[normalized]) return { meaning: exact[normalized], unit: "해당 없음" };
  const translated = normalized.split(" ").map(word => englishMeaning.get(word)).filter(Boolean);
  return { meaning: translated.length ? `${translated.join(" ")}에 관한 정보` : "데이터 항목에 기록된 값", unit: "해당 없음" };
}

function definitionsFor(data) {
  if (data.example) return accidentDefinitions;
  const columns = new Set(data.columns.map(normalize));
  const equipment = columns.has("device number") &&
    (columns.has("device type") || columns.has("periodic latest inspection date"));
  if (!equipment) return new Map();
  return new Map(data.columns.map(name => [name, equipmentDefinitions.get(normalize(name))]));
}

function observation(profile, definition) {
  const result = [];
  if (definition.rule) result.push(definition.rule);
  if (profile.date) {
    result.push(profile.date === "월/일 순서 확인 필요" && definition.date ? definition.date : profile.date);
  } else if (profile.min !== null && !definition.identifier) {
    const display = definition.year ? String : boundary;
    const minimum = display(profile.min);
    const maximum = display(profile.max);
    result.push(profile.min === profile.max ? `관측값 ${minimum}` : `관측 범위 ${minimum}~${maximum}`);
  }
  return result.join(" · ");
}

export function setupColumnGuide({ get, format, updateStatus, setOptions, renderTable, onChange }) {
  const panel = get("column-guide");
  const status = get("column-guide-status");
  const results = get("column-guide-results");
  const definitions = get("column-guide-definitions");
  const editor = get("column-guide-editor");
  const column = get("column-guide-column");
  const meaning = get("column-guide-meaning");
  const unit = get("column-guide-unit");
  const rule = get("column-guide-rule");
  const saveStatus = get("column-guide-save-status");
  let dataset;
  let profiles;
  let request;
  let defaults = new Map();
  let overrides = new Map();

  function setDataset(source, saved = {}) {
    dataset = source;
    profiles = undefined;
    request = undefined;
    defaults = source ? definitionsFor(source) : new Map();
    overrides = new Map(Object.entries(saved.definitions ?? {}));
    results.hidden = true;
    definitions.open = false;
    editor.open = false;
    panel.open = saved.open === true;
    updateStatus(status, "");
    updateStatus(saveStatus, "");
    if (panel.open) loadProfiles();
  }

  function getState() {
    return { open: panel.open, definitions: Object.fromEntries(overrides) };
  }

  function definition(name) {
    return { ...emptyDefinition, ...automaticDefinition(name), ...defaults.get(name), ...overrides.get(name) };
  }

  function paintSummary() {
    const rows = dataset.columns.map((name, index) => {
      const profile = profiles[index];
      const info = definition(name);
      const unique = format(profile.distinct) + (profile.distinctCapped ? " 이상" : "");
      const displayType = profile.type.startsWith("수치형") ? profile.type : (info.type ?? profile.type);
      return [name, profile.values.join(", "), displayType, format(profile.missing), unique];
    });
    renderTable(get("column-guide-table"), summaryHeadings, rows, "현재 데이터 컬럼 요약");
    get("column-guide-count-note").hidden = !profiles.some(profile => profile.distinctCapped);
  }

  function paintDefinitions() {
    const rows = dataset.columns.map((name, index) => {
      const info = definition(name);
      return [name, info.meaning, info.unit, observation(profiles[index], info)];
    });
    renderTable(get("column-definition-table"), definitionHeadings, rows, "컬럼 의미와 기준");
  }

  function fillEditor() {
    const info = definition(column.value);
    meaning.value = info.meaning;
    unit.value = info.unit;
    rule.value = info.rule;
    updateStatus(saveStatus, "");
  }

  async function loadProfiles() {
    if (!dataset || profiles || request) return;
    const job = dataset.columnProfiles();
    request = job;
    updateStatus(status, "현재 데이터의 컬럼을 확인하고 있어요.");
    try {
      const found = await job;
      if (request !== job) return;
      profiles = found;
      paintSummary();
      setOptions(column, dataset.columns, dataset.columns[0]);
      fillEditor();
      results.hidden = false;
      updateStatus(status, "");
    } catch {
      if (request === job) updateStatus(status, "컬럼을 확인하지 못했어요. 이 영역을 닫았다가 다시 열어 주세요.", true);
    } finally {
      if (request === job) request = undefined;
    }
  }

  panel.addEventListener("toggle", () => {
    if (panel.open) loadProfiles();
    onChange();
  });
  definitions.addEventListener("toggle", () => {
    if (definitions.open && profiles) paintDefinitions();
  });
  column.addEventListener("change", fillEditor);
  get("column-guide-form").addEventListener("submit", event => {
    event.preventDefault();
    if (!profiles) return;
    overrides.set(column.value, { meaning: meaning.value.trim(), unit: unit.value.trim(), rule: rule.value.trim() });
    paintDefinitions();
    onChange();
    updateStatus(saveStatus, `${column.value} 설명을 적용했어요.`);
  });

  return { setDataset, getState };
}
