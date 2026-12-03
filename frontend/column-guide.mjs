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
  ["device number", { meaning: "뉴욕시 건축국(DOB)이 승강기 장치마다 부여한 식별번호", unit: "해당 없음", type: "문자형 (식별자)", rule: "한 행은 승강기 장치 1대를 나타냄", identifier: true }],
  ["device type", { meaning: "Elevator, Accessibility Lift 등 장치의 상위 유형", unit: "해당 없음", type: "범주형" }],
  ["device status", { meaning: "Active, Removed 등 현재 장치 등록 상태", unit: "해당 없음", type: "범주형" }],
  ["status date", { meaning: "현재 장치 상태가 적용되거나 기록된 날짜", unit: "일", date: "MM/DD/YYYY" }],
  ["equipment type", { meaning: "Electric Elevators, Platform Stairway Chair Lifts 등 세부 설비 종류", unit: "해당 없음", type: "범주형" }],
  ["periodic report year", { meaning: "정기검사 보고서가 제출된 대상 연도", unit: "년", type: "수치형 (연도)", year: true }],
  ["cat1 report year", { meaning: "Category 1 연례 무부하 안전시험 보고 대상 연도", unit: "년", type: "수치형 (연도)", year: true }],
  ["cat1 latest report filed date", { meaning: "가장 최근 Category 1 안전시험 보고서 제출일", unit: "일", date: "MM/DD/YYYY" }],
  ["cat5 latest report filed date", { meaning: "가장 최근 Category 5 정격하중·속도 안전시험 보고서 제출일", unit: "일", date: "MM/DD/YYYY" }],
  ["periodic latest inspection date", { meaning: "가장 최근 정기 육안검사를 실시한 날짜", unit: "일", date: "MM/DD/YYYY" }],
  ["bin", { meaning: "뉴욕시 도시계획국이 건물마다 부여한 건물 식별번호(BIN)", unit: "해당 없음", type: "문자형 (식별자)", identifier: true }],
  ["borough", { meaning: "장치가 설치된 건물의 뉴욕시 자치구", unit: "해당 없음", type: "범주형" }],
  ["house number", { meaning: "장치가 설치된 건물 주소의 번지", unit: "해당 없음", type: "문자형" }],
  ["street name", { meaning: "장치가 설치된 건물 주소의 도로명", unit: "해당 없음", type: "문자형" }],
  ["block", { meaning: "뉴욕시 재무국이 부여한 세금 지도상의 블록 번호", unit: "해당 없음", type: "문자형 (식별자)", identifier: true }],
  ["lot", { meaning: "뉴욕시 재무국이 부여한 세금 지도상의 필지 번호", unit: "해당 없음", type: "문자형 (식별자)", identifier: true }],
  ["postcode", { meaning: "장치가 설치된 건물 주소의 우편번호", unit: "해당 없음", type: "문자형 (식별자)", identifier: true }],
  ["latitude", { meaning: "건물 위치의 위도 좌표", unit: "도(°)" }],
  ["longitude", { meaning: "건물 위치의 경도 좌표", unit: "도(°)" }],
  ["community board", { meaning: "건물이 속한 뉴욕시 커뮤니티 보드(지역행정구) 번호", unit: "해당 없음", type: "범주형" }],
  ["council district", { meaning: "건물이 속한 뉴욕시의회 선거구 번호", unit: "해당 없음", type: "범주형" }],
  ["bbl", { meaning: "자치구·블록·필지를 결합한 뉴욕시 세금 필지 고유번호(BBL)", unit: "해당 없음", type: "문자형 (식별자)", identifier: true }],
  ["census tract (2020)", { meaning: "2020년 미국 인구총조사 기준 센서스 트랙 번호", unit: "해당 없음", type: "범주형" }],
  ["neighborhood tabulation area (nta) (2020)", { meaning: "2020년 기준 뉴욕시 근린지역 통계구역(NTA) 이름", unit: "해당 없음", type: "범주형" }],
  ["경과일", { meaning: "기준일에서 최근 정기 점검일을 뺀 일수", unit: "일", rule: "유효한 점검일을 기준으로 계산" }],
  ["경과일 구간", { meaning: "경과일을 나눈 구간", unit: "일(구간)", type: "순서형 범주" }],
  ["장기 경과", { meaning: "경과일이 기준을 넘겼는지 표시", unit: "해당 없음", rule: "첨부 안내서의 예시 기준은 경과일 365일 초과" }],
]);

function normalize(name) {
  return String(name).replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/\s*\(파생\)$/, "").toLowerCase().replace(/[_.\/\-]+/g, " ").trim().replace(/\s+/g, " ");
}

