'use strict';

/* LIXAN.CC dashboard — plain JavaScript, no build step. */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const ui = {
  data: null,
  view: 'lobby',
  agentId: null,
  taskId: null,
  depts: [],
  deptMap: {},
  agentMap: {},
};

const STEPS = ['planned', 'doing', 'review', 'done'];
const STEP_LABEL = { planned: 'Planned', doing: 'Doing', review: 'In review', done: 'Done' };
const TASK_STATUS = { queued: 'In queue', planned: 'Planned', doing: 'Doing', review: 'In review', done: 'Done' };
const AGENT_STATUS = { working: 'Working', waiting: 'Waiting', idle: 'Idle', done: 'Done' };
const PROGRESS = { queued: 0, planned: 15, doing: 50, review: 80, done: 100 };

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function localDay(iso) {
  const d = new Date(iso);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function timeHM(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function ago(iso) {
  if (!iso) return '';
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return s + 's ago';
  const m = Math.floor(s / 60);
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ago';
  return Math.floor(h / 24) + 'd ago';
}

function dept(id) {
  return ui.deptMap[id] || { id, name: id, short: id, icon: '•', tagline: '' };
}
function deptShort(id) {
  const d = dept(id);
  return d.short || d.name;
}
function agentOf(id) {
  return ui.agentMap[id] || null;
}
function agentName(id) {
  const a = agentOf(id);
  return a ? a.name : 'Agent';
}
function agentStatusLabel(a) {
  return AGENT_STATUS[a.status] || a.status;
}
function isBusy(a) {
  return a.status === 'working' || a.status === 'waiting';
}

/* ----------------------------------------------------------------- html bits */

function avatarHtml(a, extra = '') {
  return '<span class="avatar c-' + esc(a.color) + ' ' + (a.status === 'working' ? 'is-working ' : '') + extra + '">' + esc(a.initials) + '</span>';
}

function pillHtml(a) {
  return '<span class="pill ' + esc(a.status) + '"><i class="dot ' + esc(a.status) + '"></i>' + esc(agentStatusLabel(a)) + '</span>';
}

function barHtml(task) {
  const active = task.status === 'planned' || task.status === 'doing' || task.status === 'review';
  return '<div class="bar ' + (active ? 'active' : '') + '"><i style="width:' + (PROGRESS[task.status] || 0) + '%"></i></div>';
}

function stepsHtml(task) {
  const cur = STEPS.indexOf(task.status);
  return '<div class="steps">' + STEPS.map((st, i) => {
    let cls = '';
    if (task.status === 'done') cls = 'done';
    else if (task.status !== 'queued') {
      if (i < cur) cls = 'done';
      else if (i === cur) cls = 'current';
    }
    return '<i class="' + cls + '"></i>';
  }).join('') + '</div>';
}

/* -------------------------------------------------------------------- render */

function render() {
  const d = ui.data;
  if (!d) return;

  ui.depts = d.departments;
  ui.deptMap = {};
  d.departments.forEach((x) => { ui.deptMap[x.id] = x; });
  ui.agentMap = {};
  d.agents.forEach((x) => { ui.agentMap[x.id] = x; });

  renderMode(d);
  renderLobby(d);
  renderOffice(d);
  renderBoard(d);
  renderCompany(d);
  renderReports(d);
  if (ui.agentId) renderDrawer();
  if (ui.taskId) renderModal();
}

function renderMode(d) {
  const el = $('#modeBadge');
  const live = d.ai.mode !== 'demo';
  el.className = 'mode-badge ' + (live ? 'live' : 'demo');
  el.textContent = live ? d.ai.label : 'DEMO MODE — scripted AI replies';
  el.title = d.ai.label;
}

function statHtml(value, label, cls = '') {
  return '<div class="stat ' + cls + '"><b>' + esc(value) + '</b><span>' + esc(label) + '</span></div>';
}

function activeAgents(d) {
  return d.agents.filter(isBusy).length;
}
function activeTasks(d) {
  return d.tasks.filter((t) => t.status === 'planned' || t.status === 'doing' || t.status === 'review').length;
}
function doneToday(d) {
  return d.tasks.filter((t) => t.status === 'done' && t.completedAt && localDay(t.completedAt) === d.today).length;
}

/* -------------------------------------------------------------------- lobby */

function agentCardHtml(a) {
  const t = a.currentTask;
  return (
    '<button type="button" class="agent-card ' + (isBusy(a) ? 'busy' : '') + '" data-agent="' + esc(a.id) + '">' +
      '<div class="agent-top">' + avatarHtml(a) +
        '<div class="who"><b>' + esc(a.name) + '</b><span>' + esc(a.role) + '</span></div>' +
        pillHtml(a) +
      '</div>' +
      (t
        ? '<div class="agent-task"><i class="dot ' + (t.status === 'review' ? 'waiting' : 'working') + '"></i><span class="txt">' + esc(t.title) + '</span></div>' + barHtml(t)
        : '<div class="agent-task empty">No task right now. Ready for work.</div>') +
      '<div class="agent-meta"><span>' + esc(deptShort(a.department)) + '</span><span>' +
        (a.queueLength ? a.queueLength + ' in queue · ' : '') + a.doneToday + ' done today</span></div>' +
    '</button>'
  );
}

function feedHtml(events, emptyText) {
  if (!events.length) return '<li class="e-boot"><span class="feed-dot"></span><span>' + esc(emptyText || 'No activity yet.') + '</span></li>';
  return events.map((e) => (
    '<li class="e-' + esc(String(e.type || '').replace(/_/g, '-')) + '">' +
      '<span class="feed-dot"></span>' +
      '<span class="when" title="' + esc(timeHM(e.at)) + '">' + esc(ago(e.at)) + '</span>' +
      '<span>' + esc(e.text) + '</span>' +
    '</li>'
  )).join('');
}

function renderLobby(d) {
  $('#lobbyStats').innerHTML =
    statHtml(activeAgents(d) + ' / ' + d.agents.length, 'Agents on a task', '') +
    statHtml(activeTasks(d), 'Tasks in progress', 'magenta') +
    statHtml(doneToday(d), 'Tasks done today', 'green') +
    statHtml(d.tasks.filter((t) => t.status === 'queued').length, 'Tasks in queue', 'yellow');

  $('#lobbyAgents').innerHTML = d.agents.map(agentCardHtml).join('');
  $('#lobbyFeed').innerHTML = feedHtml(d.events.slice(0, 16), 'No activity yet. Give a task on the Tasks page.');
}

/* ------------------------------------------------------------------- office */

function bubbleHtml(state) {
  if (state === 'working') return '<span class="tdot"><i></i><i></i><i></i></span>';
  if (state === 'waiting') return '<span>reading…</span>';
  if (state === 'done') return '<span>✓ done</span>';
  return '<span>z z</span>';
}

function screenHtml(state) {
  if (state === 'working') return '<i class="ln"></i><i class="ln"></i><i class="ln"></i>';
  if (state === 'waiting') return '<span class="txt">…</span>';
  if (state === 'done') return '<span class="txt">✓</span>';
  return '<span class="txt">z z</span>';
}

function deskHtml(a) {
  const t = a.currentTask;
  const state = t ? (t.status === 'review' ? 'waiting' : 'working') : (a.status === 'done' ? 'done' : 'idle');
  const statusDot = state === 'working' ? 'working' : state;
  return (
    '<button type="button" class="desk scene-desk d-' + esc(a.color) + ' ' + (isBusy(a) ? 'busy' : '') + '" data-agent="' + esc(a.id) + '">' +
      '<div class="scene" aria-hidden="true">' +
        '<div class="worker ' + state + '">' +
          '<div class="bubble ' + state + '">' + bubbleHtml(state) + '</div>' +
          '<div class="head">' + esc(a.initials) + '</div>' +
          '<div class="torso"></div>' +
        '</div>' +
        '<div class="mug"><i></i><i></i></div>' +
        '<div class="desk-m"></div>' +
        '<div class="monitor ' + state + '"><div class="screen">' + screenHtml(state) + '</div><div class="stand"></div></div>' +
      '</div>' +
      '<div class="desk-top">' +
        '<div class="who"><b>' + esc(a.name) + '</b><span>' + esc(a.role) + '</span></div>' +
        '<i class="dot ' + statusDot + '" title="' + esc(agentStatusLabel(a)) + '"></i>' +
      '</div>' +
      (t
        ? '<div class="desk-task">' + esc(t.title) + '</div>' + stepsHtml(t) + barHtml(t) +
          '<div class="desk-foot"><span>' + esc(agentStatusLabel(a)) + '</span><span>' + esc(STEP_LABEL[t.status] || '') + ' · ' + esc(ago(t.statusSince)) + '</span></div>'
        : '<div class="desk-task empty">' + (a.queueLength ? 'Getting ready…' : 'Desk is quiet. Waiting for a task.') + '</div>' +
          '<div class="desk-foot"><span>' + esc(agentStatusLabel(a)) + '</span><span>' + (a.queueLength ? a.queueLength + ' in queue' : 'Idle') + '</span></div>') +
    '</button>'
  );
}

function renderOffice(d) {
  $('#officeRooms').innerHTML = d.departments.map((dep) => {
    const agents = d.agents.filter((a) => a.department === dep.id);
    const busy = agents.filter(isBusy).length;
    return (
      '<div class="room floor-room room-' + esc(dep.id) + '">' +
        '<div class="room-head">' +
          '<span class="room-icon">' + esc(dep.icon) + '</span>' +
          '<div><b>' + esc(dep.name) + '</b><small>' + esc(dep.tagline) + '</small></div>' +
          '<span class="room-count">' + busy + ' / ' + agents.length + ' working</span>' +
        '</div>' +
        agents.map(deskHtml).join('') +
      '</div>'
    );
  }).join('');
}

/* -------------------------------------------------------------------- board */

function taskCardHtml(t) {
  const a = agentOf(t.agentId);
  const active = t.status === 'planned' || t.status === 'doing' || t.status === 'review';
  return (
    '<button type="button" class="task-card ' + (active ? 'active' : '') + '" data-task="' + esc(t.id) + '">' +
      '<b>' + esc(t.title) + '</b>' +
      '<div class="tc-meta"><span class="tc-dept">' + esc(deptShort(t.department)) + ' · ' + esc(a ? a.name : 'Agent') + '</span><span>' + esc(ago(t.statusSince)) + '</span></div>' +
      (t.status !== 'queued' ? '<div class="tc-bar">' + barHtml(t) + '</div>' : '') +
    '</button>'
  );
}

function renderBoard(d) {
  const cols = [
    { id: 'queued', label: 'In queue' },
    { id: 'planned', label: 'Planned' },
    { id: 'doing', label: 'Doing' },
    { id: 'review', label: 'In review' },
    { id: 'done', label: 'Done' },
  ];
  $('#board').innerHTML = cols.map((c) => {
    let list = d.tasks.filter((t) => t.status === c.id);
    if (c.id === 'done') {
      list = list.sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt))).slice(0, 12);
    } else {
      list = list.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    }
    return (
      '<div class="col col-' + c.id + '">' +
        '<div class="col-head"><span>' + c.label + '</span><span class="n">' + list.length + '</span></div>' +
        '<div class="col-list">' +
          (list.length ? list.map(taskCardHtml).join('') : '<div class="col-empty">Nothing here yet.</div>') +
        '</div>' +
      '</div>'
    );
  }).join('');
}

