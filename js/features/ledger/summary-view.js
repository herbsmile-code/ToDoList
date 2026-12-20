// Household ledger summary, category details and workbook import.
(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const money = n => n == null ? '—' : Number(n).toLocaleString('ko-KR') + '원';
  function node(tag, cls, value) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value;
    return el;
  }
  const expanded = new Set();
  function categoryRows(container, groups, period) {
    container.replaceChildren();
    if (!groups.length) {
      container.append(node('p', 'ledger-empty-categories', '표시할 분류가 없습니다.'));
      return;
    }
    for (const group of groups) {
      const key = period + '|' + group.major + '|' + group.name;
      const records = group.records || [];
      const wrap = node(records.length ? 'details' : 'div', 'ledger-category');
      if (records.length && expanded.has(key)) wrap.open = true;
      const head = node(records.length ? 'summary' : 'div', 'ledger-category-head');
      const icon = node('span', 'ledger-category-icon', group.icon || '🧾');
      icon.setAttribute('aria-hidden', 'true');
      const title = node('span', 'ledger-category-name');
      title.append(node('strong', '', group.name), node('small', '', group.major + (records.length ? ' · ' + records.length + '건' : '')));
      head.append(icon, title, node('span', 'ledger-category-amount', money(group.amount)));
      if (records.length) head.append(node('span', 'ledger-category-arrow', '⌄'));
      wrap.append(head);
      if (records.length) {
        const body = node('div', 'ledger-category-detail');
        const dateOrder = value => {
          const month = /^(\d+)월$/.exec(String(value));
          return month ? '2026-' + month[1].padStart(2, '0') : String(value);
        };
        const sorted = [...records].sort((a, b) => dateOrder(b.date).localeCompare(dateOrder(a.date)));
        let shown = 5;
        function draw() {
          body.replaceChildren(node('div', 'ledger-detail-heading', '상세 내역 · ' + sorted.length + '건'));
          for (const record of sorted.slice(0, shown)) {
            const line = node('div', 'ledger-detail-line');
            const date = /^\d{4}-\d{2}-\d{2}$/.test(record.date)
              ? record.date.slice(5).replace('-', '.') : record.date;
            const info = node('span', 'ledger-detail-info');
            info.append(node('strong', '', record.name || record.description || '내용 없음'));
            const meta = [record.asset, record.memo, record.categoryLabel].filter(Boolean).join(' · ');
            if (meta) info.append(node('small', '', meta));
            line.append(node('span', 'ledger-detail-date', date), info, node('span', 'ledger-detail-amount', money(record.amount)));
            body.append(line);
          }
          if (shown < sorted.length) {
            const more = node('button', 'ledger-detail-more', '더 보기 · ' + (sorted.length - shown) + '건 남음');
            more.type = 'button'; more.addEventListener('click', () => { shown += 10; draw(); });
            body.append(more);
          }
        }
        draw(); wrap.append(body);
        wrap.addEventListener('toggle', () => { if (wrap.open) expanded.add(key); else expanded.delete(key); });
      }
      container.append(wrap);
    }
  }
  function render(view, month) {
    const period = month === 0 ? '전체' : month + '월';
    const value = (id, n) => { const el = byId(id); if (el) el.textContent = money(n); };
    for (const [id, icon, label] of [['income','💵','수입'],['expense','💳','지출'],
      ['savings','🏦','저축'],['remaining','💰','남은돈(기타)']]) {
      const title = byId('stat-title-' + id);
      if (title) title.textContent = icon + ' ' + period + ' ' + label;
    }
    const inc = view && view.income || {}, exp = view && view.expense || {}, sav = view && view.savings || {};
    for (const [id, n] of [
      ['stat-val-income-total',inc.total],['stat-val-income-salary-yh',inc.yh],['stat-val-income-salary-jy',inc.jy],
      ['stat-val-income-extra',inc.extra],['stat-val-expense-total',exp.total],['stat-val-expense-fixed',exp.fixed],
      ['stat-val-expense-variable',exp.variable],['stat-val-expense-etc',exp.other],['stat-val-family-total',view && view.family],
      ['stat-val-savings-total',sav.total],['stat-val-savings-cheongyak',sav.housing],
      ['stat-val-savings-installment',sav.youth],['stat-val-savings-stock',sav.stock]
    ]) value(id, n);
    const remaining = byId('stat-val-remaining-total'), caption = byId('stat-sub-remaining-desc');
    if (remaining) {
      remaining.textContent = !view || view.remaining == null ? '—' : money(view.remaining);
      remaining.style.color = !view || view.remaining == null ? '' : view.remaining < 0 ? '#ef4444' : '#10b981';
    }
    if (caption) caption.textContent = !view || view.remaining == null ? '자료 미입력 · 계산 보류' :
      view.remaining < 0 ? '초과 지출 ⚠️' : '수입 - 지출 - 저축';
    const panel = byId('ledger-category-breakdown'), review = byId('ledger-review');
    if (panel) {
      panel.hidden = !view;
      if (view) {
        categoryRows(byId('ledger-expense-categories'), view.expenseGroups, month);
        categoryRows(byId('ledger-income-categories'), view.incomeGroups, month);
        byId('ledger-expense-count').textContent = view.expenseGroups.length + '개 분류';
        byId('ledger-income-count').textContent = view.incomeGroups.length + '개 분류';
      }
    }
    if (review) {
      const list = byId('ledger-review-list'), notes = view ? view.notes : [];
      review.hidden = !notes.length;
      list.replaceChildren(...notes.map(n => node('li', '', n)));
    }
    document.querySelectorAll('.l-m-tab').forEach(tab => {
      const active = Number(tab.dataset.lMonth) === month;
      tab.classList.toggle('active', active); tab.setAttribute('aria-pressed', String(active));
    });
  }
  function initImport() {
    const open = byId('btn-open-ledger-summary-import'), modal = byId('ledger-summary-import-modal');
    if (!open || !modal) return;
    const input = byId('ledger-summary-files'), preview = byId('ledger-summary-preview');
    const read = byId('ledger-summary-read'), apply = byId('ledger-summary-apply');
    let parsed = null, request = 0;
    function reset() { parsed = null; request++; apply.disabled = true; preview.textContent = ''; }
    function close() { modal.style.display = 'none'; modal.classList.remove('active'); reset(); input.value = ''; open.focus(); }
    open.addEventListener('click', () => {
      reset(); input.value = ''; modal.style.display = 'flex'; modal.classList.add('active'); input.focus();
    });
    modal.querySelectorAll('[data-close-ledger-summary]').forEach(b => b.addEventListener('click', close));
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('active')) close(); });
    input.addEventListener('change', reset);
    read.addEventListener('click', async () => {
      reset();
      const current = request, files = [...input.files];
      if (!files.length) { preview.textContent = '정리 파일과 월별 거래 파일을 선택해 주세요.'; return; }
      if (!window.XLSX) { preview.textContent = '엑셀 읽기 기능을 불러오지 못했습니다.'; return; }
      read.disabled = true; preview.textContent = '파일을 읽는 중입니다.';
      try {
        const inputs = [];
        for (const file of files) {
          const workbook = window.XLSX.read(await file.arrayBuffer(), {type: 'array', cellDates: true});
          const sheets = {};
          for (const name of ['분류','월급','내역']) if (workbook.Sheets[name])
            sheets[name] = window.XLSX.utils.sheet_to_json(workbook.Sheets[name], {header: 1, defval: null, raw: true});
          inputs.push({name: file.name, sheets});
        }
        if (current !== request) return;
        parsed = window.LedgerSummaryData.parseFiles(inputs);
        const plan = window.LedgerSummaryData.planImport(window.store.honeymoonData, parsed);
        const months = Object.keys(parsed.transactions).map(Number).sort((a,b) => a-b);
        preview.textContent = '거래 파일 ' + (months.length ? months.join(', ') + '월' : '없음') +
          ' · 반영 월 ' + (plan.changed.join(', ') || '없음') + '월' +
          (plan.preserved.length ? ' · 기존 자료 유지 ' + plan.preserved.join(', ') + '월' : '') +
          '. 반영 월의 기존 가계부 요약을 교체합니다.';
        apply.disabled = !plan.changed.length;
      } catch (err) {
        if (current === request) { parsed = null; preview.textContent = err.message || '파일을 읽지 못했습니다.'; }
      } finally { read.disabled = false; }
    });
    apply.addEventListener('click', async () => {
      if (!parsed || !window.store) return;
      apply.disabled = true;
      const store = window.store, previous = store.honeymoonData;
      try {
        const plan = window.LedgerSummaryData.planImport(previous, parsed);
        store.honeymoonData = plan.merged;
        const saved = await Promise.resolve(store.save());
        if (saved === false) throw Error('저장하지 못했습니다. 기존 자료를 유지합니다.');
      } catch (err) {
        store.honeymoonData = previous;
        preview.textContent = err.message || '가계부를 반영하지 못했습니다.';
        apply.disabled = false;
        return;
      }
      close();
      if (window.UI) {
        window.UI.renderLedger();
        window.UI.showToast('가계부 자료를 반영했습니다.', 'success');
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initImport);
  else initImport();
  window.LedgerSummaryView = {render};
})();
