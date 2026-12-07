const $=id=>document.getElementById(id);
export const clone=value=>JSON.parse(JSON.stringify(value));
// Merge independent edits by stable column/card/task IDs; never overwrite a conflict.
export function mergeBoard(base,ours,theirs){
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const conflict=()=>Object.assign(new Error('Эту задачу или карточку уже изменили. Показаны свежие данные; проверь свою правку перед повторным сохранением.'),{conflict:true});
  const merge=(before,wanted,current)=>{
    if(same(wanted,before))return current;
    if(same(current,before)||same(wanted,current))return wanted;
    if(Array.isArray(before)&&Array.isArray(wanted)&&Array.isArray(current)){
      const indexed=items=>items.every(x=>x&&typeof x.id==='string')&&new Set(items.map(x=>x.id)).size===items.length;
      if(![before,wanted,current].every(indexed))throw conflict();
      const b=new Map(before.map(x=>[x.id,x])),w=new Map(wanted.map(x=>[x.id,x])),c=new Map(current.map(x=>[x.id,x]));
      const ids=[...c.keys(),...[...w.keys()].filter(id=>!c.has(id))],out=[];
      for(const id of ids){const value=merge(b.get(id),w.get(id),c.get(id));if(value!==undefined)out.push(value);}
      return out;
    }
    if(before&&wanted&&current&&[before,wanted,current].every(x=>typeof x==='object'&&!Array.isArray(x))){
      const entries=[];
      for(const key of new Set([...Object.keys(before),...Object.keys(wanted),...Object.keys(current)])){
        const value=merge(before[key],wanted[key],current[key]);if(value!==undefined)entries.push([key,value]);
      }
      return Object.fromEntries(entries);
    }
    throw conflict();
  };
  return clone(merge(base,ours,theirs));
}
export const visibleItems=(items,hideDone)=>items.map((item,index)=>({item,index})).filter(({item})=>!hideDone||!item.done);
export function validDate(value){if(value==='')return true;if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value;}
export const validTime=value=>value===''||/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());}
export function shiftDate(value,days){const d=new Date(value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function monthDays(year,month){const offset=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;return Array.from({length:42},(_,i)=>{const d=new Date(Date.UTC(year,month,1+i-offset,12));return {date:d.toISOString().slice(0,10),day:d.getUTCDate(),outside:d.getUTCMonth()!==month};});}
export function changeItem(board,colId,cardId,itemIndex,patch){
  const next=clone(board),card=next.cols.find(c=>c.id===colId)?.cards.find(c=>c.id===cardId);
  if(typeof itemIndex==='string')itemIndex=card?.items.findIndex(i=>i.id===itemIndex);
  if(!card||!card.items[itemIndex])throw new Error('Задача уже изменена. Обнови доску.');
  if('deadline' in patch&&!validDate(patch.deadline))throw new Error('Проверь дату');
  if('deadlineTime' in patch&&(!validTime(patch.deadlineTime)||(patch.deadlineTime&&!(patch.deadline??card.items[itemIndex].deadline))))throw new Error('Проверь дату и время');
  if('text' in patch&&!String(patch.text).trim())throw new Error('Введи название задачи');
  Object.assign(card.items[itemIndex],patch);return next;
}
export function validBoard(board){return !!board&&Array.isArray(board.cols)&&board.cols.every(c=>typeof c.id==='string'&&typeof c.name==='string'&&Array.isArray(c.cards)&&c.cards.every(k=>typeof k.id==='string'&&typeof k.title==='string'&&Array.isArray(k.items)&&k.items.every(i=>typeof i.text==='string')));}
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=name=>({calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',edit:'<path d="m16 3 5 5-12 12-6 1 1-6Z M14 5l5 5"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',plus:'<path d="M12 5v14M5 12h14"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>'}[name]||'');
const svg=name=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+icon(name)+'</svg>';
const fmt=value=>value?new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',year:new Date(value).getUTCFullYear()!==new Date(today()).getUTCFullYear()?'numeric':undefined,timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')):'Без срока';
const fmtDeadline=item=>fmt(item.deadline)+(item.deadline&&item.deadlineTime?', '+item.deadlineTime:'');
const dueClass=(value,time)=>!value?'':(time?Date.parse(value+'T'+time+':00+03:00')<Date.now():value<today())?'overdue':value<=shiftDate(today(),2)?'soon':'';
const uid=()=>crypto.randomUUID();
const fingerprint=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))].map(b=>b.toString(16).padStart(2,'0')).join('');
let state=null,baseline='',busy=false,blocked=false,current=null,editing=null,draftDate='',draftTime='',calendar=null,rename=null,toastTimer;
const config=typeof window!=='undefined'?window.YART_TRACKER:null;
let hideDone=false;try{hideDone=localStorage.getItem('yart_tracker_hide_done')==='true';}catch{}
function status(text,kind=''){$('sync').textContent=text;$('sync').dataset.kind=kind;}
function toast(text,kind=''){$('toast').textContent=text;$('toast').dataset.kind=kind;$('toast').classList.add('visible');document.querySelectorAll('.dialog-notice').forEach(e=>e.remove());const top=[...document.querySelectorAll('dialog[open]')].at(-1);if(top){const notice=document.createElement('div');notice.className='dialog-notice';notice.setAttribute('role','status');notice.textContent=text;top.append(notice);}clearTimeout(toastTimer);toastTimer=setTimeout(()=>{$('toast').classList.remove('visible');document.querySelectorAll('.dialog-notice').forEach(e=>e.remove());},6000);}
function currentCard(board=state){return board?.cols.find(c=>c.id===current?.colId)?.cards.find(c=>c.id===current?.cardId);}
async function fetchBoard(){const r=await fetch(config.url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('Не удалось прочитать доску');const data=await r.json();if(!validBoard(data))throw new Error('Формат доски не распознан');return data;}
function remember(data){try{localStorage.setItem('yp7_cache',JSON.stringify(data));}catch{}}
async function refresh(silent=false){
  if(busy)return;
  const startedBaseline=baseline;
  if(!silent)status('Обновляю…');
  try{const data=await fetchBoard();if(busy||baseline!==startedBaseline)return;state=data;baseline=JSON.stringify(data);blocked=false;remember(data);render();status('Сохранено в облаке');}
  catch(e){blocked=true;status('Нет связи','error');if(!state){try{const cached=JSON.parse(localStorage.getItem('yp7_cache'));if(validBoard(cached))state=cached;}catch{}if(state)render();else $('board').innerHTML='<div class="empty">Доска не загрузилась. Нажми «Обновить», когда появится связь.</div>';}if(!silent)toast('Нет связи. Сохранённые задачи останутся на месте.','error');}
}
async function commit(next){
  if(busy)return false;
  if(blocked){toast('Сначала обнови доску: связь с облаком ещё не восстановлена.','error');return false;}
  if(!validBoard(next)){toast('Не получилось подготовить изменение','error');return false;}
  if(JSON.stringify(next)===baseline)return true;
  const before=JSON.parse(baseline);
  busy=true;document.body.classList.add('saving');status('Сохраняю…');
  try{
    for(let attempt=0;attempt<4;attempt++){
      const fresh=await fetchBoard();let merged;
      try{merged=mergeBoard(before,next,fresh);}catch(e){if(e.conflict){state=fresh;baseline=JSON.stringify(fresh);remember(fresh);render();}throw e;}
      if(JSON.stringify(merged)!==JSON.stringify(fresh)){
        const r=await fetch(config.url,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF':config.csrf||'','X-Board-Version':await fingerprint(fresh)},body:JSON.stringify(merged),signal:AbortSignal.timeout(15000)});
        if(r.status===409){if(attempt<3){await new Promise(resolve=>setTimeout(resolve,150*(attempt+1)));continue;}throw Object.assign(new Error('Доска сейчас сохраняется. Повтори свою правку через несколько секунд.'),{conflict:true});}
        if(!r.ok){const detail=await r.json().catch(()=>({}));throw new Error(detail.error||'Сохранение не подтверждено');}
      }
      state=merged;baseline=JSON.stringify(merged);remember(merged);render();status('Сохранено в облаке');return true;
    }
  }catch(e){blocked=!e.conflict;status(e.conflict?'Есть изменения в этой записи':'Проверь сохранение','error');toast((e.message||'Сервер не подтвердил сохранение.')+(e.conflict?'':' Обнови доску перед повторной правкой.'),'error');return false;}
  finally{busy=false;document.body.classList.remove('saving');}
}
function render(){
  if(!state)return;
  const items=state.cols.flatMap(c=>c.cards.flatMap(k=>k.items)),open=items.filter(i=>!i.done),late=open.filter(i=>dueClass(i.deadline,i.deadlineTime)==='overdue');
  $('total').textContent=open.length+' открытых задач';$('late').textContent=late.length+' просрочено';
  $('board').innerHTML=state.cols.map(col=>{
    const count=col.cards.flatMap(c=>c.items).filter(i=>!i.done).length;
    return `<section class="column" data-col="${esc(col.id)}"><header class="col-head"><span class="avatar">${esc(col.name.slice(0,1))}</span><h2>${esc(col.name)}</h2><span class="count">${count}</span><button class="icon-btn" data-action="column-menu" aria-label="Изменить колонку ${esc(col.name)}">···</button></header><div class="cards">${col.cards.map(card=>{
      const done=card.items.filter(i=>i.done).length,total=card.items.length,percent=total?Math.round(done/total*100):0;
      return `<button class="card" data-card="${esc(card.id)}"><div class="card-title">${esc(card.title)}</div><div class="card-preview">${card.items.filter(i=>!i.done).slice(0,3).map(i=>`<div><span class="preview-check"></span><span>${esc(i.text)}</span></div>`).join('')||'<span class="muted">'+(total?'Все задачи выполнены':'Добавь первую задачу')+'</span>'}</div><div class="card-meta"><span>${done} / ${total}</span>${card.deadline?`<span class="date-chip ${dueClass(card.deadline,card.deadlineTime)}">${svg('calendar')}${esc(fmtDeadline(card))}</span>`:''}</div><div class="progress"><i style="width:${percent}%"></i></div></button>`;
    }).join('')}</div><button class="add-card" data-action="add-card">${svg('plus')} Добавить карточку</button></section>`;
  }).join('')+'<button class="add-column" data-action="add-column">+ Добавить колонку</button>';
  if(current&&$('cardDialog').open)renderCard();
}
function renderCard(){
  const card=currentCard(),col=state.cols.find(c=>c.id===current?.colId);if(!card||!col){$('cardDialog').close();current=null;return;}
  $('cardTitle').textContent=card.title;$('cardOwner').textContent=col.name;
  const done=card.items.filter(i=>i.done).length;
  $('progressLabel').textContent=done+' из '+card.items.length+' выполнено';$('progressFill').style.width=(card.items.length?done/card.items.length*100:0)+'%';
  $('cardDate').innerHTML=svg('calendar')+esc(fmtDeadline(card));$('cardDate').className='date-button '+dueClass(card.deadline,card.deadlineTime);
  const filter=$('toggleDone');filter.textContent=hideDone?'Показать сделанное':'Скрыть сделанное';filter.setAttribute('aria-pressed',String(hideDone));
  $('hiddenDone').textContent=hideDone&&done?'Скрыто выполненных: '+done:'';$('hiddenDone').hidden=!(hideDone&&done);
  $('items').innerHTML=visibleItems(card.items,hideDone).map(({item,index})=>`<div class="task-row ${item.done?'done':''}" data-index="${index}"><input type="checkbox" aria-label="Выполнено: ${esc(item.text)}" data-action="toggle" ${item.done?'checked':''}><button class="task-title" data-action="edit-task">${esc(item.text)}</button><button class="task-date ${dueClass(item.deadline,item.deadlineTime)}" data-action="task-date" aria-label="Срок задачи ${esc(item.text)}: ${esc(fmtDeadline(item))}">${svg('calendar')}<span>${esc(fmtDeadline(item))}</span></button><button class="icon-btn edit-task" data-action="edit-task" aria-label="Редактировать задачу">${svg('edit')}</button><button class="icon-btn delete-task" data-action="delete-task" aria-label="Удалить задачу">${svg('trash')}</button></div>`).join('')||'<p class="empty-list">'+(hideDone&&card.items.length?'Всё сделано. Нажми «Показать сделанное», чтобы увидеть выполненные задачи.':'Пока нет задач. Начни с первой.')+'</p>';
}
function openCard(colId,cardId){current={colId,cardId};cancelForm();renderCard();$('cardDialog').showModal();}
function cancelForm(){editing=null;draftDate='';draftTime='';$('taskText').value='';$('taskForm').hidden=true;$('newTask').hidden=false;}
function taskForm(index=null){
  const item=index===null?null:currentCard()?.items[index];editing=item?.id||index;
  $('formTitle').textContent=item?'Изменить задачу':'Новая задача';$('submitTask').textContent=item?'Сохранить':'Добавить задачу';
  $('taskText').value=item?.text||'';draftDate=item?.deadline||'';draftTime=item?.deadlineTime||'';updateDraftDate();$('taskForm').hidden=false;$('newTask').hidden=true;$('taskText').focus();
}
function updateDraftDate(){$('draftDate').innerHTML=svg('calendar')+esc(fmtDeadline({deadline:draftDate,deadlineTime:draftTime}));}
async function submitTask(event){
  event.preventDefault();const text=$('taskText').value.trim();if(!text||busy)return;
  let next;if(editing===null){next=clone(state);currentCard(next).items.push({id:uid(),text,deadline:draftDate,deadlineTime:draftTime,done:false});}else next=changeItem(state,current.colId,current.cardId,editing,{text,deadline:draftDate,deadlineTime:draftTime});
  if(await commit(next)){const wasNew=editing===null;cancelForm();toast(wasNew?'Задача сохранена':'Изменения сохранены');}
}
function closeCard(){if(busy)return;if(!$('taskForm').hidden&&$('taskText').value.trim()&&!confirm('Закрыть карточку без сохранения текста задачи?'))return;$('cardDialog').close();current=null;cancelForm();}
function openDate(value,time,onSave,trigger,title='Срок задачи'){
  const selected=validDate(value)?value:'',base=selected||today();
  calendar={selected,year:Number(base.slice(0,4)),month:Number(base.slice(5,7))-1,onSave,trigger};
  $('calendarTitle').textContent=title;$('dateError').textContent='';$('timeValue').value=time||'';renderCalendar();$('dateDialog').showModal();
}
function renderCalendar(){
  const c=calendar;$('monthLabel').textContent=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(c.year,c.month,1)));
  $('dateValue').value=c.selected?c.selected.split('-').reverse().join('.') :'';
  $('days').innerHTML=monthDays(c.year,c.month).map(d=>`<button type="button" data-date="${d.date}" class="day ${d.outside?'outside':''} ${d.date===c.selected?'selected':''} ${d.date===today()?'today':''}" aria-label="${esc(new Intl.DateTimeFormat('ru-RU',{dateStyle:'long',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z')))}" aria-pressed="${d.date===c.selected}">${d.day}</button>`).join('');
}
function selectDate(value){calendar.selected=value;if(value){calendar.year=+value.slice(0,4);calendar.month=+value.slice(5,7)-1;}else $('timeValue').value='';renderCalendar();$('dateError').textContent='';}
function closeDate(){$('dateDialog').close();calendar?.trigger?.focus();calendar=null;}
async function applyDate(){
  const raw=$('dateValue').value.trim(),parts=raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/),date=raw?(parts?`${parts[3]}-${parts[2].padStart(2,'0')}-${parts[1].padStart(2,'0')}`:raw):'';
  if(!validDate(date)){$('dateError').textContent='Введи дату в формате ДД.ММ.ГГГГ';$('dateValue').focus();return;}
  const time=$('timeValue').value;if(!validTime(time)||(time&&!date)){$('dateError').textContent='Для времени выбери дату. Формат времени: ЧЧ:ММ.';return;}
  $('applyDate').disabled=true;
  try{if(await calendar.onSave(date,time)!==false)closeDate();}catch(e){$('dateError').textContent=e.message;}finally{$('applyDate').disabled=false;}
}
function nameDialog(mode,colId){
  rename={mode,colId};const col=state.cols.find(c=>c.id===colId),card=currentCard();
  $('nameTitle').textContent=({column:'Название колонки',card:'Название карточки',newColumn:'Новая колонка',newCard:'Новая карточка'})[mode];
  $('nameInput').value=mode==='column'?col.name:mode==='card'?card.title:'';
  $('deleteColumn').hidden=mode!=='column';$('nameDialog').showModal();$('nameInput').focus();$('nameInput').select();
}
function wire(){
  $('today').textContent=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'Europe/Moscow'}).format(new Date());
  $('refresh').onclick=()=>refresh();
  $('toggleDone').onclick=()=>{hideDone=!hideDone;try{localStorage.setItem('yart_tracker_hide_done',String(hideDone));}catch{}renderCard();};
  $('board').onclick=event=>{const target=event.target.closest('button');if(!target||busy)return;const colId=target.closest('[data-col]')?.dataset.col;
    if(target.dataset.card)openCard(colId,target.dataset.card);
    else if(target.dataset.action==='add-card')nameDialog('newCard',colId);
    else if(target.dataset.action==='column-menu')nameDialog('column',colId);
    else if(target.dataset.action==='add-column')nameDialog('newColumn');
  };
  $('items').onclick=async event=>{
    const button=event.target.closest('button'),row=event.target.closest('[data-index]');if(!row||!button||busy)return;
    const index=Number(row.dataset.index),item=currentCard()?.items[index];if(!item)return;
    if(button.dataset.action==='edit-task')taskForm(index);
    else if(button.dataset.action==='task-date')openDate(item.deadline,item.deadlineTime,async(date,time)=>commit(changeItem(state,current.colId,current.cardId,item.id||index,{deadline:date,deadlineTime:time})),button);
    else if(button.dataset.action==='delete-task'&&confirm('Удалить задачу «'+item.text+'»?')){const next=clone(state);currentCard(next).items.splice(index,1);if(await commit(next)){cancelForm();toast('Задача удалена');}}
  };
  $('items').onchange=async event=>{const index=Number(event.target.closest('[data-index]')?.dataset.index),checked=event.target.checked;if(busy){event.target.checked=!checked;return;}if(!await commit(changeItem(state,current.colId,current.cardId,index,{done:checked})))renderCard();};
  $('newTask').onclick=()=>taskForm();$('cancelTask').onclick=cancelForm;$('taskForm').onsubmit=submitTask;
  $('draftDate').onclick=()=>openDate(draftDate,draftTime,(date,time)=>{draftDate=date;draftTime=time;updateDraftDate();},$('draftDate'));
  $('cardDate').onclick=()=>openDate(currentCard().deadline,currentCard().deadlineTime,async(date,time)=>{const next=clone(state);currentCard(next).deadline=date;currentCard(next).deadlineTime=time;return commit(next);},$('cardDate'),'Срок карточки');
  $('closeCard').onclick=closeCard;$('cardDialog').addEventListener('cancel',e=>{e.preventDefault();closeCard();});
  $('renameCard').onclick=()=>nameDialog('card',current.colId);
  $('deleteCard').onclick=async()=>{if(!confirm('Удалить карточку «'+currentCard().title+'» вместе с задачами?'))return;const next=clone(state),col=next.cols.find(c=>c.id===current.colId);col.cards=col.cards.filter(c=>c.id!==current.cardId);if(await commit(next)){$('cardDialog').close();current=null;}};
  $('prevMonth').onclick=()=>{const d=new Date(Date.UTC(calendar.year,calendar.month-1,1));calendar.year=d.getUTCFullYear();calendar.month=d.getUTCMonth();renderCalendar();};
  $('nextMonth').onclick=()=>{const d=new Date(Date.UTC(calendar.year,calendar.month+1,1));calendar.year=d.getUTCFullYear();calendar.month=d.getUTCMonth();renderCalendar();};
  $('days').onclick=e=>{const b=e.target.closest('[data-date]');if(b)selectDate(b.dataset.date);};
  $('shortcuts').onclick=e=>{const b=e.target.closest('[data-offset]');if(b)selectDate(shiftDate(today(),Number(b.dataset.offset)));};
  $('clearDate').onclick=()=>selectDate('');$('cancelDate').onclick=closeDate;$('applyDate').onclick=applyDate;
  $('clearTime').onclick=()=>{$('timeValue').value='';};
  $('dateDialog').addEventListener('cancel',e=>{e.preventDefault();closeDate();});
  $('dateValue').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();applyDate();}};
  $('cancelName').onclick=()=>$('nameDialog').close();
  $('nameForm').onsubmit=async event=>{event.preventDefault();if(busy)return;const name=$('nameInput').value.trim();if(!name)return;const next=clone(state),col=next.cols.find(c=>c.id===rename.colId);
    if(rename.mode==='column')col.name=name;
    else if(rename.mode==='card')currentCard(next).title=name;
    else if(rename.mode==='newCard')col.cards.push({id:uid(),title:name,deadline:'',items:[]});
    else next.cols.push({id:uid(),name,color:'#f55b25',cards:[]});
    if(await commit(next))$('nameDialog').close();
  };
  $('deleteColumn').onclick=async()=>{const col=state.cols.find(c=>c.id===rename.colId);if(!confirm('Удалить колонку «'+col.name+'» вместе со всеми карточками и задачами?'))return;const next=clone(state);next.cols=next.cols.filter(c=>c.id!==rename.colId);if(await commit(next))$('nameDialog').close();};
  window.addEventListener('beforeunload',event=>{if(busy||(!$('taskForm').hidden&&$('taskText').value.trim())){event.preventDefault();event.returnValue='';}});
  setInterval(()=>{if(!document.hidden&&!busy&&!$('cardDialog').open&&!$('nameDialog').open&&!blocked)refresh(true);},15000);
}
if(typeof document!=='undefined'&&config){wire();refresh();}
