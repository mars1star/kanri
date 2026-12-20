import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTargetUpdate, buildBatchEntries, parseOptionalCount, presetDraft, presetCounts, presetPreview, fillCurrent } from '../src/bulkDraft.ts';

const inventory = () => ({
  places: [{ id: 'a', name: '教室' }, { id: 'b', name: '体育館' }],
  items: [{ id: 'desk', name: '机', unit: '台' }, { id: 'chair', name: '椅子', unit: '脚' }],
  counts: { a: { desk: 12, chair: 20 }, b: { desk: 8 } },
  targets: { a: { desk: 10, chair: 25 }, b: { desk: 30 } },
});

test('目標の空欄は保持し、入力した0と数値だけを反映する', () => {
  const data = inventory();
  const original = structuredClone(data);
  const result = buildTargetUpdate(data, { a: { desk: '', chair: '0' }, b: { chair: '１５' } });
  assert.equal(result.changed, true);
  assert.deepEqual(result.targets, { a: { desk: 10, chair: 0 }, b: { desk: 30, chair: 15 } });
  assert.deepEqual(data, original);
});

test('全て空欄、入力の取り消し、同じ目標値では変更しない', () => {
  for (const draft of [{}, { a: { chair: '' } }, { a: { desk: '10' } }]) {
    assert.deepEqual(buildTargetUpdate(inventory(), draft), { targets: inventory().targets, changed: false });
  }
});

test('個数は空欄を除外し、明示した0だけを0に設定する', () => {
  const data = inventory();
  assert.deepEqual(buildBatchEntries(data, 'a', { desk: '', chair: '0' }, 'adjust'), [{ item: 'chair', quantity: 0 }]);
  assert.deepEqual(buildBatchEntries(data, 'a', {}, 'adjust'), []);
  assert.deepEqual(buildBatchEntries(data, 'a', { desk: '12' }, 'adjust'), []);
  assert.deepEqual(buildBatchEntries(data, 'a', { desk: '3', chair: '' }, 'transfer'), [{ item: 'desk', quantity: 3 }]);
});

test('再取得した目標に変更を重ね、未入力の値を上書きしない', () => {
  const data = inventory();
  data.targets.b.desk = 45;
  assert.equal(buildTargetUpdate(data, { a: { chair: '5' } }).targets.b.desk, 45);
});

test('空欄と0を区別し、範囲外や不正な数値を保存しない', () => {
  assert.equal(parseOptionalCount(' '), undefined);
  assert.equal(parseOptionalCount('０'), 0);
  assert.equal(parseOptionalCount('99,999'), 99999);
  for (const value of ['-1', '1.5', '100000', 'NaN', '1e3']) assert.throws(() => parseOptionalCount(value));
});

test('事前設定は現在と同じ値も保存し、空欄・全角数字・明示した0を区別する', () => {
  const data = inventory();
  const before = structuredClone(data);
  const counts = presetCounts(data, {a:{desk:'12',chair:'０'}, b:{desk:' ',chair:'９９，９９９'}});
  assert.deepEqual(counts, {a:{desk:12,chair:0},b:{chair:99999}});
  assert.deepEqual(presetCounts(data, presetDraft(counts)), counts);
  assert.deepEqual(data, before);
});

test('空の設定・誤入力・削除済みの場所や備品を保存しない', () => {
  for (const raw of ['', '  ', '100000', '1,5', ',', '-1', '1e3', '1.5']) {
    assert.throws(() => presetCounts(inventory(), {a:{chair:raw}}));
  }
  for (const draft of [{c:{desk:'2'}}, {a:{tent:'2'}}]) assert.throws(() => presetCounts(inventory(),draft));
});

test('現在数のコピーは指定した範囲の空欄だけを埋める', () => {
  const draft = {a:{desk:'0',chair:' '}, b:{desk:'5'}};
  assert.deepEqual(fillCurrent(inventory(), draft, 'a'), {a:{desk:'0',chair:'20'},b:{desk:'5'}});
  assert.deepEqual(fillCurrent(inventory(), draft, ''), {a:{desk:'0',chair:'20'},b:{desk:'5',chair:'0'}});
  assert.equal(draft.a.chair,' ');
});

test('プレビューは変更のある項目だけを場所ごとに表示する', () => {
  const data = inventory();
  const preset = {name:'当日', id:'1', counts:{a:{chair:0,desk:12},b:{chair:7}}};
  const rows = presetPreview(data, preset,'');
  assert.deepEqual(rows.map(g => g.place.id), ['a','b']);
  assert.deepEqual(rows[0].rows, [{item:data.items[1],before:20,after:0}]);
  assert.deepEqual(presetPreview(data, preset,'b'),[rows[1]]);
  data.counts.b.chair = 7;
  assert.deepEqual(presetPreview(data, preset,'b'),[]);
});
