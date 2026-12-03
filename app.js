'use strict';

const $ = id => document.getElementById(id);
const page = document.body.dataset.page;
const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Sofia'}).format(new Date());
const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
const param = new URLSearchParams(location.search).get('date') || '';
const date = validDate(param) ? param : today;
let month = date.slice(0,7);
let connection = JSON.parse(sessionStorage.getItem('work-log-connection') || 'null');
let data;
const localKey = 'work-log-v1';
const pages = {index:'Календар',day:'Ден',score:'Работа',steps:'Крачки',signals:'Сигнали'};
const clients = ['БАБХ','Алианц','България Иншурънс','КОНЕ 0800','Лифт Холд','Шиндлер','Янтра Технолоджи','Софсправка','РОШ България','Баер България','НАДЯ'];
const counts = [['incoming','Incoming call'],['outgoing','Outgoing call'],['alarms','АЛАРМА'],['other','ДРУГИ'],['bgSignals','България Иншурънс · сигнали']];
const signalFields = [['id','#'],['date','Дата и час'],['client','Клиент'],['project','Проект'],['question','Въпросник'],['notice','Известие'],['extra','Колона1']];
const empty = () => ({score:{},steps:{},signals:{}});
const validId = id => /^[\p{L}\p{N}._-]{1,60}$/u.test(id) &&
  !Object.hasOwn(Object.prototype,id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const href = (target,d = date) => target+'.html?date='+encodeURIComponent(d);
const whole = value => value === '' || value == null ? null : Number(value);
const display = value => value == null || value === '' ? '—' :
  typeof value === 'number' ? value.toLocaleString('bg-BG') : escape(value);
const fmtDate = d => new Intl.DateTimeFormat('bg-BG',{dateStyle:'long',timeZone:'UTC'}).format(new Date(d));
const metric = (label,value) => '<div class="metric"><span>'+label+'</span><strong>'+display(value)+'</strong></div>';
const records = prefix => Object.values(data.signals).filter(row => row.date.startsWith(prefix))
  .sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
const nav = () => Object.entries(pages).map(([id,label]) => '<a href="'+href(id)+'" '+
  (id===page?'aria-current="page"':'')+'>'+label+'</a>').join('');

async function remote(config, action, payload) {
  const response = await fetch(config.url,{
    method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'},
    body:JSON.stringify({key:config.key,action,payload}), redirect:'follow',
    signal:AbortSignal.timeout(25000)
  });
  if (!response.ok) throw Error('Google Sheets върна HTTP '+response.status+'.');
  const result = await response.json();
  if (!result.ok) throw Error(result.error);
  return result.data;
}

async function change(action,payload) {
  if (connection) {
    data = await remote(connection,action,payload);
  } else {
    data = JSON.parse(localStorage.getItem(localKey) || 'null') || empty();
    if (action === 'saveScore') data.score[payload.date] = payload;
    if (action === 'saveSteps') data.steps[payload.date] = payload;
    if (action === 'saveSignals') payload.forEach(row => {data.signals[row.id] = row;});
    localStorage.setItem(localKey,JSON.stringify(data));
  }
}

function overview() {
  const score = data.score[date] || {};
  const signals = records(date);
  const calls = score.incoming != null || score.outgoing != null
    ? (score.incoming ?? 0)+(score.outgoing ?? 0) : score.calls;
  const tiles = [['Разговори',calls],['Общо време',score.duration],['Аларми',score.alarms],
    ['Сигнали',signals.length],['Крачки',data.steps[date]?.steps]];
  const breakdown = [...counts.map(([key,label]) => [label,score[key]]),
    ...clients.map((client,i) => [client,score.clients?.[i]])].filter(([,n]) => n != null);
  return '<p class="muted">'+fmtDate(date)+'</p><div class="metrics">'+
    tiles.map(([label,value]) => metric(label,value)).join('')+'</div><div class="panel actions">'+
    ['score','steps','signals'].map(key => '<a class="button" href="'+href(key)+'">'+pages[key]+'</a>').join('')+
    '</div><div class="split"><section class="panel"><h2>Разбивка на работата</h2>'+
    '<p>Работно време · '+display(score.work)+'</p>'+bars(breakdown)+
    (score.note?'<p>'+escape(score.note)+'</p>':'')+'</section><section class="panel"><h2>Сигнали за деня</h2>'+
    table(signals,false)+'</section></div>';
}

function bars(rows) {
  const maximum = Math.max(1,...rows.map(([,value])=>value));
  return rows.length ? rows.map(([label,value]) => '<div class="bar-row"><span>'+escape(label)+
    '</span><progress aria-label="'+escape(label)+'" max="'+maximum+'" value="'+Math.max(0,value)+
    '"></progress><strong>'+display(value)+'</strong></div>').join('') : '<p class="muted">Няма въведени данни.</p>';
}

function monthStats() {
  const rows = records(month);
  const byClient = new Map();
  rows.forEach(row => byClient.set(row.client,(byClient.get(row.client)||0)+1));
  return '<h2>Сигнали за месеца · '+rows.length+'</h2>'+bars([...byClient].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'bg')));
}