const koreanTerms = new Map([
  ["segment", "그룹 구분"], ["group", "그룹"], ["class", "분류"], ["category", "범주"],
  ["cohort", "동일 조건 집단"], ["cluster", "군집"], ["tier", "등급"], ["level", "수준"], ["band", "구간"],
  ["customer", "고객"], ["user", "사용자"], ["person", "개인"], ["client", "고객"], ["member", "회원"],
  ["account", "계정"], ["product", "상품"], ["service", "서비스"], ["market", "시장"], ["sales", "매출"],
  ["order", "주문"], ["purchase", "구매"], ["payment", "결제"], ["transaction", "거래"], ["refund", "환불"], ["return", "반품"],
  ["count", "건수"], ["quantity", "수량"], ["qty", "수량"], ["number", "번호"], ["num", "번호"], ["id", "식별자"], ["code", "코드"],
  ["name", "이름"], ["type", "유형"], ["status", "상태"], ["flag", "여부"], ["indicator", "지표"],
  ["date", "날짜"], ["time", "시간"], ["timestamp", "일시"], ["year", "연도"], ["month", "월"], ["week", "주"], ["day", "일"],
  ["start", "시작"], ["end", "종료"], ["created", "생성"], ["updated", "수정"], ["joined", "가입"], ["duration", "기간"],
  ["price", "가격"], ["cost", "비용"], ["amount", "금액"], ["amnt", "금액"], ["balance", "잔액"], ["revenue", "매출"],
  ["profit", "이익"], ["margin", "마진"], ["discount", "할인"], ["tax", "세금"], ["currency", "통화"],
  ["total", "합계"], ["sum", "합계"], ["average", "평균"], ["avg", "평균"], ["mean", "평균"], ["median", "중앙값"],
  ["min", "최솟값"], ["max", "최댓값"], ["score", "점수"], ["rating", "평점"], ["value", "값"],
  ["rate", "비율"], ["ratio", "비율"], ["percent", "비율"], ["pct", "비율"], ["share", "비중"],
  ["region", "지역"], ["location", "위치"], ["address", "주소"], ["country", "국가"], ["city", "도시"],
  ["state", "주 또는 상태"], ["district", "구역"], ["postcode", "우편번호"], ["zip", "우편번호"],
  ["latitude", "위도"], ["longitude", "경도"], ["coordinate", "좌표"], ["borough", "자치구"],
  ["age", "나이"], ["gender", "성별"], ["income", "소득"], ["employment", "고용"], ["emp", "근속"], ["length", "기간"],
  ["home", "주거"], ["ownership", "소유 형태"], ["loan", "대출"], ["intent", "목적"], ["grade", "등급"],
  ["interest", "이자"], ["int", "이자"], ["credit", "신용"], ["cred", "신용"], ["history", "이력"], ["file", "파일·기록"],
  ["device", "장치"], ["equipment", "설비"], ["report", "보고서"], ["periodic", "정기"], ["latest", "최근"],
  ["inspection", "점검"], ["filed", "제출"], ["accessibility", "접근성"], ["lift", "승강기"],
  ["platform", "플랫폼"], ["stairway", "계단"], ["chair", "의자"], ["cat1", "1차 분류"], ["cat5", "5차 분류"],
  ["is", "여부"], ["has", "보유 여부"], ["active", "활성"], ["delivered", "배송 완료"], ["shipping", "배송"],
  ["delivery", "배송"], ["channel", "채널"], ["source", "출처"], ["target", "대상"], ["label", "라벨"],
  ["method", "방식"], ["mode", "방식"], ["priority", "우선순위"], ["version", "버전"], ["rank", "순위"],
  ["description", "설명"], ["comment", "의견"], ["notes", "메모"], ["email", "이메일"], ["phone", "전화번호"],
  ["url", "웹 주소"], ["lat", "위도"], ["lon", "경도"], ["lng", "경도"], ["sku", "상품 관리 코드"],
]);
const exactMeanings = new Map(Object.entries({
  "segment": "그룹 구분: 대상을 특성에 따라 나눈 범주",
  "customer segment": "고객군: 고객을 공통 특성에 따라 나눈 범주",
  "market segment": "시장 세분 그룹: 시장을 공통 특성에 따라 나눈 범주",
  "segment id": "그룹 식별자",
  "segment name": "그룹 이름",
  "product category": "상품 분류",
  "order date": "주문일",
  "created at": "생성 일시",
  "updated at": "수정 일시",
  "sales amount": "매출 금액",
  "unit price": "단가: 상품 1개당 가격",
  "postal code": "우편번호",
  "first name": "이름",
  "last name": "성",
  "is active": "활성 상태인지 여부",
  "periodic report year": "정기 점검 결과를 보고한 연도",
  "cat1 report year": "1차 분류 보고서가 작성된 연도",
  "cat1 report filed date": "1차 분류 보고서가 제출된 날짜",
  "cat5 latest report filed date": "5차 분류의 최근 보고서 제출 날짜",
  "periodic latest inspection date": "최근 정기 점검이 이루어진 날짜",
  "device number": "장치마다 부여된 식별번호",
  "device type": "장치의 기본 유형 또는 종류",
  "equipment type": "설비의 상세 유형 또는 종류",
  "device status": "장치의 현재 운영 상태",
  "status date": "장치 상태가 기록된 날짜",
  "person age": "개인의 나이",
  "person income": "개인 소득",
  "person home ownership": "개인의 주거 소유 형태",
  "person emp length": "개인의 근속 기간",
  "loan intent": "대출을 신청한 목적",
  "loan grade": "대출 등급",
  "loan amnt": "대출 금액",
  "loan int rate": "대출 이자율",
  "loan status": "대출 상태: 상태 코드가 무엇을 뜻하는지는 원본 자료에서 확인",
  "loan percent income": "소득 대비 대출 관련 비율: 분자와 분모의 정의는 원본 자료에서 확인",
  "cb person default on file": "신용평가기관 기록상 과거 채무불이행 여부",
  "cb person cred hist length": "신용평가기관에 기록된 신용거래 이력 기간",
}));
const phrases = new Map([
  ["home ownership", "주거 소유 형태"], ["interest rate", "이자율"], ["customer id", "고객 식별자"],
  ["customer segment", "고객군"], ["market segment", "시장 세분 그룹"], ["unit price", "단가"],
  ["credit score", "신용 점수"], ["zip code", "우편번호"], ["postal code", "우편번호"],
  ["date of birth", "생년월일"], ["in stock", "재고 보유"], ["at risk", "위험군"],
]);

