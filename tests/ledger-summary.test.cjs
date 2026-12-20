const test = require('node:test');
const assert = require('node:assert/strict');
const ledger = require('../js/features/ledger/summary-data.js');

function supplement() {
  return {name: '추가 정리.xlsx', sheets: {
    '분류': [['목록','분류','대분류'], ['🏠 주거','지출','고정지출'],
      ['💙 가족용돈','지출','변동지출'], ['🍚 식비','지출','변동지출']],
    '월급': [['월급'], ['월','영호 월급','진영 월급'],
      ...Array.from({length: 12}, (_, i) => [i + 1, 300, 200]),
      ['저축'], ['월','영호 청약','영호 청년도약저축','진영 청약','진영 청년도약저축'],
      ...Array.from({length: 12}, (_, i) => i === 11 ? [12,null,null,null,null] : [i + 1,10,20,10,20])]
  }};
}
function monthly(month = 9) {
  const date = '2026-' + String(month).padStart(2,'0') + '-15';
  return {name: month + '월.xlsx', sheets: {'내역': [
    ['날짜','자산','분류','소분류','내용','금액(원)','수입/지출','메모','화폐'],
    [date,'통장','💵 월급','','월급',500,'수입','','KRW'],
    [date,'통장','💵 부수입','','환급',25,'수입','','KRW'],
    [date,'통장','💵 적금','','적금 만기',40,'수입','','KRW'],
    [date,'통장','🏠 주거','','통신비',50,'지출','','KRW'],
    [date,'통장','💙 가족용돈','','가족용돈',40,'지출','','KRW'],
    [date,'카드','🍚 식비','','식료품',30,'지출','','KRW'],
    [date,'통장','🏠 주거','','청약 납입',20,'지출','','KRW']
  ]}};
}
test('salary and savings come from the payroll sheet and duplicate savings are excluded', () => {
  const parsed = ledger.parseFiles([supplement(), monthly()]);
  const view = ledger.viewMonth(ledger.planImport({}, parsed).merged[9]);
  assert.deepEqual(view.income, {total: 525,yh: 300,jy: 200,extra: 25});
  assert.deepEqual(view.expense, {total: 120,fixed: 50,variable: 70,other: 0});
  assert.deepEqual(view.savings, {total: 60,housing: 20,youth: 40,stock: null});
  assert.equal(view.family, 40);
  assert.equal(view.remaining, 345);
  assert.equal(view.expenseGroups.length, 3);
  assert.ok(view.notes.some(n => n.includes('지출에서 제외')));
  assert.ok(view.notes.some(n => n.includes('적금 수입')));
});
test('unmapped categories remain visible and incomplete months have no remainder', () => {
  const m = monthly(12);
  m.sheets['내역'].push(['2026-12-20','카드','새 분류','','구매',5,'지출','','KRW']);
  const result = ledger.planImport({}, ledger.parseFiles([supplement(),m]));
  const view = ledger.viewMonth(result.merged[12]);
  assert.equal(view.expense.other, 5);
  assert.equal(view.savings.total, null);
  assert.equal(view.remaining, null);
  assert.equal(ledger.viewAll(result.merged).remaining, null);
  assert.ok(view.notes.some(n => n.includes('분류 규칙')));
});
test('existing legacy months are preserved and imported transactions survive a payroll refresh', () => {
  const legacy = {hasData: true, income: {total: 100}};
  const first = ledger.planImport({1: legacy}, ledger.parseFiles([supplement(),monthly()]));
  assert.equal(first.merged[1], legacy);
  assert.ok(first.preserved.includes(1));
  const refreshed = ledger.planImport(first.merged, ledger.parseFiles([supplement()]));
  assert.equal(ledger.viewMonth(refreshed.merged[9]).expense.total, 120);
  assert.equal(refreshed.merged[1], legacy);
  assert.equal(ledger.viewAll(refreshed.merged).remaining, null);
});
test('invalid, duplicate and mixed-month input is rejected before import', () => {
  assert.throws(() => ledger.parseFiles([monthly()]), /정리 파일/);
  assert.throws(() => ledger.parseFiles([supplement(),supplement()]), /하나만/);
  assert.throws(() => ledger.parseFiles([supplement(),monthly(),monthly()]), /중복/);
  const mixed = monthly();
  mixed.sheets['내역'].push(['2026-10-01','카드','🍚 식비','','구매',1,'지출','','KRW']);
  assert.throws(() => ledger.parseFiles([supplement(),mixed]), /여러 달/);
  const invalid = monthly();
  invalid.sheets['내역'][1][0] = '2025-09-15';
  assert.throws(() => ledger.parseFiles([supplement(),invalid]), /날짜/);
});
test('annual totals include all twelve complete months only', () => {
  const files = [supplement(), ...Array.from({length: 11}, (_, i) => monthly(i + 1))];
  const data = ledger.planImport({}, ledger.parseFiles(files)).merged;
  assert.equal(ledger.viewAll(data).remaining, null);
  const complete = supplement();
  complete.sheets['월급'][27] = [12,10,20,10,20];
  const full = ledger.planImport(data, ledger.parseFiles([complete,monthly(12)])).merged;
  assert.equal(ledger.viewAll(full).remaining, 345 * 12);
});
