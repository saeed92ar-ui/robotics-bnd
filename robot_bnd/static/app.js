const SESSION_KEY = 'aer_bnd_admin_session_neon';
const MAX_FILE_BYTES = 300 * 1024 * 1024;

let DB = { dbMode: '', competitions: [], winners: [], announcements: [], submissions: [], submissionsCount: 0 };
let activeParticipateCompId = null;
let selectedUploadFile = null;

function escapeHTML(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  const colors = type === 'error' ? 'bg-rose-950/95 border-rose-500 text-rose-100' : 'bg-slate-900/95 border-orange-500 text-white';
  el.className = `pointer-events-auto p-3.5 rounded-2xl border shadow-2xl text-xs font-bold ${colors}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function toggleMobileMenu() {
  document.getElementById('mobile-menu').classList.toggle('hidden');
}

async function syncPublicData() {
  const res = await fetch('/api/public-data');
  const data = await res.json();
  DB = { ...DB, ...data };
  renderPublicPortal();
}

async function syncAdminData() {
  const res = await fetch('/api/admin/all');
  const data = await res.json();
  DB = { ...DB, ...data };
}

function showPublicView() {
  if (window.location.hash === '#admin') {
    history.replaceState(null, '', window.location.pathname);
  }
  document.getElementById('public-view').classList.remove('hidden');
  document.getElementById('admin-view').classList.add('hidden');
  syncPublicData();
}

function getSession() {
  const raw = sessionStorage.getItem(SESSION_KEY);
  return raw ? JSON.parse(raw) : null;
}

function openAdminRoute() {
  document.getElementById('public-view').classList.add('hidden');
  document.getElementById('admin-view').classList.remove('hidden');
  const session = getSession();
  if (session) openAdminDashboard(session);
  else {
    document.getElementById('admin-login-screen').classList.remove('hidden');
    document.getElementById('admin-dashboard-screen').classList.add('hidden');
  }
}

function checkRouteHash() {
  if (window.location.hash === '#admin') {
    openAdminRoute();
  }
}

function renderPublicPortal() {
  document.getElementById('hero-active-count').textContent = DB.competitions.filter(c => c.status === 'active').length;
  document.getElementById('hero-submissions-count').textContent = DB.submissionsCount || 0;
  renderPublicCompetitions();
  populatePublicWinnerFilter();
  renderPublicWinners();
  renderPublicAnnouncements();
  lucide.createIcons();
}

function renderPublicCompetitions() {
  const q = (document.getElementById('comp-search').value || '').trim().toLowerCase();
  const visible = DB.competitions.filter(c => c.status !== 'inactive' && (c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)));
  const activeList = visible.filter(c => c.status === 'active');
  const pastList = visible.filter(c => c.status === 'ended');

  document.getElementById('active-competitions-grid').innerHTML = activeList.length
    ? activeList.map(c => buildCompetitionCard(c, true)).join('')
    : `<div class="col-span-full text-center py-8 text-slate-400 text-xs glass rounded-2xl border border-slate-800">مسابقه فعالی ثبت نشده است.</div>`;

  const pastWrap = document.getElementById('past-comps-wrapper');
  pastWrap.classList.toggle('hidden', pastList.length === 0);
  document.getElementById('past-competitions-grid').innerHTML = pastList.map(c => buildCompetitionCard(c, false)).join('');
}

function buildCompetitionCard(comp, isActive) {
  return `
    <article class="glass rounded-3xl border border-slate-800 p-5 sm:p-6 flex flex-col justify-between hover:border-orange-500/50 transition shadow-xl space-y-5">
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <span class="px-3 py-1 rounded-full text-xs font-bold ${isActive ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'}">
            ${isActive ? 'در حال برگزاری' : 'پایان‌یافته'}
          </span>
          <i data-lucide="cpu" class="w-5 h-5 text-orange-400"></i>
        </div>
        <h3 class="text-base sm:text-lg font-extrabold text-white leading-snug">${escapeHTML(comp.title)}</h3>
        <p class="text-xs text-slate-400 line-clamp-3 leading-relaxed">${escapeHTML(comp.description)}</p>
      </div>
      <div class="space-y-3.5 pt-2">
        <div class="flex justify-between text-xs text-slate-300 bg-slate-950/70 px-3.5 py-2.5 rounded-xl border border-slate-800">
          <span>شروع: <strong>${escapeHTML(comp.startDate)}</strong></span>
          <span class="text-orange-400">مهلت: <strong>${escapeHTML(comp.endDate)}</strong></span>
        </div>
        <button onclick="openParticipateModal('${comp.id}')" class="w-full py-3 rounded-xl font-bold text-xs transition ${isActive ? 'bg-orange-500 hover:bg-orange-600 text-white shadow-lg shadow-orange-500/20' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'}">
          ${isActive ? 'مشاهده جزئیات و شرکت در مسابقه' : 'مشاهده جزئیات'}
        </button>
      </div>
    </article>`;
}

function populatePublicWinnerFilter() {
  const sel = document.getElementById('public-winner-comp-filter');
  const cur = sel.value;
  sel.innerHTML = `<option value="all">همه مسابقات</option>` + DB.competitions.map(c => `<option value="${c.id}">${escapeHTML(c.title)}</option>`).join('');
  if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
}

function getRankBadgeInfo(rank) {
  const r = Number(rank);
  if (r === 1) return { medal: '🥇', label: 'رتبه اول', cardClass: 'border-amber-400/50 bg-amber-500/10', badgeClass: 'bg-amber-400 text-slate-950' };
  if (r === 2) return { medal: '🥈', label: 'رتبه دوم', cardClass: 'border-slate-300/40 bg-slate-400/10', badgeClass: 'bg-slate-300 text-slate-950' };
  if (r === 3) return { medal: '🥉', label: 'رتبه سوم', cardClass: 'border-orange-500/40 bg-orange-500/10', badgeClass: 'bg-orange-400 text-slate-950' };
  return { medal: '🏅', label: 'شایسته تقدیر', cardClass: 'border-blue-500/40 bg-slate-900/80', badgeClass: 'bg-blue-500/20 text-blue-300' };
}

function renderPublicWinners() {
  const container = document.getElementById('public-winners-container');
  const selId = document.getElementById('public-winner-comp-filter').value;
  const targetComps = selId === 'all' ? DB.competitions : DB.competitions.filter(c => c.id === selId);

  const blocks = targetComps.map(comp => {
    const list = DB.winners.filter(w => w.competitionId === comp.id).sort((a, b) => a.rank - b.rank);
    if (!list.length) return '';
    return `
      <div class="glass rounded-3xl p-5 sm:p-7 border border-slate-800 space-y-5">
        <h3 class="text-base sm:text-lg font-black text-white border-b border-slate-800 pb-3">🏆 ${escapeHTML(comp.title)}</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          ${list.map(w => {
            const info = getRankBadgeInfo(w.rank);
            return `
              <div class="rounded-2xl p-4 sm:p-5 border ${info.cardClass} space-y-2.5">
                <div class="flex justify-between items-center">
                  <span class="px-3 py-1 rounded-full text-xs font-black ${info.badgeClass}">${info.medal} ${info.label}</span>
                  ${w.score ? `<span class="text-xs text-amber-300 font-bold bg-slate-950/70 px-2.5 py-0.5 rounded-lg">${escapeHTML(w.score)}</span>` : ''}
                </div>
                <div class="text-base sm:text-lg font-black text-white">${escapeHTML(w.fullName)}</div>
                <div class="text-xs text-slate-300">${escapeHTML(w.grade)} • ${escapeHTML(w.school)}</div>
                ${w.projectTitle ? `<div class="text-xs text-orange-400 pt-2 border-t border-slate-800/70">${escapeHTML(w.projectTitle)}</div>` : ''}
              </div>`;
          }).join('')}
        </div>
      </div>`;
  }).filter(Boolean);

  container.innerHTML = blocks.length ? blocks.join('') : `<div class="glass rounded-2xl p-6 border border-slate-800 text-center text-xs text-slate-400">هنوز فرد برتری ثبت نشده است.</div>`;
}

function renderPublicAnnouncements() {
  document.getElementById('public-announcements-list').innerHTML = DB.announcements.length
    ? DB.announcements.map(a => `
        <div class="glass p-4 rounded-2xl border border-slate-800 space-y-1.5">
          <div class="flex justify-between gap-2"><h4 class="font-bold text-white text-sm">${escapeHTML(a.title)}</h4><span class="text-[11px] text-orange-400 shrink-0">${escapeHTML(a.date)}</span></div>
          <p class="text-xs text-slate-400 leading-relaxed">${escapeHTML(a.body)}</p>
        </div>`).join('')
    : `<div class="glass p-4 rounded-2xl border border-slate-800 text-xs text-slate-400">اطلاعیه‌ای ثبت نشده است.</div>`;
}

// Participation
function openParticipateModal(compId) {
  const comp = DB.competitions.find(c => c.id === compId);
  if (!comp) return;
  activeParticipateCompId = compId;
  document.getElementById('modal-comp-title').textContent = comp.title;
  document.getElementById('modal-comp-desc').textContent = comp.description;
  document.getElementById('modal-comp-dates').textContent = `شروع: ${comp.startDate} | مهلت: ${comp.endDate}`;
  const form = document.getElementById('participation-form');
  form.classList.toggle('hidden', comp.status !== 'active');
  form.reset();
  removeSelectedFile();
  document.getElementById('participation-success-box').classList.add('hidden');
  document.getElementById('participate-modal').classList.remove('hidden');
}
function closeParticipateModal() { document.getElementById('participate-modal').classList.add('hidden'); }

function handleFileSelection(input) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > MAX_FILE_BYTES) { showToast('حجم فایل بیش از ۳۰۰ مگابایت است', 'error'); input.value = ''; return; }
  selectedUploadFile = file;
  document.getElementById('selected-file-name').textContent = file.name;
  document.getElementById('selected-file-box').classList.remove('hidden');
}

function removeSelectedFile() {
  selectedUploadFile = null;
  document.getElementById('part-file').value = '';
  document.getElementById('selected-file-box').classList.add('hidden');
  document.getElementById('upload-progress-wrapper').classList.add('hidden');
}

function handleParticipationSubmit(e) {
  e.preventDefault();
  const fd = new FormData();
  fd.append('competitionId', activeParticipateCompId);
  fd.append('firstName', document.getElementById('part-first-name').value.trim());
  fd.append('lastName', document.getElementById('part-last-name').value.trim());
  fd.append('studentClass', document.getElementById('part-class').value.trim());
  fd.append('schoolName', document.getElementById('part-school').value.trim());
  fd.append('notes', document.getElementById('part-notes').value.trim());
  if (selectedUploadFile) fd.append('file', selectedUploadFile);

  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/api/submissions');

  if (selectedUploadFile) {
    document.getElementById('upload-progress-wrapper').classList.remove('hidden');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        const pct = Math.round((ev.loaded / ev.total) * 100);
        document.getElementById('upload-progress-bar').style.width = pct + '%';
        document.getElementById('upload-progress-percent').textContent = pct + '%';
      }
    };
  }

  xhr.onload = async () => {
    if (xhr.status === 200) {
      const resp = JSON.parse(xhr.responseText);
      document.getElementById('participation-form').classList.add('hidden');
      document.getElementById('generated-tracking-code').textContent = resp.trackingCode;
      document.getElementById('participation-success-box').classList.remove('hidden');
      await syncPublicData();
      showToast('پاسخ شما ذخیره شد!');
    } else {
      showToast('خطا در ارسال پاسخ', 'error');
    }
  };
  xhr.send(fd);
}

function copyTrackingCode() {
  navigator.clipboard.writeText(document.getElementById('generated-tracking-code').textContent);
  showToast('کد پیگیری کپی شد.');
}

// Tracking
function openTrackingModal() {
  document.getElementById('tracking-modal').classList.remove('hidden');
  document.getElementById('tracking-result-area').classList.add('hidden');
}
function closeTrackingModal() { document.getElementById('tracking-modal').classList.add('hidden'); }

async function lookupTrackingCode() {
  const code = document.getElementById('modal-track-input').value.trim();
  const area = document.getElementById('tracking-result-area');
  if (!code) return;
  const res = await fetch(`/api/track/${encodeURIComponent(code)}`);
  area.classList.remove('hidden');
  if (!res.ok) {
    area.innerHTML = `<div class="p-3 rounded-xl bg-rose-500/15 text-rose-300 text-xs text-center font-bold">کد پیگیری یافت نشد.</div>`;
    return;
  }
  const sub = await res.json();
  const repliesHtml = sub.replies.length
    ? sub.replies.map(r => `<div class="p-3 rounded-xl bg-slate-900 border border-orange-500/30"><div class="text-[11px] text-orange-400 font-bold">${escapeHTML(r.adminName)} • ${escapeHTML(r.timestamp)}</div><p class="text-xs text-slate-200 mt-1">${escapeHTML(r.text)}</p></div>`).join('')
    : `<div class="text-xs text-slate-400">هنوز پاسخی ثبت نشده است.</div>`;

  area.innerHTML = `
    <div class="bg-slate-950/80 p-4 rounded-2xl border border-slate-800 space-y-2.5 text-xs">
      <div class="flex justify-between"><strong>${escapeHTML(sub.competitionTitle)}</strong><span class="px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-400 font-bold">${escapeHTML(sub.status)}</span></div>
      <div>دانش‌آموز: <strong>${escapeHTML(sub.firstName)} ${escapeHTML(sub.lastName)}</strong> (${escapeHTML(sub.studentClass)})</div>
      <div class="space-y-2 pt-2 border-t border-slate-800">${repliesHtml}</div>
    </div>`;
}

// Admin
async function handleAdminLogin(e) {
  e.preventDefault();
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: document.getElementById('login-username').value.trim(),
      password: document.getElementById('login-password').value
    })
  });
  if (!res.ok) {
    const err = document.getElementById('login-error-box');
    err.textContent = 'نام کاربری یا رمز عبور اشتباه است.';
    err.classList.remove('hidden');
    return;
  }
  const session = await res.json();
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  openAdminDashboard(session);
}

function logoutAdmin() {
  sessionStorage.removeItem(SESSION_KEY);
  showPublicView();
}

async function openAdminDashboard(session) {
  document.getElementById('admin-login-screen').classList.add('hidden');
  document.getElementById('admin-dashboard-screen').classList.remove('hidden');
  document.getElementById('admin-display-name').textContent = session.name;
  await syncPublicData();
  await syncAdminData();
  document.getElementById('db-status-badge').textContent = DB.dbMode || 'متصل';
  switchAdminTab('submissions');
}

async function switchAdminTab(tab) {
  await syncPublicData();
  await syncAdminData();
  document.querySelectorAll('.admin-tab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById(`admin-tab-${tab}`).classList.remove('hidden');
  document.querySelectorAll('.admin-tab-btn').forEach(b => {
    const act = b.dataset.tab === tab;
    b.classList.toggle('bg-orange-500', act);
    b.classList.toggle('text-white', act);
  });

  if (tab === 'submissions') renderAdminSubmissions();
  if (tab === 'competitions') renderAdminCompetitions();
  if (tab === 'winners') renderAdminWinnersTab();
  if (tab === 'settings') renderAdminSettings();
}

function renderAdminSubmissions() {
  document.getElementById('admin-submissions-list').innerHTML = DB.submissions.length
    ? DB.submissions.map(s => `
        <div class="glass p-4 rounded-2xl border border-slate-800 flex flex-wrap justify-between items-center gap-3 text-xs">
          <div>
            <span class="font-mono text-orange-400 font-bold">${escapeHTML(s.trackingCode)}</span>
            <strong class="text-white mr-2">${escapeHTML(s.firstName)} ${escapeHTML(s.lastName)}</strong>
            <span class="text-slate-400">(${escapeHTML(s.studentClass)} - ${escapeHTML(s.schoolName)})</span>
            <div class="text-slate-400 mt-1">وضعیت: <strong class="text-orange-400">${escapeHTML(s.status)}</strong></div>
          </div>
          <div class="flex gap-2">
            ${s.savedFileName ? `<a href="/uploads/${escapeHTML(s.savedFileName)}" class="px-3 py-1.5 rounded-xl bg-slate-800 text-emerald-400 font-bold">دانلود فایل</a>` : ''}
            <button onclick="openReplyModal('${s.id}')" class="px-3.5 py-1.5 rounded-xl bg-orange-500 text-white font-bold">پاسخ داور</button>
          </div>
        </div>`).join('')
    : `<div class="text-xs text-slate-400">هنوز پاسخی ثبت نشده است.</div>`;
}

function renderAdminCompetitions() {
  document.getElementById('admin-competitions-list').innerHTML = DB.competitions.map(c => `
    <div class="glass p-4 rounded-2xl border border-slate-800 space-y-2 text-xs">
      <div class="flex justify-between"><strong class="text-white text-sm">${escapeHTML(c.title)}</strong><span class="text-orange-400">${escapeHTML(c.status)}</span></div>
      <div class="flex gap-2 pt-2">
        <button onclick="openCompEditorModal('${c.id}')" class="px-3 py-1 rounded-lg bg-slate-800 text-white">ویرایش</button>
        <button onclick="deleteCompetition('${c.id}')" class="px-3 py-1 rounded-lg bg-rose-500/20 text-rose-400">حذف</button>
      </div>
    </div>`).join('');
}

function openCompEditorModal(id = null) {
  document.getElementById('comp-editor-modal').classList.remove('hidden');
  const c = id ? DB.competitions.find(x => x.id === id) : {};
  document.getElementById('edit-comp-id').value = c.id || '';
  document.getElementById('edit-comp-title').value = c.title || '';
  document.getElementById('edit-comp-desc').value = c.description || '';
  document.getElementById('edit-comp-start').value = c.startDate || '';
  document.getElementById('edit-comp-end').value = c.endDate || '';
  document.getElementById('edit-comp-status').value = c.status || 'active';
}
function closeCompEditorModal() { document.getElementById('comp-editor-modal').classList.add('hidden'); }

async function handleSaveCompetition(e) {
  e.preventDefault();
  await fetch('/api/admin/competitions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: document.getElementById('edit-comp-id').value || null,
      title: document.getElementById('edit-comp-title').value,
      image: '',
      description: document.getElementById('edit-comp-desc').value,
      startDate: document.getElementById('edit-comp-start').value,
      endDate: document.getElementById('edit-comp-end').value,
      status: document.getElementById('edit-comp-status').value
    })
  });
  closeCompEditorModal();
  switchAdminTab('competitions');
  showToast('مسابقه در دیتابیس ذخیره شد.');
}

async function deleteCompetition(id) {
  if (!confirm('حذف شود؟')) return;
  await fetch(`/api/admin/competitions/${id}`, { method: 'DELETE' });
  switchAdminTab('competitions');
}

function renderAdminWinnersTab() {
  document.getElementById('winner-comp-id').innerHTML = DB.competitions.map(c => `<option value="${c.id}">${escapeHTML(c.title)}</option>`).join('');
  document.getElementById('admin-winners-list').innerHTML = DB.winners.map(w => `
    <div class="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex justify-between items-center text-xs">
      <div><strong>${escapeHTML(w.fullName)}</strong> (رتبه ${w.rank}) - ${escapeHTML(w.grade)}</div>
      <button onclick="deleteWinner('${w.id}')" class="text-rose-400 font-bold">حذف</button>
    </div>`).join('');
}

async function handleAddWinner(e) {
  e.preventDefault();
  await fetch('/api/admin/winners', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      competitionId: document.getElementById('winner-comp-id').value,
      rank: document.getElementById('winner-rank').value,
      fullName: document.getElementById('winner-fullname').value,
      grade: document.getElementById('winner-grade').value,
      school: document.getElementById('winner-school').value,
      score: document.getElementById('winner-score').value,
      projectTitle: document.getElementById('winner-project').value
    })
  });
  e.target.reset();
  switchAdminTab('winners');
  showToast('فرد برتر ثبت شد.');
}

async function deleteWinner(id) {
  await fetch(`/api/admin/winners/${id}`, { method: 'DELETE' });
  switchAdminTab('winners');
}

function openReplyModal(subId) {
  const sub = DB.submissions.find(s => s.id === subId);
  document.getElementById('reply-sub-id').value = sub.id;
  document.getElementById('reply-status-select').value = sub.status;
  document.getElementById('reply-student-summary').innerHTML = `<strong>${escapeHTML(sub.firstName)} ${escapeHTML(sub.lastName)}</strong><p class="mt-1 text-slate-300">${escapeHTML(sub.notes || '')}</p>`;
  document.getElementById('reply-history-list').innerHTML = sub.replies.map(r => `<div class="p-2 bg-slate-900 rounded-lg">${escapeHTML(r.adminName)}: ${escapeHTML(r.text)}</div>`).join('');
  document.getElementById('reply-modal').classList.remove('hidden');
}
function closeReplyModal() { document.getElementById('reply-modal').classList.add('hidden'); }

async function submitAdminReply() {
  const subId = document.getElementById('reply-sub-id').value;
  const session = getSession();
  await fetch(`/api/admin/submissions/${subId}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: document.getElementById('reply-status-select').value,
      replyText: document.getElementById('reply-message-text').value.trim(),
      adminName: session.name
    })
  });
  closeReplyModal();
  switchAdminTab('submissions');
  showToast('پاسخ ثبت شد.');
}

