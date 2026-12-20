// Household ledger workbook import and presentation calculations.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LedgerSummaryData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const text = v => String(v == null ? '' : v).trim().replace(/\s+/g, ' ');
  const number = v => {
    if (v == null || text(v) === '') return null;
    const n = typeof v === 'number' ? v : Number(text(v).replace(/[,원₩\s]/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const sum = xs => xs.reduce((a, n) => a + (n == null ? 0 : n), 0);
  const monthNumber = v => {
    const m = text(v).match(/^(\d{1,2})\s*월?$/);
    return m && +m[1] >= 1 && +m[1] <= 12 ? +m[1] : null;
  };
  function dateKey(value) {
    let y, m, d;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      y = value.getFullYear(); m = value.getMonth() + 1; d = value.getDate();
    } else {
      const a = text(value).match(/^(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/);
      if (!a) return null;
      y = +a[1]; m = +a[2]; d = +a[3];
    }
    const date = new Date(y, m - 1, d);
    if (y !== 2026 || date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
    return [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-');
  }
  function displayCategory(raw) {
    const icons = text(raw).match(/[\p{Extended_Pictographic}]/gu) || [];
    const name = text(raw).replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]/gu, '').trim();
    return {name: name || text(raw), icon: icons[0] || '🧾'};
  }
  function headerIndex(rows, required) {
    return rows.findIndex(row => Array.isArray(row) && required.every(h => row.map(text).includes(h)));
  }
  function columns(row) {
    return Object.fromEntries(row.map((v, i) => [text(v), i]));
  }
  function readSupplement(sheets) {
    const classification = sheets['분류'], payroll = sheets['월급'];
    const ri = headerIndex(classification || [], ['목록', '분류', '대분류']);
    const si = headerIndex(payroll || [], ['월', '영호 월급', '진영 월급']);
    const wi = headerIndex(payroll || [], ['월', '영호 청약', '영호 청년도약저축', '진영 청약', '진영 청년도약저축']);
    if (ri < 0 || si < 0 || wi < 0) throw Error('분류 탭과 월급 탭의 월급·저축 표를 찾지 못했습니다.');
    const rc = columns(classification[ri]), rules = [];
    const seen = new Set();
    for (const row of classification.slice(ri + 1)) {
      const name = text(row[rc['목록']]);
      if (!name) continue;
      if (seen.has(name)) throw Error('분류 목록에 중복 항목이 있습니다.');
      seen.add(name);
      rules.push([name, text(row[rc['분류']]), text(row[rc['대분류']])]);
    }
    const sc = columns(payroll[si]), wc = columns(payroll[wi]);
    const salary = {}, savings = {};
    for (const row of payroll.slice(si + 1, wi)) {
      const m = monthNumber(row[sc['월']]);
      if (m) salary[m] = {yh: number(row[sc['영호 월급']]), jy: number(row[sc['진영 월급']])};
    }
    for (const row of payroll.slice(wi + 1)) {
      const m = monthNumber(row[wc['월']]);
      if (m) savings[m] = [number(row[wc['영호 청약']]), number(row[wc['영호 청년도약저축']]),
        number(row[wc['진영 청약']]), number(row[wc['진영 청년도약저축']])];
    }
    if (!rules.length || !Object.keys(salary).length || !Object.keys(savings).length) throw Error('분류 또는 월급·저축 표가 비어 있습니다.');
    return {rules, salary, savings};
  }
  function readTransactions(rows, filename) {
    const hi = headerIndex(rows || [], ['날짜', '분류', '금액(원)', '수입/지출']);
    if (hi < 0) throw Error(filename + '에서 내역 열을 찾지 못했습니다.');
    const c = columns(rows[hi]), records = [];
    for (const row of rows.slice(hi + 1)) {
      if (!row.some(v => v != null && text(v) !== '')) continue;
      const date = dateKey(row[c['날짜']]), amount = number(row[c['금액(원)']]);
      const kind = text(row[c['수입/지출']]), category = text(row[c['분류']]);
      if (!date || amount == null || !category || !['수입', '지출'].includes(kind))
        throw Error(filename + '에 날짜, 분류, 금액 또는 수입·지출 구분이 없는 행이 있습니다.');
      if (c['화폐'] !== undefined && text(row[c['화폐']]) && text(row[c['화폐']]) !== 'KRW')
        throw Error(filename + '에 원화가 아닌 금액이 있습니다.');
      records.push({date, amount, kind, category, name: text(row[c['내용']]),
        asset: text(row[c['자산']]), memo: text(row[c['메모']])});
    }
    if (!records.length) throw Error(filename + '에 거래 내역이 없습니다.');
    const months = new Set(records.map(r => +r.date.slice(5, 7)));
    if (months.size !== 1) throw Error(filename + '에 여러 달의 거래가 섞여 있습니다.');
    return {month: [...months][0], records};
  }
  function parseFiles(files) {
    let supplement = null;
    const transactions = {};
    for (const file of files) {
      const s = file.sheets;
      if (s['분류'] && s['월급']) {
        if (supplement) throw Error('분류·월급 정리 파일은 하나만 선택해 주세요.');
        supplement = readSupplement(s);
      } else if (s['내역']) {
        const item = readTransactions(s['내역'], file.name);
        if (transactions[item.month]) throw Error(item.month + '월 거래 파일이 중복되었습니다.');
        transactions[item.month] = item.records;
      } else throw Error(file.name + '은 가계부 파일 형식이 아닙니다.');
    }
    if (!supplement) throw Error('분류 탭과 월급 탭이 있는 정리 파일을 함께 선택해 주세요.');
    return {...supplement, transactions};
  }
  function completeSavings(values) {
    return Array.isArray(values) && values.length === 4 && values.every(v => typeof v === 'number' && Number.isFinite(v));
  }
  function calculate(state) {
    const records = Array.isArray(state.transactions) ? state.transactions : null;
    const salary = state.salary || {}, savings = state.savings || [];
    const salaryKnown = salary.yh != null && salary.jy != null;
    const savingsKnown = completeSavings(savings);
    const housing = savingsKnown ? savings[0] + savings[2] : null;
    const youth = savingsKnown ? savings[1] + savings[3] : null;
    const ruleMap = new Map((state.rules || []).map(r => [r[0], r]));
    const expenseMap = new Map(), extraRecords = [], notes = [];
    let ledgerSalary = 0, excludedIncome = 0, removedSavings = 0, unmatched = 0;
    const candidates = {housing: [], youth: []};
    for (const r of records || []) {
      const label = displayCategory(r.category);
      if (r.kind === '수입') {
        if (label.name === '월급') ledgerSalary += r.amount;
        else if (label.name === '적금') excludedIncome += r.amount;
        else extraRecords.push({...r, name: r.name || label.name, categoryLabel: label.name});
      } else {
        const description = text(r.name + ' ' + r.memo);
        const savingsType = /청약/.test(description) ? 'housing' : /청년도약|적금|저축/.test(description) ? 'youth' : null;
        if (savingsType && r.amount > 0) candidates[savingsType].push(r);
      }
    }
    const removed = new Set();
    for (const type of ['housing', 'youth']) {
      const amount = sum(candidates[type].map(r => r.amount)), limit = type === 'housing' ? housing : youth;
      if (!candidates[type].length) continue;
      if (!savingsKnown || amount <= limit) {
        candidates[type].forEach(r => removed.add(r)); removedSavings += amount;
      } else notes.push('거래의 저축 표시 금액이 월급 탭 저축표보다 커 지출에 남겼습니다.');
    }
    for (const r of records || []) {
      if (r.kind !== '지출' || removed.has(r)) continue;
      const label = displayCategory(r.category), rule = ruleMap.get(r.category);
      const major = rule && rule[1] === '지출' && ['고정지출', '변동지출'].includes(rule[2]) ? rule[2] : '기타';
      if (major === '기타') unmatched++;
      const key = JSON.stringify([label.name, major]);
      if (!expenseMap.has(key)) expenseMap.set(key, {...label, major, amount: 0, records: []});
      const g = expenseMap.get(key); g.amount += r.amount; g.records.push(r);
    }
    const expenseGroups = [...expenseMap.values()].sort((a, b) => b.amount - a.amount);
    const byMajor = major => records ? sum(expenseGroups.filter(g => g.major === major).map(g => g.amount)) : null;
    const fixed = byMajor('고정지출'), variable = byMajor('변동지출'), other = byMajor('기타');
    const expenseTotal = records ? sum([fixed, variable, other]) : null;
    const extra = records ? sum(extraRecords.map(r => r.amount)) : null;
    const incomeTotal = salaryKnown ? sum([salary.yh, salary.jy, extra]) : null;
    const savingsTotal = savingsKnown ? housing + youth : null;
    const incomeGroups = [];
    for (const [key, name] of [['yh', '영호 월급'], ['jy', '진영 월급']]) {
      if (salary[key] == null) continue;
      incomeGroups.push({name, icon: '💰', major: '월급', amount: salary[key], records: [
        {date: state.month + '월', name, asset: '월급 탭', amount: salary[key]}]});
    }
    if (extraRecords.length) incomeGroups.push({name: '부수입', icon: '💵', major: '기타 수입 포함',
      amount: extra, records: extraRecords});
    if (!records) notes.push('거래 파일이 없어 지출과 부수입은 미입력입니다.');
    if (!salaryKnown) notes.push('월급 탭에 개인별 월급이 모두 입력되지 않았습니다.');
    if (!savingsKnown) notes.push('월급 탭 저축표가 비어 있어 저축과 남은돈 계산을 보류합니다.');
    if (records && salaryKnown && ledgerSalary !== salary.yh + salary.jy)
      notes.push('월급 탭과 거래 내역의 월급 합계가 다릅니다. 월급 탭을 우선합니다.');
    if (unmatched) notes.push('분류 규칙이 없거나 구분이 다른 ' + unmatched + '건은 기타 지출로 표시합니다.');
    if (removedSavings) notes.push('거래 내역의 저축 표시 ' + removedSavings.toLocaleString('ko-KR') + (savingsKnown ? '원은 저축표와 중복되어 지출에서 제외했습니다.' : '원은 저축표가 없어 지출에서 제외하고 확인이 필요합니다.'));
    if (excludedIncome) notes.push('거래 내역의 적금 수입은 부수입과 저축에 더하지 않았습니다.');
    if (records) notes.push('저축은 월급 탭 저축표만 합산합니다. 부수입에는 기타 수입을 포함합니다.');
    return {income: {total: incomeTotal, yh: salary.yh ?? null, jy: salary.jy ?? null, extra},
      expense: {total: expenseTotal, fixed, variable, other},
      savings: {total: savingsTotal, housing, youth, stock: null},
      remaining: incomeTotal != null && expenseTotal != null && savingsTotal != null ? incomeTotal - expenseTotal - savingsTotal : null,
      family: records ? sum(expenseGroups.filter(g => g.name === '가족용돈').map(g => g.amount)) : null,
      expenseGroups, incomeGroups, notes, hasTransactions: !!records, hasSavings: savingsKnown};
  }
  function buildMonth(state) {
    const v = calculate(state);
    const items = groups => groups.map(g => ({name: g.name, amount: g.amount}));
    return {hasData: v.income.total != null || v.hasTransactions || v.hasSavings,
      income: {total: v.income.total, salary: sum([v.income.yh, v.income.jy]), salaryYh: v.income.yh,
        salaryJy: v.income.jy, extra: v.income.extra, items: items(v.incomeGroups)},
      expense: {total: v.expense.total, fixed: v.expense.fixed, variable: v.expense.variable, etc: v.expense.other},
      fixed: {total: v.expense.fixed, items: items(v.expenseGroups.filter(g => g.major === '고정지출'))},
      variable: {total: v.expense.variable, items: items(v.expenseGroups.filter(g => g.major === '변동지출'))},
      savings: {total: v.savings.total, cheongyak: v.savings.housing, installment: v.savings.youth, stockExtra: null, items: []},
      etcExpense: v.expense.other, remaining: v.remaining, ledgerSummary: state};
  }
  function hasLegacyData(m) {
    return !!m && (m.hasData === true || ['income', 'fixed', 'variable', 'expense', 'savings'].some(k =>
      m[k] && (Number(m[k].total) !== 0 && Number.isFinite(Number(m[k].total)) || Array.isArray(m[k].items) && m[k].items.length)));
  }
  function planImport(existing, parsed) {
    const merged = {...(existing || {})}, changed = [], preserved = [];
    for (let month = 1; month <= 12; month++) {
      const old = merged[month], oldState = old && old.ledgerSummary;
      const incoming = parsed.transactions[month];
      if (!incoming && !oldState && hasLegacyData(old)) { preserved.push(month); continue; }
      const transactions = incoming || (oldState && oldState.version === 1 ? oldState.transactions : null);
      const state = {version: 1, month, rules: parsed.rules, salary: parsed.salary[month] || {yh: null, jy: null},
        savings: parsed.savings[month] || [null, null, null, null], transactions: transactions || null};
      merged[month] = buildMonth(state); changed.push(month);
    }
    return {merged, changed, preserved};
  }
  function legacyView(m) {
    if (!hasLegacyData(m)) return null;
    const income = m.income || {}, fixed = m.fixed || {}, variable = m.variable || {}, savings = m.savings || {};
    const groups = (items, major) => (Array.isArray(items) ? items : []).map(it => ({
      ...displayCategory(it.name), major, amount: Number(it.amount) || 0, records: []}));
    const expenseGroups = [...groups(fixed.items, '고정지출'), ...groups(variable.items, '변동지출')];
    const expense = m.expense || {}, fixedTotal = Number(expense.fixed ?? fixed.total) || 0;
    const variableTotal = Number(expense.variable ?? variable.total) || 0, other = Number(expense.etc ?? m.etcExpense) || 0;
    const family = expenseGroups.some(g => g.name.includes('가족용돈'))
      ? sum(expenseGroups.filter(g => g.name.includes('가족용돈')).map(g => g.amount)) : null;
    return {income: {total: Number(income.total) || 0, yh: income.salaryYh ?? null, jy: income.salaryJy ?? null, extra: income.extra ?? null},
      expense: {total: Number(expense.total ?? (fixedTotal + variableTotal + other)), fixed: fixedTotal, variable: variableTotal, other},
      savings: {total: savings.total ?? null, housing: savings.cheongyak ?? null, youth: savings.installment ?? null, stock: savings.stockExtra ?? null},
      remaining: m.remaining ?? null, family, expenseGroups, incomeGroups: groups(income.items, '수입'),
      notes: ['기존 가계부 요약입니다. 거래 상세는 월별 자료를 가져오면 표시됩니다.'], hasTransactions: true, hasSavings: savings.total != null};
  }
  function viewMonth(m) {
    return m && m.ledgerSummary && m.ledgerSummary.version === 1 ? calculate(m.ledgerSummary) : legacyView(m);
  }
  function viewAll(data) {
    const views = Array.from({length: 12}, (_, i) => viewMonth(data && data[i + 1])).filter(Boolean);
    if (!views.length) return null;
    const known = (section, key) => {
      const values = views.map(v => v[section][key]).filter(n => n != null);
      return values.length ? sum(values) : null;
    };
    const mergeGroups = key => {
      const map = new Map();
      for (const v of views) for (const g of v[key]) {
        const id = JSON.stringify([g.name, g.major]);
        if (!map.has(id)) map.set(id, {...g, amount: 0, records: []});
        const row = map.get(id); row.amount += g.amount; row.records.push(...g.records);
      }
      for (const row of map.values()) row.records.sort((a, b) => text(b.date).localeCompare(text(a.date)));
      return [...map.values()].sort((a, b) => b.amount - a.amount);
    };
    return {income: Object.fromEntries(['total', 'yh', 'jy', 'extra'].map(k => [k, known('income', k)])),
      expense: Object.fromEntries(['total', 'fixed', 'variable', 'other'].map(k => [k, known('expense', k)])),
      savings: Object.fromEntries(['total', 'housing', 'youth', 'stock'].map(k => [k, known('savings', k)])),
      remaining: views.length === 12 && views.every(v => v.remaining != null) ? sum(views.map(v => v.remaining)) : null,
      family: views.some(v => v.family != null) ? sum(views.map(v => v.family)) : null,
      expenseGroups: mergeGroups('expenseGroups'), incomeGroups: mergeGroups('incomeGroups'),
      notes: ['전체 합계는 입력된 월만 반영합니다. 월별 자료가 모두 있어야 남은돈을 계산합니다.'],
      hasTransactions: views.some(v => v.hasTransactions), hasSavings: views.every(v => v.hasSavings), partial: true};
  }
  return {parseFiles, planImport, calculate, viewMonth, viewAll, displayCategory, buildMonth};
});