export function automaticDefinition(name) {
  const normalized = normalize(name);
  const exact = exactMeanings.get(normalized);
  if (exact) return { meaning: exact, unit: "해당 없음" };
  const words = normalized.match(/[a-z][a-z0-9]*|[가-힣]+|[0-9]+/g) ?? [];
  const translated = [];
  const unrecognized = [];
  for (let i = 0; i < words.length;) {
    let length = Math.min(3, words.length - i);
    while (length > 1) {
      const phrase = phrases.get(words.slice(i, i + length).join(" "));
      if (phrase) { translated.push(phrase); break; }
      length--;
    }
    if (length > 1) { i += length; continue; }
    const word = words[i++];
    const single = koreanTerms.get(word) ?? (/^[a-z]+s$/.test(word) ? koreanTerms.get(word.slice(0, -1)) : null);
    if (single) translated.push(single);
    else if (/[가-힣0-9]/.test(word) && !/^[a-z]/.test(word)) translated.push(word);
    else if (!["of", "the", "to", "by", "for", "at", "in", "per"].includes(word)) unrecognized.push(word);
  }
  const korean = translated.join(" ");
  const unresolved = unrecognized.slice(0, 4).join(", ");
  return {
    meaning: korean ? (unresolved ? `${korean} 관련 항목 · ‘${unresolved}’ 뜻은 확인 필요` : korean)
      : "컬럼 이름만으로 뜻을 확인하기 어려운 항목",
    unit: "해당 없음",
  };
}

function isEquipmentData(data) {
  const columns = new Set(data.columns.map(normalize));
  return columns.has("device number") &&
    (columns.has("device type") || columns.has("periodic latest inspection date"));
}

function definitionsFor(data) {
  if (data.example) return accidentDefinitions;
  if (!isEquipmentData(data)) return new Map();
  return new Map(data.columns.map(name => [name, equipmentDefinitions.get(normalize(name))]));
}

function observation(profile, definition) {
  const result = [];
  if (definition.rule) result.push(definition.rule);
  if (profile?.date) {
    result.push(profile.date === "월/일 순서 확인 필요" && definition.date ? definition.date : profile.date);
  } else if (profile && profile.min !== null && !definition.identifier) {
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
    get("column-guide-source").hidden = !source || !isEquipmentData(source);
    overrides = new Map(Object.entries(saved.definitions ?? {}));
    results.hidden = true;
    get("column-guide-table").replaceChildren();
    get("column-definition-table").replaceChildren();
    get("column-guide-count-note").hidden = true;
    definitions.open = !!source && saved.definitionsOpen !== false;
    editor.open = false;
    panel.open = saved.open === true;
    updateStatus(status, "");
    updateStatus(saveStatus, "");
    if (source) {
      setOptions(column, source.columns, source.columns[0]);
      results.hidden = false;
      if (definitions.open) paintDefinitions();
      fillEditor();
    }
    if (panel.open) loadProfiles();
  }

  function getState() {
    return { open: panel.open, definitionsOpen: definitions.open, definitions: Object.fromEntries(overrides) };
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
      return [name, info.meaning, info.unit, observation(profiles?.[index], info)];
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
      if (definitions.open) paintDefinitions();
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
    if (definitions.open && dataset) paintDefinitions();
    if (dataset && panel.open) onChange();
  });
  column.addEventListener("change", fillEditor);
  get("column-guide-form").addEventListener("submit", event => {
    event.preventDefault();
    if (!dataset || !column.value) return;
    overrides.set(column.value, { meaning: meaning.value.trim(), unit: unit.value.trim(), rule: rule.value.trim() });
    paintDefinitions();
    onChange();
    updateStatus(saveStatus, `${column.value} 설명을 적용했어요.`);
  });

  return { setDataset, getState };
}