function calendar() {
  const [year,m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year,m-1,1));
  const lead = (first.getUTCDay()+6)%7;
  const end = new Date(Date.UTC(year,m,0)).getUTCDate();
  let grid = ['Пон','Вто','Сря','Чет','Пет','Съб','Нед'].map(d=>'<span class="weekday">'+d+'</span>').join('');
  grid += '<span></span>'.repeat(lead);
  for (let i=1;i<=end;i++) {
    const d = month+'-'+String(i).padStart(2,'0');
    const marks = [data.score[d]&&'Р',data.steps[d]&&'К',records(d).length&&'С'].filter(Boolean);
    grid += '<a class="day '+(marks.length?'has ':'')+(d===today?'today':'')+'" href="'+href('day',d)+
      '" aria-label="'+fmtDate(d)+'"><strong>'+i+'</strong><small>'+marks.join(' · ')+'</small></a>';
  }
  return '<div class="split"><section class="panel"><div class="month"><button class="quiet" id="prev">Предишен</button><h2>'+
    new Intl.DateTimeFormat('bg-BG',{month:'long',year:'numeric',timeZone:'UTC'}).format(first)+
    '</h2><button class="quiet" id="next">Следващ</button></div><div class="calendar">'+grid+
    '</div><p class="muted">Р · работа　К · крачки　С · сигнали</p></section><section class="panel">'+monthStats()+'</section></div>';
}

function input(name,label,value='',attrs='') {
  return '<label>'+label+'<input name="'+name+'" value="'+escape(value)+'" '+attrs+'></label>';
}
const countInput = (name,label,value) => input(name,label,value,'type="number" step="1" min="-1000000" max="1000000"');
const timeInput = (name,label,value) => input(name,label,value,'placeholder="ЧЧ:ММ:СС" pattern="[0-9]{1,3}:[0-5][0-9]:[0-5][0-9]"');

function scoreForm() {
  const row = data.score[date] || {};
  return '<form id="score-form" class="panel"><h2>Дневни показатели</h2><div class="fields">'+
    timeInput('work','Работно време',row.work)+timeInput('duration','Duration · общо време на разговорите',row.duration)+
    countInput('calls','Общо разговори · отчет',row.calls)+counts.map(([key,label])=>countInput(key,label,row[key])).join('')+
    '</div><h2>Разговори по клиент</h2><div class="fields">'+
    clients.map((label,i)=>countInput('client'+i,label,row.clients?.[i])).join('')+
    '</div><label>Бележка<textarea name="note" maxlength="4000">'+escape(row.note)+'</textarea></label>'+
    '<p class="muted">Сигнали за датата · '+records(date).length+'</p><div class="actions"><button>Запази работа</button><a class="button quiet" href="'+href('signals')+'">Запиши сигнал</a></div></form>';
}

function stepsForm() {
  const value = data.steps[date]?.steps;
  const rows = Object.entries(data.steps).filter(([key])=>key.startsWith(month)).sort(([a],[b])=>a.localeCompare(b));
  return '<div class="split"><form id="steps-form" class="panel"><h2>Крачки за деня</h2>'+
    input('steps','Брой крачки',value,'type="number" min="0" max="1000000" step="1" required')+
    '<div class="actions"><button>Запази крачки</button></div></form><section class="panel"><h2>Крачки за месеца</h2>'+
    '<p>Общо · '+display(rows.reduce((sum,[,row])=>sum+row.steps,0))+'</p>'+bars(rows.map(([d,row])=>[fmtDate(d),row.steps]))+'</section></div>';
}

function table(rows,editing) {
  if (!rows.length) return '<p class="muted">Няма записи за тази дата.</p>';
  return '<div class="table"><table><thead><tr>'+signalFields.map(([,label])=>'<th scope="col">'+label+'</th>').join('')+
    (editing?'<th scope="col">Действие</th>':'')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+
    signalFields.map(([key])=>'<td>'+display(key==='date'?row.date.replace('T',' '):row[key])+'</td>').join('')+
    (editing?'<td><button class="quiet" data-edit="'+escape(row.id)+'">Редактирай</button></td>':'')+
    '</tr>').join('')+'</tbody></table></div>';
}

function signalForm() {
  return '<div class="split"><form id="signal-form" class="panel"><h2>Запис на сигнал</h2><div class="fields">'+
    signalFields.map(([key,label])=>input(key,label,key==='date'?date+'T12:00':'',
      key==='date'?'type="datetime-local" required':('maxlength="'+(key==='id'?60:2000)+'" '+(['id','client'].includes(key)?'required':'')))).join('')+
    '</div><button>Запази сигнал</button></form><section class="panel">'+monthStats()+
    '</section></div><section class="panel"><h2>Записи за избраната дата</h2>'+table(records(date),true)+
    '</section><section class="panel"><details><summary>Импорт на сигнали от таблица</summary>'+
    '<p>Постави колоните #, Дата, Клиент, Проект, Въпросник, Известие и Колона1, разделени с табулации. Същият номер обновява записа.</p>'+
    '<form id="import-form"><label>Редове от таблицата<textarea name="rows" required></textarea></label>'+
    '<div class="actions"><button>Импортирай</button></div></form></details></section>';
}