/* ------------------------------------------------------------------ company */

function renderCompany(d) {
  $('#companyStats').innerHTML =
    statHtml(d.departments.length, 'Departments', '') +
    statHtml(d.agents.length, 'AI agents', 'magenta') +
    statHtml(d.tasks.length, 'Tasks in total', 'yellow') +
    statHtml(doneToday(d), 'Tasks done today', 'green');

  $('#companyDepts').innerHTML = d.departments.map((dep) => {
    const agents = d.agents.filter((a) => a.department === dep.id);
    const tasks = d.tasks.filter((t) => t.department === dep.id);
    return (
      '<div class="panel dept-card">' +
        '<div class="dc-head"><span class="room-icon">' + esc(dep.icon) + '</span><b>' + esc(dep.name) + '</b></div>' +
        '<p>' + esc(dep.tagline) + '</p>' +
        agents.map((a) => (
          '<div class="dc-agent" role="button" tabindex="0" data-agent="' + esc(a.id) + '" style="cursor:pointer">' + avatarHtml(a) +
            '<div class="who"><b>' + esc(a.name) + '</b><span>' + esc(a.role) + '</span></div>' + pillHtml(a) +
          '</div>'
        )).join('') +
        '<div class="dc-nums"><span>' + tasks.filter((t) => t.status === 'queued' || t.status === 'planned' || t.status === 'doing' || t.status === 'review').length + ' open tasks</span><span>' + tasks.filter((t) => t.status === 'done').length + ' done</span></div>' +
      '</div>'
    );
  }).join('');
}

