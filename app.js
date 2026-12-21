import { createStore } from './storage.mjs';
import { dashboardMetrics, trainingStatus, localDate, escapeHTML } from './domain.mjs';
const today = new Date();
const iso = localDate;
const prettyDate = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});


const store = createStore(message => {
  document.querySelector('#storageStatus').textContent = message;
  const status = document.querySelector('#appStatus');
  if (status) status.textContent = message;
});
let data=store.cached; let selectedNoteId; let currentRange='today'; let editingTaskId=null; let editingWorkoutId=null;
const motivationQuotes=['Small steps still move you forward.','Make today useful, not perfect.','Your future self is built by what you do today.','Consistency is a quiet form of confidence.','Give the important work your clearest hour.'];
const save = () => store.persist(data);
function persistAndRender() { render(); return save(); }
const $=s=>document.querySelector(s); const $$=s=>[...document.querySelectorAll(s)];
function render(){
  const open=data.tasks.filter(t=>!t.done).sort((a,b)=>a.date.localeCompare(b.date));
  $('#taskBadge').textContent=open.length;
  const dateLabel = $('#dateLabel');
  dateLabel.textContent=today.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  dateLabel.setAttribute('datetime',iso(today));
  $('#dayHeading').textContent=`${today.toLocaleDateString('en-US',{weekday:'long'}).toUpperCase()} / DAILY OVERVIEW`;
  const todaysTasks = data.tasks.filter(t=>t.date===iso(today)).sort((a,b)=>Number(a.done)-Number(b.done));
  $('#timelineList').innerHTML=todaysTasks.slice(0,4).map(t=>`<div class="timeline-row"><span class="timeline-time">${t.done?'Done':'Today'}</span><span class="timeline-line" aria-hidden="true"></span><div class="timeline-content"><strong>${escapeHTML(t.title)}</strong><small>${t.done?'Completed':escapeHTML(t.priority)+' priority'}${t.reminder!=='none'?' · reminder set':''}</small></div></div>`).join('')||emptyState('Nothing scheduled today.', 'Add a task with today’s date to give it a place here.', 'Add a task', 'task');
  $('#overviewTasks').innerHTML=open.slice(0,4).map(taskHTML).join('')||emptyState('A little room to begin.', 'Add your next task and keep the important work in view.', 'Add a task', 'task');
  $('#fullTaskList').innerHTML=filteredTasks().map(t=>`<div class="task-row full-task-row"><button class="check ${t.done?'done':''}" data-toggle="${t.id}" aria-label="Toggle task"></button><div><strong>${t.title}</strong><span class="priority ${t.priority}">${t.priority}</span>${t.repeat&&t.repeat!=='none'?`<span class="repeat-badge">↻ ${t.repeat}</span>`:''}</div><span class="task-date">${prettyDate(t.date)} · <button class="text-btn" data-edit-task="${t.id}">Edit</button> <button class="text-btn" data-delete-task="${t.id}">Delete</button></span></div>`).join('')||'<p class="muted" style="padding:20px">No tasks match this filter.</p>';
  $('#weekMap').innerHTML=['M','T','W','T','F','S','S'].map((d,i)=>`<div class="day-col ${i===today.getDay()-1?'today':''}"><small>${d}</small><i></i></div>`).join('');
  $('#workoutList').innerHTML=data.workouts.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(w=>`<div class="workout-log"><span class="workout-log-icon">${w.type==='Cardio'?'↗':w.type==='Mobility'?'◌':'◒'}</span><div class="workout-log-copy"><strong>${w.name}</strong><small>${w.type} · ${w.duration} min</small></div><time>${prettyDate(w.date)}</time><div class="workout-actions"><button class="text-btn" data-edit-workout="${w.id}">Edit</button><button class="text-btn danger-btn" data-delete-workout="${w.id}">Delete</button></div></div>`).join('')||'<p class="muted" style="padding:20px 0">No workouts logged yet.</p>';
  $('#notesList').innerHTML=data.notes.map(n=>`<div class="note-tile ${n.id===selectedNoteId?'selected':''}" data-note="${n.id}"><strong>${n.title}</strong><p>${n.body.slice(0,70)}${n.body.length>70?'…':''}</p><small>${prettyDate(n.date)}</small></div>`).join('');
  $('#reminderToggle').classList.toggle('on',data.reminders);
  bindDynamic(); refreshMetrics();
}
function taskHTML(t){return `<div class="task-row"><button class="check ${t.done?'done':''}" data-toggle="${t.id}"></button><div><strong>${t.title}</strong><small class="muted">${prettyDate(t.date)} ${t.repeat&&t.repeat!=='none'?`· ↻ ${t.repeat}`:''}</small></div><span class="task-meta">${t.priority}</span></div>`}
function filteredTasks(){const f=$('#taskFilter')?.value||'all';const start=new Date(iso(today)+'T00:00:00');const limits={today:0,week:6,month:30,year:365};const end=new Date(start);end.setDate(end.getDate()+(limits[currentRange]??0));return data.tasks.filter(t=>{const d=new Date(t.date+'T12:00:00');return (currentRange==='today'?t.date===iso(today):d>=start&&d<=end)&&(f==='all'||t.priority===f)}).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.done)-Number(b.done))}
function bindDynamic() {
  $$('[data-toggle]').forEach(button => button.onclick = () => {
    const task = data.tasks.find(item => item.id === Number(button.dataset.toggle));
    if (!task) return;
    task.done = !task.done;
    if (task.done && task.repeat && task.repeat !== 'none') {
      const next = new Date(task.date + 'T12:00:00');
      if (task.repeat === 'daily') next.setDate(next.getDate() + 1);
      if (task.repeat === 'weekly') next.setDate(next.getDate() + 7);
      if (task.repeat === 'monthly') {
        const day = next.getDate();
        next.setDate(1);
        next.setMonth(next.getMonth() + 1);
        const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(day, last));
      }
      const date = iso(next);
      if (!data.tasks.some(item => !item.done && item.title === task.title && item.date === date && item.repeat === task.repeat)) {
        data.tasks.push({...task, id: Date.now(), done:false, date});
      }
    }
    persistAndRender();
  });
  $$('[data-delete-task]').forEach(button => button.onclick = () => { data.tasks = data.tasks.filter(item => item.id !== Number(button.dataset.deleteTask)); persistAndRender(); });
  $$('[data-edit-task]').forEach(button => button.onclick = () => openTaskModal(data.tasks.find(item => item.id === Number(button.dataset.editTask))));
  $$('[data-edit-workout]').forEach(button => button.onclick = () => openWorkoutModal(data.workouts.find(item => item.id === Number(button.dataset.editWorkout))));
  $$('[data-delete-workout]').forEach(button => button.onclick = () => {
    if (!confirm('Delete this workout entry?')) return;
    data.workouts = data.workouts.filter(item => item.id !== Number(button.dataset.deleteWorkout));
    persistAndRender();
  });
  $$('[data-note]').forEach(button => button.onclick = () => { selectedNoteId = Number(button.dataset.note); loadNote(); render(); });
}
function openDialog(id){$(id).showModal()}; function closeDialogs(){$$('dialog').forEach(d=>d.close())}
const routes = {home:'overview',tasks:'tasks',train:'workouts',notes:'notes',settings:'settings'};
function showRoute(focus = true) {
  const route = location.hash.replace('#/', '') || 'home';
  const view = routes[route] || 'overview';
  const label = view === 'overview' ? 'Home' : view === 'workouts' ? 'Train' : view[0].toUpperCase() + view.slice(1);
  $$('.view').forEach(element => { element.classList.toggle('active', element.id === `${view}View`); });
  $$('[data-nav]').forEach(element => {
    const active = element.dataset.view === view;
    element.classList.toggle('active', active);
    if (active) element.setAttribute('aria-current', 'page'); else element.removeAttribute('aria-current');
  });
  $('#pageTitle').textContent = view === 'overview' ? 'Your day, in focus.' : label;
  $('#workspaceLabel').textContent = `WORKSPACE / ${label.toUpperCase()}`;
  document.title = `${label} · Taskflow`;
  if (focus) $('#pageTitle').focus({preventScroll:true});
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => showRoute());
$$('button[data-view]').forEach(button => { button.onclick = () => { location.hash = `/${Object.keys(routes).find(key => routes[key] === button.dataset.view) || 'home'}`; }; });
const shell = $('.app-shell');
const sidebarToggle = $('#sidebarToggle');
function setSidebar(collapsed) {
  shell.classList.toggle('rail', collapsed);
  sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
  sidebarToggle.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
}
setSidebar(localStorage.getItem('taskflow-sidebar') === 'collapsed');
sidebarToggle.onclick = () => {
  const collapsed = !shell.classList.contains('rail');
  setSidebar(collapsed);
  localStorage.setItem('taskflow-sidebar', collapsed ? 'collapsed' : 'expanded');
};
showRoute(false);
const repeatField=document.createElement('label');repeatField.innerHTML='Repeat<select id="taskRepeat"><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select>';$('#taskForm').insertBefore(repeatField,$('#taskForm .full')); function openTaskModal(task=null){editingTaskId=task?.id||null;$('#taskModal h3').textContent=task?'Edit task':'Add a task';$('#taskModal .muted').textContent=task?'EDIT ENTRY':'NEW ENTRY';$('#taskForm .full').textContent=task?'Save changes':'Create task';$('#taskName').value=task?.title||'';$('#taskDate').value=task?.date||iso(today);$('#taskPriority').value=task?.priority||'medium';$('#taskReminder').value=task?.reminder||'none';$('#taskRepeat').value=task?.repeat||'none';openDialog('#taskModal')}
$('#quickAddBtn').onclick=$('#addTaskBtn').onclick=()=>openTaskModal(); function openWorkoutModal(workout=null){editingWorkoutId=workout?.id||null;$('#workoutModal h3').textContent=workout?'Edit workout':'Log a workout';$('#workoutModal .muted').textContent=workout?'EDIT SESSION':'TRAINING LOG';$('#workoutForm .full').textContent=workout?'Save changes':'Save workout';$('#workoutName').value=workout?.name||'';$('#workoutDate').value=workout?.date||iso(today);$('#workoutType').value=workout?.type||'Strength';$('#workoutDuration').value=workout?.duration||45;openDialog('#workoutModal')} $('#addWorkoutBtn').onclick=()=>openWorkoutModal();
$$('[data-close]').forEach(b=>b.onclick=closeDialogs); $('#taskForm').onsubmit=e=>{e.preventDefault();const task={id:editingTaskId||Date.now(),title:$('#taskName').value,date:$('#taskDate').value,priority:$('#taskPriority').value,done:false,reminder:$('#taskReminder').value,repeat:$('#taskRepeat').value};if(editingTaskId){const existing=data.tasks.find(t=>t.id===editingTaskId);Object.assign(existing,task,{done:existing.done})}else data.tasks.push(task);editingTaskId=null;$('#taskForm').reset();closeDialogs();persistAndRender()}; $('#workoutForm').onsubmit = event => {
  event.preventDefault();
  const workout = {id:editingWorkoutId || Date.now(), name:$('#workoutName').value.trim(), type:$('#workoutType').value, duration:Number($('#workoutDuration').value), date:$('#workoutDate').value};
  if (editingWorkoutId) Object.assign(data.workouts.find(item => item.id === editingWorkoutId), workout);
  else data.workouts.unshift(workout);
  editingWorkoutId = null;
  $('#workoutForm').reset();
  closeDialogs();
  persistAndRender();
};
$('#taskFilter').onchange=render; $$('.segmented button').forEach(b=>b.onclick=()=>{$$('.segmented button').forEach(x=>x.classList.remove('selected'));b.classList.add('selected');currentRange=b.dataset.range;render()});
function emptyState(title, detail, action = '', kind = '') {
  return `<div class="empty-state"><strong>${title}</strong><p>${detail}</p>${action ? `<button class="text-btn" data-empty-action="${kind}">${action}<span class="icon icon-arrow" aria-hidden="true"></span></button>` : ''}</div>`;
}
function refreshMetrics() {
  const metrics = dashboardMetrics(data, today);
  const count = metrics.workouts.length;
  const status = trainingStatus(count);
  $('#completionStat').textContent = `${metrics.completion}%`;
  $('#completionDetail').textContent = `${metrics.completed} of ${metrics.total} tasks this week`;
  $('#dueStat').textContent = metrics.dueToday;
  $('#focusStat').innerHTML = `${metrics.minutes}<span class="stat-unit"> min</span>`;
  $('#workoutStat').innerHTML = `${count}<span class="stat-unit"> / 4</span>`;
  $('#workoutBig').textContent = count;
  $('#workoutRing').textContent = `${count}/4`;
  $('#trainingTitle').textContent = status.title;
  $('#trainingDetail').textContent = status.detail;
  $('#workoutGoalCopy').textContent = status.detail;
  ['#homeGoal','#goalBar'].forEach(selector => { $(selector).value = Math.min(count,4); $(selector).textContent = `${count} of 4`; });
  $('#weekLabel').textContent = `${prettyDate(metrics.week[0])} – ${prettyDate(metrics.week[6])}`;
  $('#workoutTypes').innerHTML = ['Strength','Cardio','Mobility','Recovery'].map(type=>`<span>${type}<b>${metrics.workouts.filter(workout=>workout.type===type).length}</b></span>`).join('');
  $('#weeklyChart').innerHTML = metrics.days.map((day,i)=>`<i class="bar ${i===6?'current':''}" style="height:${day.percent}%" title="${prettyDate(day.date)}: ${day.completed} of ${day.total} tasks complete (${day.percent}%)"></i>`).join('');
  $('#weeklyChart').setAttribute('aria-label', metrics.days.map(day=>`${day.label} ${prettyDate(day.date)}: ${day.completed} of ${day.total} tasks complete, ${day.percent} percent`).join('; '));
  $('#chartLabels').innerHTML = metrics.days.map((day,i)=>`<span class="${i===6?'current':''}">${day.label}</span>`).join('');
  $('#pulseTotal').textContent = metrics.days.reduce((sum,day)=>sum+day.completed,0);
  $('#chartFoot').textContent = metrics.days.some(day=>day.total) ? 'Completed tasks as a share of tasks due each day.' : 'No tasks due in the last 7 days. Your record starts with the first one.';
}

