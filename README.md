# 같이 보는 데이터

> EDA 입문자가 같은 그래프를 읽고, 발견한 사실과 다음 질문을 기록하는 탐색 작업대입니다.

## 공개 데모 실행

[공개 운영 사이트](https://eda-team-workbench.normalinlet64.chatgpt.site)를 사용할 수 있습니다. 이 저장소에는 민감정보와 운영 서버 연결을 제외한 별도 데모를 담았습니다.

```bash
python -m http.server 8000 --bind 127.0.0.1 --directory frontend
```

브라우저에서 [http://127.0.0.1:8000](http://127.0.0.1:8000)을 열고, 예제 데이터를 탐색하거나 학습용 CSV·XLSX를 불러오세요. XLSX는 첫 워크시트를 읽습니다. 범주별 비교·분포·사용자 정의 그래프, 결측값·중복행 검사, 날짜·과제별 탐색 노트와 좋아요를 써 볼 수 있습니다. CSV·XLSX 데이터와 노트는 현재 브라우저에만 저장됩니다. 규칙 기반 한국어 탐색 보고서는 Word(.docx)로 다운로드하거나 브라우저 인쇄 창에서 PDF로 저장할 수 있습니다.

## 설계와 검증

- [아키텍처](docs/architecture.md): 브라우저 분석, 운영팀 동기화 구조, D1·R2의 역할
- [부하 테스트](docs/load-test.md): 비공개 파일럿의 가상 사용자 100명 테스트 기록과 한계
- [개인정보 설계](docs/privacy-design.md): 공개본에서 제외한 항목과 데이터 보관 기준
- [백엔드 예시](api/worker.js): 운영 시스템과 무관한 7일 보존 규칙의 읽기 전용 Worker
- [테스트](tests/demo.test.mjs): 아래 명령으로 실행 (Node.js 24 권장)

```bash
node --test tests/demo.test.mjs
```

운영 사이트에는 닉네임을 사용해 팀을 만들거나 초대 코드로 참여하고, 여러 기기의 팀원들이 과제별 데이터와 노트를 공유하는 기능이 있습니다. 공개 데모에서는 팀 초대·동기화를 비활성화했으며 운영 서버 주소, 운영 소스, 실제 CSV와 팀 기록은 포함하지 않습니다.

## 프로젝트에서 한 일

EDA 입문자가 데이터 분석을 각자 나눠 맡기 전에 같은 그래프를 함께 읽고 질문을 세울 수 있도록 문제와 학습 흐름을 정의했습니다. 파일 검토, 그래프 비교, 탐색 노트 순으로 화면을 구성하고 팀 협업·좋아요·미사용 팀 정리의 요구사항과 검증 기준을 잡았습니다. 코드 구현과 검토에는 ChatGPT/Codex를 보조 도구로 활용했습니다.

## 저작권

Copyright © 2026 chelsea.xixi. All rights reserved. [저작권 안내](COPYRIGHT.md)

### 영한 사전 데이터

[출처 및 CC BY-SA 4.0 안내](frontend/dictionary/ATTRIBUTION.txt). 공개 [KOReader Dicts 영한 사전](https://danielgregorini.github.io/koreader-dicts/en/en-ko/) ZIP을 내려받아 `python scripts/build-column-dictionary.py <ZIP> frontend/dictionary`로 생성할 수 있습니다.
