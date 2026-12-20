// Offline browser integration check using only synthetic ledger data.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {spawnSync} = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const edge = process.env.LEDGER_TEST_EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const app = read('js/app.js');
const methods = app.slice(app.indexOf('    getLedgerAvailableMonths(data) {'), app.indexOf('    renderSubscriptions() {'));
assert.ok(methods.includes('renderLedger()'));
const css = read('css/style.css').replace(/@import[^;]+;/g,'').replace(/url\([^)]*\)/g,'none');
const check = `
document.addEventListener('DOMContentLoaded', async () => {
  const out = document.getElementById('test-result'), id = x => document.getElementById(x);
  const check = (yes, message) => { if (!yes) throw Error(message); };
  const wait = async condition => {
    for (let i=0; i<100; i++) { if (condition()) return; await new Promise(r=>setTimeout(r,30)); }
    throw Error('시간 초과');
  };
  try {
    const supplement = {name:'정리.xlsx', sheets:{
      '분류':[['목록','분류','대분류'],['🏠 주거','지출','고정지출'],['💙 가족용돈','지출','변동지출'],['🍚 식비','지출','변동지출']],
      '월급':[['월급'],['월','영호 월급','진영 월급'],[9,300,200],['저축'],
        ['월','영호 청약','영호 청년도약저축','진영 청약','진영 청년도약저축'],[9,10,20,10,20]]
    }};
    const date='2026-09-15', header=['날짜','자산','분류','소분류','내용','금액(원)','수입/지출','메모','화폐'];
    const month = {name:'9월.xlsx', sheets:{'내역':[header,
      [date,'통장','💵 월급','','월급',500,'수입','','KRW'],
      [date,'통장','💵 부수입','','환급',25,'수입','','KRW'],
      [date,'통장','🏠 주거','','통신비',50,'지출','','KRW'],
      [date,'통장','💙 가족용돈','','가족용돈',40,'지출','','KRW'],
      [date,'통장','🏠 주거','','청약 납입',20,'지출','','KRW'],
      ...Array.from({length:7},(_,i)=>[date,'카드','🍚 식비','','식비 '+i,30,'지출','','KRW'])
    ]}};
    window.XLSX = {read: b => ({Sheets: (new Uint8Array(b)[0]===1 ? supplement : month).sheets}),
      utils:{sheet_to_json:s=>s}};
    const parsed = LedgerSummaryData.parseFiles([supplement,month]);
    store.honeymoonData = LedgerSummaryData.planImport({},parsed).merged;
    UI.renderLedger();
    check(id('stat-val-income-total').textContent==='525원','수입');
    check(id('stat-val-expense-total').textContent==='300원','지출');
    check(id('stat-val-family-total').textContent==='40원','가족용돈');
    check(id('stat-val-savings-total').textContent==='60원','저축');
    check(id('stat-val-remaining-total').textContent==='165원','남은돈');
    const detail = [...id('ledger-expense-categories').querySelectorAll('details')].find(d=>d.textContent.includes('식비'));
    check(detail,'분류 상세'); detail.querySelector('summary').click();
    check(detail.open && detail.querySelectorAll('.ledger-detail-line').length===5,'상세 펼치기');
    detail.querySelector('button').click();
    check(detail.querySelectorAll('.ledger-detail-line').length===7,'더 보기');
    check(!id('ledger-review').hidden && id('ledger-tab-budget').lastElementChild.id==='ledger-review','확인할 내용 위치');
    document.querySelector('[data-l-month="0"]').click();
    check(id('stat-title-income').textContent.includes('전체'),'전체 월');
    document.querySelector('[data-l-month="10"]').click();
    check(!id('ledger-month-data-status').hidden,'미입력 월');
    document.querySelector('[data-l-month="9"]').click();
    id('btn-open-ledger-summary-import').click();
    check(id('ledger-summary-import-modal').style.display==='flex','가져오기 열기');
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array([1])],'정리.xlsx'));
    dt.items.add(new File([new Uint8Array([2])],'9월.xlsx'));
    id('ledger-summary-files').files=dt.files;
    id('ledger-summary-files').dispatchEvent(new Event('change'));
    id('ledger-summary-read').click();
    await wait(()=>!id('ledger-summary-apply').disabled);
    check(id('ledger-summary-preview').textContent.includes('반영 월'),'가져오기 미리보기');
    const previous=store.honeymoonData; store.save=()=>false;
    id('ledger-summary-apply').click();
    await wait(()=>!id('ledger-summary-apply').disabled);
    check(store.honeymoonData===previous,'저장 실패 시 원본 유지');
    store.save=()=>true; id('ledger-summary-apply').click();
    await wait(()=>id('ledger-summary-import-modal').style.display==='none');
    check(store.honeymoonData!==previous && id('stat-val-family-total').textContent==='40원','가져오기 반영');
    out.dataset.state='pass'; out.textContent='PASS';
  } catch(e) { out.dataset.state='fail'; out.textContent=e.message; }
});`;
const setup = `window.INITIAL_HONEYMOON_DATA={}; window.LocalSyncProtocol={clientKind:()=> 'desktop-web'};
window.store={honeymoonData:{},selectedLedgerMonth:9,save:()=>true}; window.UI={${methods}
}; UI.showToast=()=>{}; document.addEventListener('click', e=>{const t=e.target.closest('.l-m-tab');
if(t && t.dataset.lMonth){UI.ledgerMonthInitialized=true;store.selectedLedgerMonth=Number(t.dataset.lMonth);UI.renderLedger();}});`;
const entry = read('index.html');
const budget = entry.slice(entry.indexOf('<div id="ledger-tab-budget"'),entry.indexOf('<!-- TAB 2:'));
const modal = entry.slice(entry.indexOf('<div id="ledger-summary-import-modal"'),entry.indexOf('<div id="ledger-upload-modal"'));
const tag = s => '<script>' + s.replace(/<\/script/gi,'<\\/script') + '</script>';
const html = '<!doctype html><html><head><meta charset="utf-8"><style>'+css+'</style></head><body>'+
  '<button id="btn-open-ledger-summary-import">가져오기</button><button id="btn-open-ledger-upload"></button>'+
  '<div class="content-area">'+budget+'</div>'+modal+'<output id="test-result"></output>'+
  tag(read('js/features/ledger/summary-data.js'))+tag(read('js/features/ledger/summary-view.js'))+
  tag(setup)+tag(check)+'</body></html>';
const tempRoot = fs.realpathSync(os.tmpdir());
const dir = fs.mkdtempSync(path.join(tempRoot,'ledger-ui-check-'));
try {
  const file=path.join(dir,'test.html'); fs.writeFileSync(file,html,'utf8');
  for (const width of [390,1280]) {
    const result=spawnSync(edge,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
      '--user-data-dir='+path.join(dir,'profile-'+width),'--window-size='+width+',900',
      '--virtual-time-budget=7000','--dump-dom',pathToFileURL(file).href],
      {encoding:'utf8',timeout:60000,maxBuffer:20*1024*1024,windowsHide:true});
    if (result.error) throw result.error;
    const match = result.stdout.match(/<output id="test-result"[^>]*>[\s\S]*?<\/output>/);
    assert.ok(match && match[0].includes('data-state="pass"'), '브라우저 결과: '+(match?.[0] || '없음')+' / '+result.status);
    console.log('가계부 브라우저 통합 테스트 통과 · '+width+'px');
  }
} finally {
  const resolved=fs.realpathSync(dir);
  if(path.dirname(resolved)===tempRoot && path.basename(resolved).startsWith('ledger-ui-check-')) {
    try { fs.rmSync(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:200}); } catch {}
  }
}