function renderAdminSettings() {
  document.getElementById('admin-announcements-list').innerHTML = DB.announcements.map(a => `<div class="p-2 bg-slate-900 rounded-lg flex justify-between"><span>${escapeHTML(a.title)}</span><button onclick="deleteAnnouncement('${a.id}')" class="text-rose-400">حذف</button></div>`).join('');
}

async function handleAddAnnouncement(e) {
  e.preventDefault();
  await fetch('/api/admin/announcements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: document.getElementById('ann-title').value, body: document.getElementById('ann-body').value }) });
  e.target.reset();
  switchAdminTab('settings');
}
async function deleteAnnouncement(id) { await fetch(`/api/admin/announcements/${id}`, { method: 'DELETE' }); switchAdminTab('settings'); }

async function handleChangePassword(e) {
  e.preventDefault();
  const session = getSession();
  const res = await fetch('/api/admin/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ adminId: session.id, oldPass: document.getElementById('old-pass').value, newPass: document.getElementById('new-pass').value })
  });
  if (res.ok) { e.target.reset(); showToast('رمز عبور تغییر کرد.'); }
  else showToast('رمز فعلی اشتباه است.', 'error');
}

window.addEventListener('hashchange', checkRouteHash);
window.addEventListener('DOMContentLoaded', () => {
  syncPublicData();
  checkRouteHash();
});