/* ------------------------------------------------------------------ reports */

function renderReports(d) {
  const today = d.today;
  const eventsToday = d.events.filter((e) => localDay(e.at) === today);

  $('#reportsDate').textContent = 'Today is ' + new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '. Check here that every agent is working and what they are working on.';

  $('#reportsStats').innerHTML =
    statHtml(d.agents.filter(isBusy).length, 'Agents busy right now', '') +
    statHtml(doneToday(d), 'Tasks finished today', 'green') +
    statHtml(activeTasks(d), 'Tasks in progress', 'magenta') +
    statHtml(d.agents.reduce((n, a) => n + a.doneToday, 0), 'Agent completions today', 'yellow');

  $('#reportsAgents').innerHTML = d.agents.map((a) => {
    const t = a.currentTask;
    const acts = (a.activity || []).filter((x) => localDay(x.at) === today);
    const doneList = d.tasks.filter((x) => x.agentId === a.id && x.status === 'done' && x.completedAt && localDay(x.completedAt) === today);
    return (
      '<div class="panel report-card">' +
        '<div class="report-head">' + avatarHtml(a) +
          '<div class="who"><b>' + esc(a.name) + '</b><span>' + esc(a.role) + ' · ' + esc(deptShort(a.department)) + '</span></div>' +
          pillHtml(a) +
        '</div>' +
        '<div class="report-nums">' +
          '<span><b>' + a.doneToday + '</b> done today</span>' +
          '<span><b>' + a.queueLength + '</b> in queue</span>' +
          '<span><b>' + (a.stats && a.stats.done ? a.stats.done : 0) + '</b> done all time</span>' +
        '</div>' +
        (t
          ? '<div class="report-now"><b>Working on:</b> ' + esc(t.title) + ' <span style="color:var(--muted)">(' + esc(TASK_STATUS[t.status] || t.status) + ')</span></div>'
          : '<div class="report-now empty">Not working on a task right now.</div>') +
        (doneList.length
          ? '<ul class="report-log">' + doneList.map((x) => '<li><time>' + esc(timeHM(x.completedAt)) + '</time><span>Finished: ' + esc(x.title) + '</span></li>').join('') + '</ul>'
          : '') +
        (acts.length
          ? '<ul class="report-log">' + acts.slice(0, 8).map((x) => '<li><time>' + esc(timeHM(x.at)) + '</time><span>' + esc(x.text) + '</span></li>').join('') + '</ul>'
          : (doneList.length ? '' : '<p class="report-empty">No activity from this agent today yet.</p>')) +
      '</div>'
    );
  }).join('');

  $('#reportsLog').innerHTML = feedHtml(eventsToday.slice(0, 40), 'No company activity logged today yet.');
}