function loadMotivation(){fetch('/api/motivation').then(r=>r.json()).then(result=>{$('#motivationText').value=result.text||''}).catch(()=>{$('#motivationText').value=localStorage.getItem('taskflow-motivation')||''})}
function saveMotivation(){const text=$('#motivationText').value;localStorage.setItem('taskflow-motivation',text);fetch('/api/motivation',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})}).then(()=>{$('#motivationStatus').textContent='Saved to your database';setTimeout(()=>$('#motivationStatus').textContent='Saved to your database',1800)}).catch(()=>{$('#motivationStatus').textContent='Saved on this device'})}
function loadNote(){const n=data.notes.find(x=>x.id===selectedNoteId);if(n){$('#noteTitle').value=n.title;$('#noteBody').value=n.body}else{$('#noteTitle').value='';$('#noteBody').value=''}} loadNote(); $('#saveNoteBtn').onclick=()=>{let n=data.notes.find(x=>x.id===selectedNoteId);if(!n){n={id:Date.now(),date:iso(today)};data.notes.unshift(n);selectedNoteId=n.id}n.title=$('#noteTitle').value||'Untitled note';n.body=$('#noteBody').value;persistAndRender()}; $('#addNoteBtn').onclick=()=>{selectedNoteId=null;loadNote();$$('.note-tile').forEach(x=>x.classList.remove('selected'))};
$('#reminderToggle').onclick=()=>{data.reminders=!data.reminders;persistAndRender();if(data.reminders&&'Notification'in window)Notification.requestPermission()}; $('#notifyBtn').onclick=()=>{if('Notification'in window)Notification.requestPermission().then(()=>{data.reminders=true;persistAndRender()})}; $('#installBtn').onclick=()=>{if(window.deferredPrompt){window.deferredPrompt.prompt()}else{alert('Use your browser menu and choose “Add to Home screen”.')}};
$('#saveMotivation').onclick=saveMotivation; $('#shuffleMotivation').onclick=()=>{$('#motivationText').value=motivationQuotes[Math.floor(Math.random()*motivationQuotes.length)];saveMotivation()};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();window.deferredPrompt=e}); if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js'); render(); loadMotivation();
async function hydrate() {
  data = await store.load();
  selectedNoteId = selectedNoteId ?? data.notes[0]?.id;
  loadNote();
  render();
}
hydrate();
window.addEventListener('online', hydrate);

$('#homeLogWorkout').onclick = () => openWorkoutModal();
document.addEventListener('click', event => { const button = event.target.closest('[data-empty-action]'); if(button?.dataset.emptyAction === 'task') openTaskModal(); });
