/* ===== Student Attendance Monitoring System ===== */
const KEY = 'attendance-system-v1';
const USERS_KEY = 'attendance-system-users-v1';
const SESSION_KEY = 'attendance-system-session-v1';
const STATUSES = ['Present', 'Absent', 'Late', 'Excused'];
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// Each signed-in username has its own attendance data.
const emptyState = () => ({ students: [], records: {}, settings: { maxAbs: 3, minPct: 75 }, theme: 'light' });
let state = emptyState();
let activeUser = null;
let authMode = 'signin';
let draft = {};
const save = () => { if (activeUser) localStorage.setItem(KEY + ':' + activeUser, JSON.stringify(state)); };
const readUsers = () => { try { return JSON.parse(localStorage.getItem(USERS_KEY)) || {}; } catch { return {}; } };
const passwordHash = async (password, salt) => {
  const bytes = new TextEncoder().encode(salt + password);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
};
function setAuthMode(mode) {
  authMode = mode;
  $('#authTitle').textContent = mode === 'signin' ? 'Welcome back' : 'Create your account';
  $('#authSubtitle').textContent = mode === 'signin' ? 'Sign in to manage student attendance.' : 'Set up an account to start managing attendance.';
  $('#authSubmit').textContent = mode === 'signin' ? 'Sign in' : 'Create account';
  $('#authSwitchText').textContent = mode === 'signin' ? "Don't have an account?" : 'Already have an account?';
  $('#authToggle').textContent = mode === 'signin' ? 'Create account' : 'Sign in';
  $('#authPassword').value = '';
  $('#authError').textContent = '';
}
function startApp(username) {
  activeUser = username;
  try { state = { ...emptyState(), ...(JSON.parse(localStorage.getItem(KEY + ':' + username)) || {}) }; }
  catch { state = emptyState(); }
  state.settings = { ...emptyState().settings, ...(state.settings || {}) };
  sessionStorage.setItem(SESSION_KEY, username);
  $('#signedInUser').textContent = username;
  $('#authScreen').hidden = true;
  $('#appShell').hidden = false;
  $('#maxAbs').value = state.settings.maxAbs;
  $('#minPct').value = state.settings.minPct;
  // Restore this tab's sign-in session, if one exists.
const rememberedUser = sessionStorage.getItem(SESSION_KEY);
if (rememberedUser && readUsers()[rememberedUser]) startApp(rememberedUser);
else { sessionStorage.removeItem(SESSION_KEY); setAuthMode('signin'); }
}
function logout() {
  sessionStorage.removeItem(SESSION_KEY);
  activeUser = null; state = emptyState(); draft = {};
  $('#appShell').hidden = true; $('#authScreen').hidden = false;
  $('#authForm').reset(); setAuthMode('signin');
}
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const norm = t => t.trim().replace(/\s+/g, ' ').toLowerCase();

// ---- Calculations ----
function statsFor(id) {
  const c = { Present: 0, Absent: 0, Late: 0, Excused: 0 };
  Object.values(state.records).forEach(day => { if (day[id]) c[day[id]]++; });
  const total = c.Present + c.Late + c.Absent;        // excused days are not counted
  const pct = total ? Math.round(((c.Present + c.Late) / total) * 100) : null;
  const risky = total > 0 && (c.Absent >= state.settings.maxAbs || pct < state.settings.minPct);
  return { ...c, total, pct, risky };
}
const barColor = p => p === null ? 'var(--line)' : p >= 90 ? 'var(--teal)' : p >= state.settings.minPct ? 'var(--amber)' : 'var(--coral)';

// ---- UI helpers ----
let toastTimer;
function toast(msg, err) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = 'toast', 2800);
}
function countUp(el, to, suffix = '') {
  const start = performance.now();
  (function tick(now) {
    const p = Math.min((now - start) / 700, 1);
    el.textContent = Math.round(to * p) + suffix;
    if (p < 1) requestAnimationFrame(tick);
  })(start);
}

// ---- Renderers ----
function renderStats() {
  const all = state.students.map(s => statsFor(s.id));
  const withData = all.filter(s => s.pct !== null);
  const avg = withData.length ? Math.round(withData.reduce((a, s) => a + s.pct, 0) / withData.length) : 0;
  const cards = [
    ['Students', state.students.length, ''], ['Average attendance', avg, '%'],
    ['Students at risk', all.filter(s => s.risky).length, ''], ['Days recorded', Object.keys(state.records).length, '']
  ];
  $('#stats').innerHTML = cards.map(c => `<div class="stat"><b data-n="${c[1]}" data-x="${c[2]}">0</b><span>${c[0]}</span></div>`).join('');
  $$('#stats b').forEach(b => countUp(b, +b.dataset.n, b.dataset.x));
}