function parseImport(text) {
  const lines = text.split(/\r?\n/).filter(line=>line.trim());
  const rows = lines.flatMap((line,index)=>{
    const parts = line.split('\t').map(value=>value.trim());
    if (parts[0] === '#') return [];
    const [id,stamp,client,project='',question='',notice='',extra=''] = parts;
    const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(stamp || '');
    if (!match || !validId(id || '') || !client || parts.length>7 || parts.some(value=>value.length>2000)) throw Error('Провери ред '+(index+1)+'.');
    const [,d,m,y,h,min] = match;
    const iso = y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
    if (!validDate(iso)||Number(h)>23||Number(min)>59) throw Error('Невалидна дата на ред '+(index+1)+'.');
    return [{id,date:iso+'T'+h.padStart(2,'0')+':'+min,client,project,question,notice,extra}];
  });
  if (!rows.length || rows.length>500) throw Error('Въведи от 1 до 500 сигнала.');
  return rows;
}

function bindForm(id,save) {
  const form = $(id);
  if (!form) return;
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const result = await save(Object.fromEntries(new FormData(form)));
      if (typeof result === 'string') {
        location.href = href(page,result);
      } else {
        render(connection?'Записано в Google Sheets.':'Записано в този браузър.');
      }
    } catch (error) {
      $('status').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

function render(message) {
  $('status').textContent = message || (connection?'Свързано с Google Sheets':'Локален режим · този браузър');
  $('view').innerHTML = ({index:calendar,day:overview,score:scoreForm,steps:stepsForm,signals:signalForm})[page]();
  if (page==='index') {
    const shift = delta => {
      const [y,m] = month.split('-').map(Number);
      month = new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);
      render();
    };
    $('prev').onclick = () => shift(-1);
    $('next').onclick = () => shift(1);
  }
  bindForm('score-form',row=>change('saveScore',{
    date,work:row.work,duration:row.duration,note:row.note,calls:whole(row.calls),
    ...Object.fromEntries(counts.map(([key])=>[key,whole(row[key])])),
    clients:clients.map((_,i)=>whole(row['client'+i]))
  }));
  bindForm('steps-form',row=>change('saveSteps',{date,steps:Number(row.steps)}));
  bindForm('signal-form',async row=>{
    row.id = row.id.trim();
    row.client = row.client.trim();
    if (!row.id || !row.client) throw Error('Попълни номер и клиент.');
    if (!validId(row.id)) throw Error('Използвай букви, цифри, точка, тире или долна черта в номера.');
    const previous = data.signals[row.id];
    if (previous && $('signal-form').dataset.editing !== row.id) throw Error('Този номер вече съществува. Отвори записа за редакция.');
    await change('saveSignals',[row]);
    if (row.date.slice(0,10)!==date) return row.date.slice(0,10);
  });
  bindForm('import-form',row=>change('saveSignals',parseImport(row.rows)));
  document.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>{
    const row = data.signals[button.dataset.edit];
    const form = $('signal-form');
    signalFields.forEach(([key])=>{form.elements[key].value=row[key]||'';});
    form.elements.id.readOnly = true;
    form.dataset.editing = row.id;
    form.elements.client.focus();
  });
}

$('nav').innerHTML = nav();
$('date').value = date;
$('date').onchange = () => {if (validDate($('date').value)) location.href=href(page==='index'?'day':page,$('date').value);};
$('settings').onclick = () => {
  $('connect').elements.url.value = connection?.url || localStorage.getItem('work-log-url') || '';
  $('connect').elements.key.value = '';
  $('connect-status').textContent = '';
  $('connection').showModal();
};
$('close').onclick = () => $('connection').close();
$('local').onclick = () => {sessionStorage.removeItem('work-log-connection');location.reload();};
$('connect').onsubmit = async event => {
  event.preventDefault();
  const config = Object.fromEntries(new FormData(event.currentTarget));
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(config.url)) {
    $('connect-status').textContent = 'Въведи адреса /exec от Google Apps Script.';
    return;
  }
  const button = $('connect').querySelector('button');
  button.disabled = true;
  $('connect-status').textContent = 'Свързване…';
  try {
    data = await remote(config,'load');
    connection = config;
    sessionStorage.setItem('work-log-connection',JSON.stringify(config));
    localStorage.setItem('work-log-url',config.url);
    $('connection').close();
    render();
  } catch (error) {
    $('connect-status').textContent = 'Връзката е неуспешна. '+error.message;
  } finally {
    button.disabled = false;
  }
};

(async () => {
  try {
    data = connection ? await remote(connection,'load') : JSON.parse(localStorage.getItem(localKey)||'null')||empty();
    render();
  } catch (error) {
    $('status').textContent = 'Дневникът не се зареди. '+error.message+' Провери връзката в „Настройки“.';
  }
})();