/* ------------------------------------------------------------------- drawer */

function timelineHtml(task) {
  return '<ul class="timeline">' + STEPS.map((st) => {
    const step = (task.steps || []).find((x) => x.name === st);
    const cur = STEPS.indexOf(task.status);
    const i = STEPS.indexOf(st);
    let cls = '';
    if (task.status === 'done') cls = 'done';
    else if (task.status !== 'queued' && i < cur) cls = 'done';
    else if (task.status !== 'queued' && i === cur) cls = 'current';
    return '<li class="' + cls + '"><b>' + esc(STEP_LABEL[st]) + '</b><span>' + (step ? esc(timeHM(step.at)) + ' · ' + esc(ago(step.at)) : 'Not yet') + '</span></li>';
  }).join('') + '</ul>';
}

function resultHtml(task) {
  if (!task.result) {
    if (task.status === 'done') return '<div class="result-box"><div class="rb-head"><span>Work result</span></div><p class="result-text">No result was saved for this task.</p></div>';
    if (task.status === 'queued' || task.status === 'planned') return '<div class="result-box"><div class="rb-head"><span>Work result</span></div><p class="result-text">' + (task.status === 'queued' ? 'Waiting in the queue. The agent starts soon.' : 'The agent is reading the task and making a plan.') + '</p></div>';
    return '<div class="result-box"><div class="rb-head"><span>Work result</span><span class="tag">Writing…</span></div><p class="result-text">The agent is writing the result now. It appears here when ready.</p></div>';
  }
  const live = task.resultMode && task.resultMode !== 'demo';
  return (
    '<div class="result-box">' +
      '<div class="rb-head"><span>Work result</span><span class="tag ' + (live ? 'live' : '') + '">' + (live ? 'Live AI reply' : 'DEMO reply') + '</span></div>' +
      '<p class="result-text">' + esc(task.result) + '</p>' +
    '</div>'
  );
}