function renderAlerts() {
  const risky = state.students.map(s => ({ s, st: statsFor(s.id) })).filter(x => x.st.risky);
  $('#alerts').innerHTML = risky.length
    ? risky.map(({ s, st }) => `<div class="alert">⚠️ <span><b>${esc(s.name)}</b> (${esc(s.section)}) has ${st.Absent} absence${st.Absent === 1 ? '' : 's'} and ${st.pct}% attendance. Please follow up.</span></div>`).join('')
    : (state.students.length ? '<div class="alert ok">✅ No student is over the absence limit.</div>' : '');
}

function renderStudents() {
  $('#studentEmpty').style.display = state.students.length ? 'none' : 'block';
  $('#studentBody').innerHTML = state.students.map((s, i) => {
    const st = statsFor(s.id);
    const badge = st.pct === null ? '<span class="badge b-new">No data</span>'
      : st.risky ? '<span class="badge b-bad">High absences</span>'
      : st.pct >= 90 ? '<span class="badge b-good">Good</span>' : '<span class="badge b-warn">Watch</span>';
    return `<tr class="${st.risky ? 'risk' : ''}" style="animation-delay:${i * 40}ms">
      <td>${esc(s.id)}</td><td>${esc(s.name)}</td><td>${esc(s.section)}</td>
      <td><span class="pct">${st.pct === null ? '—' : st.pct + '%'}</span>
        <div class="bar"><i data-w="${st.pct || 0}" style="background:${barColor(st.pct)}"></i></div></td>
      <td>${st.Absent}</td><td>${badge}</td>
      <td><button class="danger" data-del="${esc(s.id)}" title="Remove student">🗑</button></td></tr>`;
  }).join('');
  requestAnimationFrame(() => requestAnimationFrame(() => $$('.bar i').forEach(i => i.style.width = i.dataset.w + '%')));
}

function renderAttendance() {
  const date = $('#attDate').value;
  if (!state.students.length) { $('#attList').innerHTML = '<p class="empty">Add students first, then come back to take attendance.</p>'; return; }
  $('#attList').innerHTML = state.students.map(s => `
    <div class="att-row"><div><b>${esc(s.name)}</b><br><small class="note">${esc(s.id)} · ${esc(s.section)}</small></div>
    <div class="seg">${STATUSES.map(x => `<button data-id="${esc(s.id)}" data-s="${x}" class="${draft[s.id] === x ? 'on' : ''}">${x}</button>`).join('')}</div></div>`).join('');
}

