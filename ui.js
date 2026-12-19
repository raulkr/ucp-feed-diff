'use strict';
const $ = id => document.getElementById(id);
const report = $('report'), notice = $('notice');
const labels = ['Product ID', 'Checkout', 'Cart transfer', 'Checkout ID', 'Review'];
const actions = {
  checkout_on: 'Checkout enabled', checkout_off: 'Checkout disabled',
  cart_on: 'Cart transfer enabled', cart_off: 'Cart transfer disabled',
  id_changed: 'Check ID mapping', added: 'New in next file', removed: 'Missing in next file'
};
const inputs = [$('old'), $('new')];
let files = [null, null], current, selection = 'all', page = 0, version = 0;
const size = 10;
function element(tag, text, cls) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.textContent = text;
  return n;
}
function refreshRows() {
  if (!current) return;
  const query = $('search').value.toLowerCase().trim();
  const rows = current.changes.filter(change => {
    const fields = [change.id, change.before?.merchant_id, change.after?.merchant_id];
    if (!fields.some(x => (x || '').toLowerCase().includes(query))) return false;
    if (selection === 'all') return true;
    return change.events.some(ev => selection === 'rows'
      ? ['added', 'removed'].includes(ev) : ev.startsWith(selection + '_'));
  });
  const start = page * size;
  const target = $('body');
  target.replaceChildren();
  if (!rows.length) {
    target.append(element('div', current.changes.length ? 'No matching changes.' :
      'No differences in the monitored flags, IDs or file membership. Check the notes below.', 'empty'));
  }
  for (const item of rows.slice(start, start + size)) {
    const line = element('div', '', 'trow');
    line.append(element('div', item.id, 'cell'));
    for (const [i, key] of ['checkout', 'cart', 'merchant_id'].entries()) {
      const cell = element('div', '', 'cell');
      cell.dataset.label = labels[i + 1];
      function value(x) { return x == null ? '—' : key === 'merchant_id' ? x[key] : x[key] ? 'On' : 'Off'; }
      const prev = value(item.before), next = value(item.after);
      if (item.before && item.after && prev === next) cell.textContent = prev;
      else cell.append(element('span', prev + ' → ' + next, item.before && item.after ? 'change' : ''));
      line.append(cell);
    }
    line.append(element('div', item.events.map(ev => actions[ev]).join(' · '), 'cell review'));
    target.append(line);
  }
  $('count').textContent = rows.length ? (start+1) + '–' + Math.min(start+size, rows.length) + ' of ' + rows.length + ' IDs' : '0 IDs';
  $('prev').disabled = page === 0;
  $('next').disabled = start + size >= rows.length;
}
function filter(k) {
  selection = k;
  for (const button of $('filter').children) button.setAttribute('aria-pressed',String(button.dataset.k === k));
  page = 0;
  refreshRows();
}
for (const b of $('filter').children) b.addEventListener('click', () => filter(b.dataset.k));
$('prev').addEventListener('click', () => { page--; refreshRows(); });
$('next').addEventListener('click', () => { page++; refreshRows(); });
$('search').addEventListener('input', () => { page = 0; refreshRows(); });
function show(before, after, demo) {
  current = FeedDiff.compare(before, after);
  const s = current.summary;
  notice.hidden = true;
  report.hidden = false;
  $('mode').textContent = demo ? 'Example' : 'Your files';
  $('headline').textContent = current.changes.length + (current.changes.length === 1 ? ' ID to review' : ' IDs to review');
  $('stats').textContent = s.matched + ' matched · ' + s.changed + ' changed among matches · ' + s.added + ' new · ' + s.removed + ' missing';
  $('search').value = '';
  $('warnings').hidden = current.warnings.length === 0;
  $('warnings').open = !demo;
  $('warning-title').textContent = 'Review notes (' + current.warnings.length + ')';
  $('warning-list').replaceChildren(...current.warnings.map(x => element('li', x)));
  filter('all');
}
function message(text, error = false) {
  current = null;
  $('body').replaceChildren();
  $('search').value = '';
  report.hidden = true;
  notice.hidden = false;
  notice.classList.toggle('error',error);
  notice.textContent = text;
}
async function choose(i, requested) {
  if (!requested || !requested.length) return;
  const ticket = ++version;
  const file = requested[0];
  files[i] = null;
  const label = $('name'+i);
  label.textContent='Choose CSV or TSV';
  inputs[i].parentElement.classList.remove('chosen');
  if (requested.length !== 1 || file.size > 10*1024*1024 || !file.size) {
    inputs[i].value = '';
    return message('Choose one nonempty file per side, up to 10 MiB each.',true);
  }
  files[i] = file;
  label.textContent = file.name;
  inputs[i].parentElement.classList.add('chosen');
  if (!files[1-i]) return message('Choose the ' + (i === 0 ? 'next' : 'previous') + ' export to compare.');
  message('Comparing files locally…');
  try {
    const texts = await Promise.all(files.map(f=>f.text()));
    if (ticket === version) show(texts[0],texts[1],false);
  } catch (e) {
    if (ticket === version) message(e.message || 'Could not read an export.', true);
  }
}
inputs.forEach((input,i)=>{
  const slot = input.parentElement;
  input.addEventListener('change',()=>choose(i,input.files));
  slot.addEventListener('dragover',e=>{e.preventDefault();slot.classList.add('drag');});
  slot.addEventListener('dragleave',()=>slot.classList.remove('drag'));
  slot.addEventListener('drop',e=>{
    e.preventDefault();slot.classList.remove('drag');input.value='';choose(i,e.dataTransfer.files);
  });
});
function reset() {
  version++;
  files = [null,null];
  inputs.forEach((n,i)=>{n.value='';n.parentElement.classList.remove('chosen');$('name'+i).textContent='Choose CSV or TSV';});
  show(SAMPLES[0],SAMPLES[1],true);
}
$('reset').addEventListener('click', reset);
$('export').addEventListener('click',()=>{
  if (!current) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(current,null,2)+'\n'],{type:'application/json'}));
  const link = document.createElement('a');link.href=url;link.download='ucp-feed-diff.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
});
$('copy').addEventListener('click',async()=>{
  try { await navigator.clipboard.writeText($('commands').textContent); $('copy').textContent='Copied'; }
  catch { const range=document.createRange();range.selectNodeContents($('commands'));const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);$('copy').textContent='Selected'; }
  setTimeout(()=>$('copy').textContent='Copy',1800);
});
function grid() {
  const matrix = $('matrix'), updates = ['00','01','10','11','0-','1-','-0','-1','--'];
  for (const v of ['Old',...updates]) matrix.append(element('span', v));
  for (const old of updates.slice(0,4)) {
    matrix.append(element('span', old));
    for (const update of updates) {
      const to = Array.from(update,(c,i)=>c==='-' ? '01'[i] : c).join('');
      const merge = Array.from(update,(c,i)=>c==='-' ? old[i] : c).join('');
      const b = element('button',to,merge!==to ? 'miss' : old===to ? 'same' : 'delta');
      b.setAttribute('aria-label','Old '+old+', update '+update+', result '+to);
      b.onclick=()=>{
        for (const cell of matrix.querySelectorAll('button')) cell.setAttribute('aria-pressed',String(cell===b));
        $('explain').textContent = 'Old '+old+' + update '+update+' → '+to+'. Checkout is '+(to[0]==='1'?'on':'off')+' and cart transfer is '+(to[1]==='1'?'on':'off')+'. '+(merge!==to?'Keeping old values would give '+merge+'.':'Both methods agree here.');
      };
      matrix.append(b);
      if (old==='10' && update==='1-') b.click();
    }
  }
  for (const node of matrix.querySelectorAll('button:not([aria-pressed])')) node.setAttribute('aria-pressed','false');
}
grid();
const SAMPLES = ["id\ttitle\tnative_commerce(checkout_eligibility:cart_eligibility)\tmerchant_item_id\nMUG-01\tStoneware mug\tTRUE:FALSE\tmug-white\nBAG-11\tCanvas tote\tTRUE:TRUE\tbag-11\nCAP-42\tNavy cap\tFALSE:TRUE\tcap-navy\nBOOK-5\tSketchbook\tTRUE:TRUE\t\"\"\nPIN-02\tEnamel pin\tFALSE:TRUE\t\"\"\n", "id\ttitle\tnative_commerce(checkout_eligibility:cart_eligibility)\tmerchant_item_id\nMUG-01\tStoneware mug\tTRUE:\tmug-white\nBAG-11\tCanvas tote\t:TRUE\tbag-11\nCAP-42\tNavy cap\tFALSE:TRUE\tcap-blue\nBOOK-5\tSketchbook\tTRUE:TRUE\t\"\"\nTOTE-2\tPocket tote\tTRUE:TRUE\t\"\"\n"];
reset();