function renderDrawer() {
  const d = ui.data;
  const a = agentOf(ui.agentId);
  const body = $('#drawerBody');
  if (!a) { body.innerHTML = ''; return; }
  const t = a.currentTask;
  const queue = d.tasks.filter((x) => x.agentId === a.id && x.status === 'queued').sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
  const acts = (a.activity || []).slice(0, 14);

  body.innerHTML =
    '<div class="drawer-head">' + avatarHtml(a, 'lg') +
      '<div class="who"><b>' + esc(a.name) + '</b><span>' + esc(a.role) + '</span></div>' +
      '<button type="button" class="close-btn" data-close-drawer aria-label="Close agent panel">×</button>' +
    '</div>' +
    '<div class="modal-meta">' + pillHtml(a) + '<span class="tag dept">' + esc(dept(a.department).name) + '</span>' +
      '<span>Queue: ' + queue.length + '</span><span>Done today: ' + a.doneToday + '</span></div>' +

    '<div class="drawer-sec"><h3>Current task</h3>' +
      (t
        ? '<div class="drawer-box"><div class="dt">' + esc(t.title) + '</div>' + stepsHtml(t) + barHtml(t) +
            '<div class="dm">' + esc(TASK_STATUS[t.status] || t.status) + ' · started ' + esc(ago(t.startedAt)) + '</div></div>' +
          resultHtml(t) +
          '<div class="modal-actions"><button type="button" class="btn ghost small" data-task="' + esc(t.id) + '">Open task details</button></div>'
        : '<div class="drawer-box">' + (a.queueLength ? 'Between tasks. The next queued task starts in a moment.' : 'No task right now. Use the Tasks page to give ' + esc(a.name) + ' work.') + '</div>') +
    '</div>' +

    '<div class="drawer-sec"><h3>Task queue (' + queue.length + ')</h3>' +
      (queue.length
        ? '<ul class="drawer-queue">' + queue.map((x, i) => '<li>' + (i + 1) + '. ' + esc(x.title) + '</li>').join('') + '</ul>'
        : '<div class="drawer-box" style="color:var(--muted)">Queue is empty.</div>') +
    '</div>' +

    '<div class="drawer-sec"><h3>Recent activity</h3>' +
      (acts.length
        ? '<ul class="drawer-activity">' + acts.map((x) => '<li><time>' + esc(timeHM(x.at)) + '</time><span>' + esc(x.text) + '</span></li>').join('') + '</ul>'
        : '<div class="drawer-box" style="color:var(--muted)">No activity yet.</div>') +
    '</div>';
}