function renderHistory() {
  const sid = $('#histStudent').value, d = $('#histDate').value;
  const dates = Object.keys(state.records).sort().reverse().filter(x => !d || x === d);
  const html = dates.map(date => {
    const day = state.records[date];
    const entries = Object.entries(day).filter(([id]) => !sid || id === sid);
    if (!entries.length) return '';
    const count = k => entries.filter(e => e[1] === k).length;
    const rows = entries.map(([id, status]) => {
      const s = state.students.find(x => x.id === id);
      return `<tr><td>${esc(s ? s.name : id + ' (removed)')}</td><td>${esc(id)}</td><td>${status}</td></tr>`;
    }).join('');
    return `<div class="card hist-day"><h3><span>${new Date(date + 'T00:00').toDateString()}</span>
      <span class="chips">${STATUSES.map(k => `<span>${k}: ${count(k)}</span>`).join('')}
      <button class="danger" data-delday="${date}" title="Delete this day">🗑</button></span></h3>
      <div class="table-wrap"><table><thead><tr><th>Name</th><th>ID</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }).join('');
  $('#histList').innerHTML = html || '<div class="card"><p class="empty">No attendance history matches. Save attendance to build your history.</p></div>';
}

function fillHistorySelect() {
  const cur = $('#histStudent').value;
  $('#histStudent').innerHTML = '<option value="">All students</option>' + state.students.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
  $('#histStudent').value = state.students.some(s => s.id === cur) ? cur : '';
}

function renderAll() { renderStats(); renderAlerts(); renderStudents(); renderAttendance(); fillHistorySelect(); renderHistory(); }

// ---- Sign-in / account creation ----
$('#authToggle').onclick = () => setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
$('#authForm').onsubmit = async e => {
  e.preventDefault();
  const username = $('#authUsername').value.trim().toLowerCase();
  const password = $('#authPassword').value;
  const users = readUsers();
  $('#authError').textContent = '';
  if (!/^[a-z0-9_.-]{3,24}$/.test(username)) {
    $('#authError').textContent = 'Username must be 3–24 characters (letters, numbers, ., _ or -).'; return;
  }
  if (password.length < 6) { $('#authError').textContent = 'Password must be at least 6 characters.'; return; }
  if (!crypto?.subtle) { $('#authError').textContent = 'Secure password hashing is unavailable. Open this site using localhost or HTTPS.'; return; }
  if (authMode === 'signup') {
    if (users[username]) { $('#authError').textContent = 'That username is already taken.'; return; }
    const salt = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
    users[username] = { salt, hash: await passwordHash(password, salt) };
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
    startApp(username); toast('Account created successfully');
  } else {
    const account = users[username];
    if (!account || account.hash !== await passwordHash(password, account.salt)) {
      $('#authError').textContent = 'Incorrect username or password.'; return;
    }
    startApp(username); toast('Signed in successfully');
  }
};
$('#logoutBtn').onclick = logout;

// ---- Events ----
$$('.tab').forEach(t => t.onclick = () => {
  $$('.tab').forEach(x => x.classList.toggle('active', x === t));
  $$('.panel').forEach(p => p.classList.toggle('active', p.id === t.dataset.tab));
});

// Add student + duplicate prevention
$('#studentForm').onsubmit = e => {
  e.preventDefault();
  const id = $('#sid').value.trim().toUpperCase(), name = $('#sname').value.trim().replace(/\s+/g, ' '), section = $('#ssec').value.trim();
  const idDup = state.students.some(s => s.id.toUpperCase() === id);
  const nameDup = state.students.some(s => norm(s.name) === norm(name) && norm(s.section) === norm(section));
  if (idDup || nameDup) {
    const field = idDup ? $('#sid') : $('#sname');
    field.classList.add('bad'); setTimeout(() => field.classList.remove('bad'), 500);
    return toast(idDup ? `Student ID ${id} already exists.` : `${name} is already in ${section}.`, true);
  }
  state.students.push({ id, name, section });
  save(); e.target.reset(); renderAll(); toast('Student added');
};

document.addEventListener('click', e => {
  const del = e.target.closest('[data-del]');
  if (del && confirm('Remove this student and all of their attendance records?')) {
    const id = del.dataset.del;
    state.students = state.students.filter(s => s.id !== id);
    Object.keys(state.records).forEach(d => { delete state.records[d][id]; if (!Object.keys(state.records[d]).length) delete state.records[d]; });
    save(); renderAll(); toast('Student removed');
  }
  const day = e.target.closest('[data-delday]');
  if (day && confirm('Delete attendance for this day?')) { delete state.records[day.dataset.delday]; save(); renderAll(); toast('Day deleted'); }
  const mark = e.target.closest('.seg button');
  if (mark) { draft[mark.dataset.id] = mark.dataset.s; renderAttendance(); }
});

// Attendance
$('#attDate').value = today();
const loadDraft = () => { draft = { ...(state.records[$('#attDate').value] || {}) }; renderAttendance(); };
$('#attDate').onchange = loadDraft;
$('#allPresent').onclick = () => { state.students.forEach(s => draft[s.id] = 'Present'); renderAttendance(); };
$('#saveAtt').onclick = () => {
  const missing = state.students.filter(s => !draft[s.id]);
  if (!state.students.length) return toast('Add students first.', true);
  if (missing.length) return toast(`Mark ${missing.length} more student${missing.length > 1 ? 's' : ''} before saving.`, true);
  state.records[$('#attDate').value] = { ...draft };
  save(); renderAll(); toast('Attendance saved');
};

// History filters
$('#histStudent').onchange = $('#histDate').onchange = renderHistory;
$('#clearFilter').onclick = () => { $('#histStudent').value = ''; $('#histDate').value = ''; renderHistory(); };

// Settings
$('#maxAbs').value = state.settings.maxAbs; $('#minPct').value = state.settings.minPct;
$('#settingsForm').onsubmit = e => {
  e.preventDefault();
  state.settings = { maxAbs: +$('#maxAbs').value, minPct: +$('#minPct').value };
  save(); renderAll(); toast('Alert rules saved');
};

// Theme
function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  $('#themeBtn').textContent = state.theme === 'dark' ? '☀️ Light mode' : '🌙 Dark mode';
}
$('#themeBtn').onclick = () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; save(); applyTheme(); };

// Restore this tab's sign-in session, if one exists.
const rememberedUser = sessionStorage.getItem(SESSION_KEY);
if (rememberedUser && readUsers()[rememberedUser]) startApp(rememberedUser);
else { sessionStorage.removeItem(SESSION_KEY); setAuthMode('signin'); }
