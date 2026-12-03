import assert from 'node:assert/strict';
import { test } from 'node:test';
import { automaticDefinition } from '../frontend/column-guide.mjs';

test('정의표의 영어 컬럼명이 여러 표현에서도 한국어로 읽힌다', () => {
  for (const [head, ko] of [
    ['segment','그룹 구분'], ['CUSTOMER_SEGMENT','고객군'], ['marketSegment','시장 세분'],
    ['segmentID','그룹 식별자'], ['person_age','개인의 나이'], ['order_date','주문일'],
    ['unit_price','단가'], ['total_sales','합계 매출'], ['이익','이익'],
  ]) assert.ok(automaticDefinition(head).meaning.includes(ko), head);
});
test('뜻을 모르는 조각에는 확인 안내를 표시하고 무리하게 추정하지 않는다', () => {
  assert.match(automaticDefinition('customer_froob').meaning, /고객 관련 항목.*뜻은 확인 필요/);
  assert.match(automaticDefinition('froob').meaning, /확인하기 어려운/);
});

test('서로 다른 파일에서 미리 등록되지 않은 영어 단어를 일반 사전으로 풀이한다', async () => {
  const { loadColumnDictionary, browserTranslationAvailability } = await import('../frontend/local-column-dictionary.mjs');
  for (const sample of [
    [['qualification', '자격'], ['accommodation', '숙박']],
    [['municipality', '자치체'], ['unemployment', '실업']],
  ]) {
    const d = await loadColumnDictionary(sample.map(([word]) => word));
    assert.equal(d.incomplete, false);
    for (const [word, expected] of sample) assert.ok(automaticDefinition(word, d).meaning.includes(expected));
  }
  assert.equal(await browserTranslationAvailability({}), 'unavailable');
  assert.equal(await browserTranslationAvailability({availability: async () => 'available', create() {}}), 'available');
});