function openAgent(id) {
  if (!agentOf(id)) return;
  ui.agentId = id;
  renderDrawer();
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#drawerBackdrop').classList.add('show');
}

function closeDrawer() {
  ui.agentId = null;
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  if (!ui.taskId) $('#drawerBackdrop').classList.remove('show');
}

/* -------------------------------------------------------------------- modal */

function renderModal() {
  const d = ui.data;
  const t = d.tasks.find((x) => x.id === ui.taskId);
  const body = $('#modalBody');
  if (!t) { closeModal(); return; }
  const a = agentOf(t.agentId);
  const active = t.status === 'done' || t.status === 'queued' ? false : true;

  body.innerHTML =
    '<div class="modal-head"><h2>' + esc(t.title) + '</h2><button type="button" class="close-btn" data-close-modal aria-label="Close task">×</button></div>' +
    '<div class="modal-meta">' +
      '<span class="tag dept">' + esc(dept(t.department).name) + '</span>' +
      '<span class="pill ' + (t.status === 'done' ? 'done' : t.status === 'review' ? 'waiting' : t.status === 'doing' || t.status === 'planned' ? 'working' : 'idle') + '">' + esc(TASK_STATUS[t.status] || t.status) + '</span>' +
      (a ? '<span>Agent: ' + esc(a.name) + '</span>' : '') +
      '<span>From: ' + esc(t.createdBy || 'Anathi') + '</span>' +
      '<span>Created ' + esc(ago(t.createdAt)) + '</span>' +
    '</div>' +
    (t.description ? '<p style="color:#c8d6f2;font-size:13.5px;margin:0 0 14px">' + esc(t.description) + '</p>' : '') +
    timelineHtml(t) +
    (t.status !== 'queued' ? '<div style="margin-bottom:14px">' + barHtml(t) + '</div>' : '') +
    resultHtml(t) +
    '<div class="modal-actions">' +
      (a ? '<button type="button" class="btn ghost small" data-agent="' + esc(a.id) + '">Open ' + esc(a.name) + '\'s desk</button>' : '') +
      (!active ? '<button type="button" class="btn ghost small" data-requeue="' + esc(t.id) + '">Run this task again</button>' : '') +
    '</div>';
}

function openTask(id) {
  ui.taskId = id;
  renderModal();
  $('#modal').classList.add('open');
  $('#modal').setAttribute('aria-hidden', 'false');
}

function closeModal() {
  ui.taskId = null;
  $('#modal').classList.remove('open');
  $('#modal').setAttribute('aria-hidden', 'true');
}

/* -------------------------------------------------------------------- toast */

let toastTimer = null;
function toast(text, isError = false) {
  const el = $('#toast');
  el.textContent = text;
  el.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3200);
}

/* --------------------------------------------------------------------- forms */

function fillSelects(d) {
  const deptSel = $('#taskDept');
  const agentSel = $('#taskAgent');
  const prevDept = deptSel.value;
  deptSel.innerHTML = d.departments.map((x) => '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>').join('');
  if (prevDept && ui.deptMap[prevDept]) deptSel.value = prevDept;

  const prevAgent = agentSel.value;
  agentSel.innerHTML = '<option value="">Auto — department lead</option>' +
    d.agents.map((a) => '<option value="' + esc(a.id) + '">' + esc(a.name) + ' — ' + esc(a.role) + '</option>').join('');
  if (prevAgent && ui.agentMap[prevAgent]) agentSel.value = prevAgent;
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
  return data;
}

