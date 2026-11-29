const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const start = app.indexOf('    renderSubscriptions() {');
const end = app.indexOf('    renderSubscriptionTypeChips(', start);
assert.ok(start >= 0 && end > start);
const render = 'Object.assign(UI, {' + app.slice(start, end) + '});';
const listOrder = fs.readFileSync(path.join(__dirname, '../js/list-order.js'), 'utf8');
const rows = Object.freeze([
  ['paused-new', 50, false, '2030-12-01'],
  ['coupang-active-past-expiry', 10, true, '2020-01-01'],
  ['active-current', 40, true, '2030-12-01'],
  ['paused-old', 20, false, '2020-01-01'],
  ['active-auto', 30, true, '']
].map(([id, createdAt, isActive, expiryDate]) => Object.freeze({
  id, name:id, createdAt, isActive, expiryDate, amount:1000, payDay:1, billingCycle:'monthly'
})));

function harness(mode) {
  const elements = new Map();
  const now = new Date(2026, 10, 29, 12).getTime();
  class FixedDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } }
  const context = {UI:{}, Date:FixedDate, formatKRW:String, escapeHTML:String,
    localStorage:{getItem:() => mode, setItem:() => assert.fail('Rendering must not save')},
    document:{getElementById(id) {
      if (!elements.has(id)) elements.set(id, {innerHTML:'', textContent:'', style:{}});
      return elements.get(id);
    }},
    store:{subscriptions:rows, save:() => assert.fail('Rendering must not save'),
      getSubscriptionStats:() => ({monthlyTotal:3000, activeCount:3, totalCount:5})}
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(listOrder + '\n' + render, context);
  const ids = () => {
    context.UI.renderSubscriptions();
    return Array.from(elements.get('subscriptions-grid').innerHTML
      .matchAll(/<div class="subscription-card[^"]*" data-sub-id="([^"]+)"/g), match => match[1]);
  };
  return {context, ids};
}

for (const mode of ['latest', 'manual']) {
  test(mode + ': subscription status wins over past expiry; group order and source are preserved', () => {
    const h = harness(mode), original = JSON.stringify(rows);
    assert.deepEqual(h.ids(), mode === 'latest'
      ? ['active-current','active-auto','coupang-active-past-expiry','paused-new','paused-old']
      : ['coupang-active-past-expiry','active-current','active-auto','paused-new','paused-old']);
    assert.equal(h.context.store.subscriptions, rows);
    assert.equal(JSON.stringify(rows), original);
  });
}

test('pause and resume change display groups without changing stored order', () => {
  const h = harness('manual');
  const changeStatus = isActive => {
    h.context.store.subscriptions = Object.freeze(rows.map(row => row.id === 'coupang-active-past-expiry'
      ? Object.freeze({...row, isActive}) : row));
  };
  changeStatus(false);
  assert.deepEqual(h.ids(), ['active-current','active-auto','paused-new','coupang-active-past-expiry','paused-old']);
  changeStatus(true);
  assert.deepEqual(h.ids(), ['coupang-active-past-expiry','active-current','active-auto','paused-new','paused-old']);
  assert.deepEqual(h.context.store.subscriptions.map(row => row.id), rows.map(row => row.id));
});