async function onTaskSubmit(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  const title = $('#taskTitle').value.trim();
  if (!title) return;
  btn.disabled = true;
  try {
    const agentId = $('#taskAgent').value;
    const department = $('#taskDept').value;
    const out = await postJson('/api/tasks', { title, description: $('#taskDesc').value.trim(), department, agentId: agentId || undefined });
    const a = agentOf(out.task.agentId);
    e.target.reset();
    fillSelects(ui.data);
    toast('Task assigned to ' + (a ? a.name + ' (' + deptShort(a.department) + ')' : 'the agent') + '.');
    await fetchState();
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
}

async function onGoalSubmit(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  const goal = $('#goalInput').value.trim();
  if (!goal) return;
  btn.disabled = true;
  const oldText = btn.textContent;
  btn.textContent = 'Victoria is planning…';
  try {
    const out = await postJson('/api/ceo/plan', { goal });
    e.target.reset();
    toast('Victoria split the goal into ' + out.count + ' tasks' + (out.mode === 'demo' ? ' (demo plan, no AI key connected).' : '.'));
    await fetchState();
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = oldText;
  }
}

async function onPaReport() {
  const btn = $('#paBtn');
  const out = $('#paReport');
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = 'Charlotte is checking…';
  try {
    const res = await postJson('/api/pa/report', {});
    out.textContent = res.report;
    toast('Charlotte sent a report to SAV.');
    await fetchState();
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

async function onRequeue(id) {
  try {
    await postJson('/api/tasks/' + encodeURIComponent(id) + '/requeue');
    toast('Task sent back to the queue.');
    closeModal();
    await fetchState();
  } catch (err) {
    toast(err.message, true);
  }
}

/* --------------------------------------------------------------------- views */

function setView(view) {
  if (!['lobby', 'office', 'tasks', 'company', 'reports'].includes(view)) view = 'lobby';
  ui.view = view;
  $$('.view').forEach((s) => s.classList.toggle('active', s.id === 'view-' + view));
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
}

/* -------------------------------------------------------------------- events */

function bindEvents() {
  $$('.tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  $$('[data-view-link]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); setView(a.dataset.viewLink); }));

  document.addEventListener('click', (e) => {
    const t = e.target;
    const requeueBtn = t.closest('[data-requeue]');
    if (requeueBtn) { onRequeue(requeueBtn.dataset.requeue); return; }

    const closeD = t.closest('[data-close-drawer]');
    if (closeD) { closeDrawer(); return; }

    const closeM = t.closest('[data-close-modal]');
    if (closeM) { closeModal(); return; }

    if (t.id === 'modal') { closeModal(); return; }
    if (t.id === 'drawerBackdrop') { closeDrawer(); closeModal(); return; }

    const agentEl = t.closest('[data-agent]');
    if (agentEl) { openAgent(agentEl.dataset.agent); return; }

    const taskEl = t.closest('[data-task]');
    if (taskEl) { openTask(taskEl.dataset.task); return; }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (ui.taskId) closeModal();
      else if (ui.agentId) closeDrawer();
    }
    if (e.key === 'Enter' && e.target && e.target.matches && e.target.matches('[data-agent][tabindex]')) {
      openAgent(e.target.dataset.agent);
    }
  });

  $('#taskDept').addEventListener('change', () => {
    // Picking a department means "let the department lead do it".
    $('#taskAgent').value = '';
  });

  $('#taskForm').addEventListener('submit', onTaskSubmit);
  $('#goalForm').addEventListener('submit', onGoalSubmit);
  const paBtn = $('#paBtn');
  if (paBtn) paBtn.addEventListener('click', onPaReport);
}

/* --------------------------------------------------------------------- boot */

async function fetchState() {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error('State request failed');
    const data = await res.json();
    const first = !ui.data;
    ui.data = data;
    if (first) fillSelects(data);
    render();
  } catch (err) {
    const el = $('#modeBadge');
    if (el) { el.className = 'mode-badge demo'; el.textContent = 'Server not reachable'; }
  }
}

function boot() {
  bindEvents();
  const hash = (location.hash || '').replace('#', '');
  setView(hash || 'lobby');
  fetchState();
  setInterval(() => {
    if (!document.hidden) fetchState();
  }, 1500);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) fetchState();
  });
  window.addEventListener('hashchange', () => {
    const v = (location.hash || '').replace('#', '');
    if (v && v !== ui.view) setView(v);
  });
}

document.addEventListener('DOMContentLoaded', boot);
