// ============================================================================
// DATABASE & STATE LAYER (Persistent LocalStorage + IndexedDB for Large Files)
// ============================================================================
const DB_KEY = 'aer_bnd_robotics_db_v2';
const SESSION_KEY = 'aer_bnd_admin_session_v2';
const MAX_FILE_BYTES = 300 * 1024 * 1024; // 300 MB

async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function escapeHTML(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

function nowPersian() {
  return new Date().toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
}

function generateTrackingCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randPart = (len) => Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `AER-${randPart(4)}-${randPart(3)}`;
}

// IndexedDB for storing uploaded files up to 300MB locally
const FileVault = {
  db: null,
  async init() {
    return new Promise((resolve) => {
      const req = indexedDB.open('AER_FileVault', 1);
      req.onupgradeneeded = (e) => {
        e.target.result.createObjectStore('files', { keyPath: 'id' });
      };
      req.onsuccess = (e) => { this.db = e.target.result; resolve(); };
      req.onerror = () => resolve();
    });
  },
  async saveFile(id, file) {
    if (!this.db) return null;
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('files', 'readwrite');
      tx.objectStore('files').put({ id, name: file.name, size: file.size, type: file.type, blob: file });
      tx.oncomplete = () => resolve(id);
      tx.onerror = () => reject(new Error('خطا در ذخیره فایل'));
    });
  },
  async getFile(id) {
    if (!this.db) return null;
    return new Promise((resolve) => {
      const tx = this.db.transaction('files', 'readonly');
      const req = tx.objectStore('files').get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }
};

// Default Seed Data (Password for admin is 139224)
async function getInitialDatabase() {
  const defaultPassHash = await sha256('139224');
  return {
    admins: [
      { id: 'adm-1', name: 'مدیر ارشد انجمن', username: 'admin', passwordHash: defaultPassHash, role: 'super_admin' }
    ],
    competitions: [
      {
        id: 'comp-101',
        title: 'لیگ طراحی ربات مسیریاب هوشمند (Line Follower)',
        image: 'https://images.unsplash.com/photo-1561557944-6e7860d1a7eb?auto=format&fit=crop&w=900&q=80',
        description: 'در این چالش دانش‌آموزان باید الگوریتم کنترل PID و نقشه شماتیک ربات مسیریاب خود را برای عبور از مسیرهای پیچیده طراحی و ارسال کنند.\n\nمعیارهای داوری:\n۱. دقت الگوریتم در پیچ‌های تند\n۲. خلاقیت در انتخاب سنسورها و بهینه‌سازی مصرف انرژی',
        startDate: '۱۴۰۵/۰۹/۰۵',
        endDate: '۱۴۰۵/۱۰/۱۵',
        attachmentUrl: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
        status: 'active'
      },
      {
        id: 'comp-102',
        title: 'مسابقه ایده‌پردازی هوش مصنوعی در صنایع دریایی بندرعباس',
        image: 'https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=900&q=80',
        description: 'ارائه پروپوزال یا نمونه اولیه نرم‌افزاری برای پایش هوشمند محیط زیست خلیج فارس و بهینه‌سازی ترافیک بندری با کمک یادگیری ماشین.',
        startDate: '۱۴۰۵/۰۹/۱۲',
        endDate: '۱۴۰۵/۱۰/۲۰',
        attachmentUrl: '',
        status: 'active'
      },
      {
        id: 'comp-100',
        title: 'اولین دوره مسابقات کدنویسی پایتون و الگوریتم (پاییز)',
        image: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80',
        description: 'چالش حل ۱۰ مسئله الگوریتمی ویژه دانش‌آموزان متوسطه اول و دوم مجتمع آموزشی انرژی اتمی بندرعباس.',
        startDate: '۱۴۰۵/۰۷/۱۰',
        endDate: '۱۴۰۵/۰۸/۰۵',
        attachmentUrl: '',
        status: 'ended'
      }
    ],
    winners: [
      {
        id: 'win-1',
        competitionId: 'comp-100',
        rank: 1,
        fullName: 'امیرحسین دریایی',
        grade: 'نهم - ۹۰۱',
        school: 'انرژی اتمی بندرعباس',
        score: '۹۸ از ۱۰۰',
        projectTitle: 'بهینه‌سازی مسیر حرکت بازوی رباتیک با پایتون'
      },
      {
        id: 'win-2',
        competitionId: 'comp-100',
        rank: 2,
        fullName: 'سارا هرمزگانی',
        grade: 'هشتم - ۸۰۲',
        school: 'انرژی اتمی بندرعباس',
        score: '۹۴ از ۱۰۰',
        projectTitle: 'الگوریتم تشخیص موانع اولتراسونیک'
      },
      {
        id: 'win-3',
        competitionId: 'comp-100',
        rank: 3,
        fullName: 'محمدطاها سالاری',
        grade: 'هفتم - ۷۰۱',
        school: 'انرژی اتمی بندرعباس',
        score: '۸۹ از ۱۰۰',
        projectTitle: 'شبیه‌ساز کنترل دمای راکتور آموزشی'
      }
    ],
    submissions: [
      {
        id: 'sub-demo-1',
        trackingCode: 'AER-2026-BND',
        competitionId: 'comp-101',
        firstName: 'آریا',
        lastName: 'رستمی',
        studentClass: 'هشتم - ۸۰۱',
        schoolName: 'دبیرستان انرژی اتمی بندرعباس',
        notes: 'کد کنترل PID با آردوینو نانو و ۵ سنسور مادون قرمز به همراه مستندات کامل طراحی مدار.',
        fileId: null,
        fileName: 'PID_Robot_Arya.zip',
        fileSize: 4520000,
        status: 'تأیید شده',
        createdAt: '۱۴۰۵/۰۹/۰۸ - ۱۰:۳۰',
        updatedAt: '۱۴۰۵/۰۹/۰۹ - ۱۴:۱۵',
        replies: [
          {
            adminName: 'مدیر ارشد انجمن',
            text: 'پروژه شما بسیار دقیق و استاندارد طراحی شده است. کد پیگیری را برای مرحله حضوری نگه دارید.',
            timestamp: '۱۴۰۵/۰۹/۰۹ - ۱۴:۱۵'
          }
        ]
      }
    ],
    announcements: [
      {
        id: 'ann-1',
        title: 'آغاز ثبت‌نام و ارسال آثار لیگ رباتیک پاییز و زمستان ۱۴۰۵',
        body: 'دانش‌آموزان تمامی مقاطع می‌توانند طرح‌ها و کدهای خود را تا سقف ۳۰۰ مگابایت در بخش مسابقات بارگذاری نمایند.',
        date: '۱۴۰۵/۰۹/۰۵'
      },
      {
        id: 'ann-2',
        title: 'انتشار اسامی برگزیدگان مسابقه پایتون و الگوریتم',
        body: 'نفرات برتر اول تا سوم مسابقه پایتون در بخش تالار افتخارات سایت منتشر شدند. اهدای جوایز روز چهارشنبه برگزار می‌شود.',
        date: '۱۴۰۵/۰۸/۱۰'
      }
    ],
    gallery: [
      {
        id: 'gal-1',
        title: 'کارگاه عملی ساخت ربات‌های مسیریاب - بندرعباس',
        url: 'https://images.unsplash.com/photo-1581092160562-40aa08e78837?auto=format&fit=crop&w=800&q=80'
      },
      {
        id: 'gal-2',
        title: 'تیم برنامه‌نویسی و هوش مصنوعی انجمن انرژی اتمی',
        url: 'https://images.unsplash.com/photo-1531746790731-6c087fecd65a?auto=format&fit=crop&w=800&q=80'
      },
      {
        id: 'gal-3',
        title: 'آزمایشگاه الکترونیک و میکروکنترلرها',
        url: 'https://images.unsplash.com/photo-1517077304055-6e89abbf09b0?auto=format&fit=crop&w=800&q=80'
      }
    ],
    auditLogs: [
      { action: 'راه‌اندازی اولیه سامانه و پایگاه داده انجمن', user: 'System', time: nowPersian() }
    ]
  };
}

let DB = null;
let currentCompFilter = 'all';
let activeParticipateCompId = null;
let selectedUploadFile = null;
let loginAttempts = { count: 0, lockUntil: 0 };

async function loadDB() {
  await FileVault.init();
  const raw = localStorage.getItem(DB_KEY);
  if (raw) {
    DB = JSON.parse(raw);
    if (!DB.winners) DB.winners = [];
  } else {
    DB = await getInitialDatabase();
    saveDB();
  }
}

function saveDB() {
  localStorage.setItem(DB_KEY, JSON.stringify(DB));
}

function logAudit(action) {
  const session = getSession();
  DB.auditLogs.unshift({
    action,
    user: session ? `${session.name} (${session.username})` : 'بازدیدکننده',
    time: nowPersian()
  });
  if (DB.auditLogs.length > 60) DB.auditLogs.pop();
  saveDB();
}

// ============================================================================
// UI NOTIFICATIONS & NAVIGATION
// ============================================================================
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  const colors = type === 'error'
    ? 'bg-rose-950/95 border-rose-500 text-rose-100'
    : 'bg-slate-900/95 border-orange-500 text-white';
  el.className = `pointer-events-auto p-4 rounded-2xl border shadow-2xl text-xs font-bold flex items-center gap-2.5 transition-all ${colors}`;
  el.innerHTML = `<span class="w-2.5 h-2.5 rounded-full ${type === 'error' ? 'bg-rose-500' : 'bg-orange-500'} shrink-0"></span><span>${escapeHTML(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 4000);
}

function toggleMobileMenu() {
  document.getElementById('mobile-menu').classList.toggle('hidden');
}

function showPublicView() {
  document.getElementById('public-view').classList.remove('hidden');
  document.getElementById('admin-view').classList.add('hidden');
  renderPublicPortal();
}

function handleAdminNavClick() {
  document.getElementById('public-view').classList.add('hidden');
  document.getElementById('admin-view').classList.remove('hidden');
  const session = getSession();
  if (session) {
    openAdminDashboard(session);
  } else {
    document.getElementById('admin-login-screen').classList.remove('hidden');
    document.getElementById('admin-dashboard-screen').classList.add('hidden');
  }
}

// ============================================================================
// PUBLIC PORTAL RENDERING
// ============================================================================
function renderPublicPortal() {
  const activeComps = DB.competitions.filter(c => c.status === 'active');
  document.getElementById('hero-active-count').textContent = activeComps.length;
  document.getElementById('hero-submissions-count').textContent = DB.submissions.length;

  renderPublicCompetitions();
  populatePublicWinnerFilter();
  renderPublicWinners();
  renderPublicAnnouncements();
  renderPublicGallery();
  lucide.createIcons();
}

function setCompFilter(filter) {
  currentCompFilter = filter;
  document.querySelectorAll('.comp-filter-btn').forEach(btn => {
    btn.classList.remove('bg-orange-500', 'text-white');
    btn.classList.add('text-slate-400');
  });
  const activeBtn = document.getElementById(`filter-${filter}`);
  activeBtn.classList.add('bg-orange-500', 'text-white');
  activeBtn.classList.remove('text-slate-400');
  renderPublicCompetitions();
}

function renderPublicCompetitions() {
  const query = (document.getElementById('comp-search').value || '').trim().toLowerCase();
  const visibleComps = DB.competitions.filter(c =>
    c.status !== 'inactive' &&
    (c.title.toLowerCase().includes(query) || c.description.toLowerCase().includes(query))
  );

  const activeList = visibleComps.filter(c => c.status === 'active');
  const pastList = visibleComps.filter(c => c.status === 'ended');

  const activeWrapper = document.getElementById('active-comps-wrapper');
  const pastWrapper = document.getElementById('past-comps-wrapper');

  activeWrapper.classList.toggle('hidden', currentCompFilter === 'ended');
  pastWrapper.classList.toggle('hidden', currentCompFilter === 'active');

  document.getElementById('active-competitions-grid').innerHTML = activeList.length
    ? activeList.map(c => buildCompetitionCard(c, true)).join('')
    : `<div class="col-span-full text-center py-8 text-slate-400 text-sm glass rounded-2xl border border-slate-800">در حال حاضر مسابقه فعالی با این مشخصات یافت نشد.</div>`;

  document.getElementById('past-competitions-grid').innerHTML = pastList.length
    ? pastList.map(c => buildCompetitionCard(c, false)).join('')
    : `<div class="col-span-full text-center py-8 text-slate-400 text-sm glass rounded-2xl border border-slate-800">مسابقه پایان‌یافته‌ای ثبت نشده است.</div>`;

  lucide.createIcons();
}

function buildCompetitionCard(comp, isActive) {
  const imgUrl = comp.image || 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80';
  const compWinnersCount = DB.winners.filter(w => w.competitionId === comp.id).length;

  return `
    <article class="glass rounded-3xl border border-slate-800 overflow-hidden flex flex-col justify-between hover:border-orange-500/50 transition group shadow-xl">
      <div>
        <div class="relative h-48 overflow-hidden bg-slate-900">
          <img src="${escapeHTML(imgUrl)}" alt="${escapeHTML(comp.title)}" class="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
          <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent"></div>
          <span class="absolute top-3 right-3 px-3 py-1 rounded-full text-xs font-bold ${isActive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'}">
            ${isActive ? 'در حال برگزاری' : 'پایان‌یافته'}
          </span>
          ${compWinnersCount > 0 ? `
            <a href="#winners" onclick="filterWinnersByComp('${comp.id}')" class="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500 text-slate-950 flex items-center gap-1 shadow">
              🏆 ${compWinnersCount} نفر برتر
            </a>
          ` : ''}
        </div>
        <div class="p-6 space-y-3">
          <h4 class="text-lg font-extrabold text-white leading-snug">${escapeHTML(comp.title)}</h4>
          <p class="text-xs text-slate-400 line-clamp-3 leading-relaxed">${escapeHTML(comp.description)}</p>
        </div>
      </div>
      <div class="px-6 pb-6 pt-2 space-y-4">
        <div class="flex items-center justify-between text-xs text-slate-300 bg-slate-950/70 px-3.5 py-2.5 rounded-xl border border-slate-800">
          <span>شروع: <strong>${escapeHTML(comp.startDate)}</strong></span>
          <span class="text-orange-400">مهلت: <strong>${escapeHTML(comp.endDate)}</strong></span>
        </div>
        <button onclick="openParticipateModal('${comp.id}')" class="w-full py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition ${isActive ? 'bg-orange-500 hover:bg-orange-600 text-white shadow-lg shadow-orange-500/20' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'}">
          <i data-lucide="${isActive ? 'send' : 'eye'}" class="w-4 h-4"></i>
          ${isActive ? 'مشاهده جزئیات و شرکت در مسابقه' : 'مشاهده جزئیات مسابقه'}
        </button>
      </div>
    </article>
  `;
}

// ============================================================================
// PUBLIC TOP WINNERS / HALL OF FAME
// ============================================================================
function populatePublicWinnerFilter() {
  const select = document.getElementById('public-winner-comp-filter');
  const currentVal = select.value;
  select.innerHTML = `<option value="all">نمایش برگزیدگان همه مسابقات</option>` +
    DB.competitions.map(c => `<option value="${c.id}">${escapeHTML(c.title)}</option>`).join('');
  if ([...select.options].some(o => o.value === currentVal)) {
    select.value = currentVal;
  }
}

function filterWinnersByComp(compId) {
  const select = document.getElementById('public-winner-comp-filter');
  select.value = compId;
  renderPublicWinners();
}

function getRankBadgeInfo(rank) {
  const r = Number(rank);
  if (r === 1) return { medal: '🥇', label: 'رتبه اول', cardClass: 'border-amber-400/60 bg-gradient-to-b from-amber-500/15 to-slate-900/90', badgeClass: 'bg-amber-400 text-slate-950' };
  if (r === 2) return { medal: '🥈', label: 'رتبه دوم', cardClass: 'border-slate-300/50 bg-gradient-to-b from-slate-400/15 to-slate-900/90', badgeClass: 'bg-slate-300 text-slate-950' };
  if (r === 3) return { medal: '🥉', label: 'رتبه سوم', cardClass: 'border-orange-500/50 bg-gradient-to-b from-orange-600/15 to-slate-900/90', badgeClass: 'bg-orange-400 text-slate-950' };
  return { medal: '🏅', label: 'شایسته تقدیر', cardClass: 'border-blue-500/40 bg-slate-900/80', badgeClass: 'bg-blue-500/20 text-blue-300' };
}

function renderPublicWinners() {
  const container = document.getElementById('public-winners-container');
  const selectedCompId = document.getElementById('public-winner-comp-filter').value;

  const targetComps = selectedCompId === 'all'
    ? DB.competitions
    : DB.competitions.filter(c => c.id === selectedCompId);

  const blocks = targetComps.map(comp => {
    const compWinners = DB.winners
      .filter(w => w.competitionId === comp.id)
      .sort((a, b) => Number(a.rank) - Number(b.rank));

    if (!compWinners.length) return '';

    return `
      <div class="glass rounded-3xl p-6 sm:p-8 border border-slate-800 space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <i data-lucide="trophy" class="w-5 h-5"></i>
            </div>
            <div>
              <h3 class="text-lg font-black text-white">${escapeHTML(comp.title)}</h3>
              <span class="text-xs text-slate-400">تعداد برگزیدگان: ${compWinners.length} نفر</span>
            </div>
          </div>
        </div>

        <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          ${compWinners.map(w => {
            const info = getRankBadgeInfo(w.rank);
            return `
              <div class="rounded-2xl p-5 border ${info.cardClass} shadow-lg flex flex-col justify-between space-y-4">
                <div class="space-y-3">
                  <div class="flex items-center justify-between">
                    <span class="px-3 py-1 rounded-full text-xs font-black ${info.badgeClass}">
                      ${info.medal} ${info.label}
                    </span>
                    ${w.score ? `<span class="text-xs font-bold text-amber-300 bg-slate-950/80 px-2.5 py-1 rounded-lg border border-slate-800">${escapeHTML(w.score)}</span>` : ''}
                  </div>
                  <div>
                    <h4 class="text-lg font-black text-white">${escapeHTML(w.fullName)}</h4>
                    <p class="text-xs text-slate-300 mt-1">${escapeHTML(w.grade)} • ${escapeHTML(w.school)}</p>
                  </div>
                </div>
                ${w.projectTitle ? `
                  <div class="pt-3 border-t border-slate-800/80 text-xs text-slate-400">
                    <span class="text-orange-400 font-bold">دستاورد / طرح:</span> ${escapeHTML(w.projectTitle)}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).filter(Boolean);

  container.innerHTML = blocks.length
    ? blocks.join('')
    : `<div class="glass rounded-2xl p-8 border border-slate-800 text-center text-sm text-slate-400">هنوز فرد برتری برای این مسابقه ثبت نشده است.</div>`;

  lucide.createIcons();
}

function renderPublicAnnouncements() {
  const list = document.getElementById('public-announcements-list');
  list.innerHTML = DB.announcements.map(a => `
    <div class="glass p-5 rounded-2xl border border-slate-800 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <h4 class="font-bold text-white text-sm">${escapeHTML(a.title)}</h4>
        <span class="text-[11px] text-orange-400 bg-orange-500/10 px-2.5 py-0.5 rounded-full shrink-0">${escapeHTML(a.date)}</span>
      </div>
      <p class="text-xs text-slate-400 leading-relaxed">${escapeHTML(a.body)}</p>
    </div>
  `).join('');
}

function renderPublicGallery() {
  const grid = document.getElementById('public-gallery-grid');
  grid.innerHTML = DB.gallery.map(g => `
    <div class="glass rounded-2xl overflow-hidden border border-slate-800 group">
      <div class="h-52 overflow-hidden bg-slate-900">
        <img src="${escapeHTML(g.url)}" alt="${escapeHTML(g.title)}" class="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
      </div>
      <div class="p-4 text-xs font-bold text-slate-200">${escapeHTML(g.title)}</div>
    </div>
  `).join('');
}

// ============================================================================
// PARTICIPATION & FILE UPLOAD (UP TO 300MB)
// ============================================================================
function openParticipateModal(compId) {
  const comp = DB.competitions.find(c => c.id === compId);
  if (!comp) return;
  activeParticipateCompId = compId;

  document.getElementById('modal-comp-title').textContent = comp.title;
  document.getElementById('modal-comp-desc').textContent = comp.description;
  document.getElementById('modal-comp-dates').textContent = `شروع: ${comp.startDate} | مهلت ارسال: ${comp.endDate}`;

  const statusBadge = document.getElementById('modal-comp-status');
  const form = document.getElementById('participation-form');
  if (comp.status === 'active') {
    statusBadge.textContent = 'فعال - پذیرش پاسخ';
    statusBadge.className = 'text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold';
    form.classList.remove('hidden');
  } else {
    statusBadge.textContent = 'پایان‌یافته';
    statusBadge.className = 'text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400 font-bold';
    form.classList.add('hidden');
  }

  const attLink = document.getElementById('modal-comp-attachment');
  if (comp.attachmentUrl) {
    attLink.href = comp.attachmentUrl;
    attLink.classList.remove('hidden');
  } else {
    attLink.classList.add('hidden');
  }

  form.reset();
  removeSelectedFile();
  document.getElementById('participation-success-box').classList.add('hidden');
  document.getElementById('participate-modal').classList.remove('hidden');
  lucide.createIcons();
}

function closeParticipateModal() {
  document.getElementById('participate-modal').classList.add('hidden');
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function handleFileSelection(input) {
  const file = input.files[0];
  if (!file) return;

  if (file.size > MAX_FILE_BYTES) {
    showToast('حجم فایل انتخاب‌شده بیشتر از ۳۰۰ مگابایت است!', 'error');
    input.value = '';
    return;
  }

  const forbiddenExt = /\.(exe|bat|cmd|sh|msi|vbs)$/i;
  if (forbiddenExt.test(file.name)) {
    showToast('ارسال فایل‌های اجرایی به دلایل امنیتی مجاز نیست.', 'error');
    input.value = '';
    return;
  }

  selectedUploadFile = file;
  document.getElementById('selected-file-name').textContent = file.name;
  document.getElementById('selected-file-size').textContent = `(${formatBytes(file.size)})`;
  document.getElementById('selected-file-box').classList.remove('hidden');
}

function removeSelectedFile() {
  selectedUploadFile = null;
  document.getElementById('part-file').value = '';
  document.getElementById('selected-file-box').classList.add('hidden');
  document.getElementById('upload-progress-wrapper').classList.add('hidden');
}

async function handleParticipationSubmit(e) {
  e.preventDefault();
  const firstName = document.getElementById('part-first-name').value.trim();
  const lastName = document.getElementById('part-last-name').value.trim();
  const studentClass = document.getElementById('part-class').value.trim();
  const schoolName = document.getElementById('part-school').value.trim();
  const notes = document.getElementById('part-notes').value.trim();

  if (!firstName || !lastName || !studentClass || !schoolName) {
    showToast('لطفاً تمامی فیلدهای ستاره‌دار را تکمیل کنید.', 'error');
    return;
  }

  const submitBtn = document.getElementById('part-submit-btn');
  submitBtn.disabled = true;
  submitBtn.textContent = 'در حال ثبت اطلاعات...';

  let savedFileId = null;
  if (selectedUploadFile) {
    const progressWrap = document.getElementById('upload-progress-wrapper');
    const progressBar = document.getElementById('upload-progress-bar');
    const progressText = document.getElementById('upload-progress-percent');
    progressWrap.classList.remove('hidden');

    for (let p = 15; p <= 90; p += 25) {
      progressBar.style.width = `${p}%`;
      progressText.textContent = `${p}%`;
      await new Promise(r => setTimeout(r, 120));
    }

    savedFileId = 'file-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    await FileVault.saveFile(savedFileId, selectedUploadFile);
    progressBar.style.width = '100%';
    progressText.textContent = '100%';
  }

  const trackingCode = generateTrackingCode();
  const newSubmission = {
    id: 'sub-' + Date.now(),
    trackingCode,
    competitionId: activeParticipateCompId,
    firstName,
    lastName,
    studentClass,
    schoolName,
    notes,
    fileId: savedFileId,
    fileName: selectedUploadFile ? selectedUploadFile.name : null,
    fileSize: selectedUploadFile ? selectedUploadFile.size : 0,
    status: 'جدید',
    createdAt: nowPersian(),
    updatedAt: nowPersian(),
    replies: []
  };

  DB.submissions.unshift(newSubmission);
  logAudit(`ثبت پاسخ جدید توسط ${firstName} ${lastName} (کد: ${trackingCode})`);
  saveDB();

  submitBtn.disabled = false;
  submitBtn.textContent = 'ثبت نهایی پاسخ و دریافت کد پیگیری';

  document.getElementById('participation-form').classList.add('hidden');
  document.getElementById('generated-tracking-code').textContent = trackingCode;
  document.getElementById('participation-success-box').classList.remove('hidden');
  renderPublicPortal();
  showToast('پاسخ شما ثبت شد. کد پیگیری را ذخیره کنید!');
}

function copyTrackingCode() {
  const code = document.getElementById('generated-tracking-code').textContent;
  navigator.clipboard.writeText(code);
  showToast('کد پیگیری در حافظه کپی شد.');
}

// ============================================================================
// TRACKING SYSTEM
// ============================================================================
function openTrackingModal(prefill = '') {
  document.getElementById('tracking-modal').classList.remove('hidden');
  const input = document.getElementById('modal-track-input');
  if (prefill) {
    input.value = prefill;
    lookupTrackingCode();
  } else {
    document.getElementById('tracking-result-area').classList.add('hidden');
  }
}

function closeTrackingModal() {
  document.getElementById('tracking-modal').classList.add('hidden');
}

function quickTrackSubmit() {
  const val = document.getElementById('quick-track-input').value.trim();
  if (!val) {
    showToast('لطفاً کد پیگیری را وارد کنید.', 'error');
    return;
  }
  openTrackingModal(val);
}

function lookupTrackingCode() {
  const code = document.getElementById('modal-track-input').value.trim().toUpperCase();
  const resultArea = document.getElementById('tracking-result-area');
  if (!code) return;

  const sub = DB.submissions.find(s => s.trackingCode.toUpperCase() === code);
  resultArea.classList.remove('hidden');

  if (!sub) {
    resultArea.innerHTML = `
      <div class="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs text-center font-bold">
        پاسخی با کد پیگیری «${escapeHTML(code)}» یافت نشد. لطفاً حروف و اعداد را دقیق بررسی کنید.
      </div>`;
    return;
  }

  const comp = DB.competitions.find(c => c.id === sub.competitionId);
  const statusColors = {
    'جدید': 'bg-blue-500/20 text-blue-300',
    'در حال بررسی': 'bg-amber-500/20 text-amber-300',
    'تأیید شده': 'bg-emerald-500/20 text-emerald-300',
    'رد شده': 'bg-rose-500/20 text-rose-300'
  };

  const repliesHtml = sub.replies && sub.replies.length
    ? sub.replies.map(r => `
        <div class="p-3.5 rounded-xl bg-slate-900 border border-orange-500/30 space-y-1">
          <div class="flex justify-between text-[11px] text-orange-400 font-bold">
            <span>پاسخ ${escapeHTML(r.adminName)}</span>
            <span>${escapeHTML(r.timestamp)}</span>
          </div>
          <p class="text-xs text-slate-200 leading-relaxed">${escapeHTML(r.text)}</p>
        </div>
      `).join('')
    : `<div class="text-xs text-slate-400 italic">هنوز پاسخی از سوی داوران یا مدیر ثبت نشده است.</div>`;

  resultArea.innerHTML = `
    <div class="bg-slate-950/80 p-5 rounded-2xl border border-slate-800 space-y-4 text-xs">
      <div class="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <div class="text-slate-400">مسابقه:</div>
          <div class="font-bold text-white text-sm mt-0.5">${escapeHTML(comp ? comp.title : 'نامشخص')}</div>
        </div>
        <span class="px-3 py-1 rounded-full font-bold ${statusColors[sub.status] || 'bg-slate-800 text-white'}">${escapeHTML(sub.status)}</span>
      </div>
      <div class="grid grid-cols-2 gap-2 text-slate-300">
        <div>شرکت‌کننده: <strong>${escapeHTML(sub.firstName)} ${escapeHTML(sub.lastName)}</strong></div>
        <div>کلاس: <strong>${escapeHTML(sub.studentClass)}</strong></div>
        <div class="col-span-2">آخرین به‌روزرسانی: <strong class="text-orange-400">${escapeHTML(sub.updatedAt)}</strong></div>
      </div>
      <div class="space-y-2 pt-2 border-t border-slate-800">
        <div class="font-bold text-white">پیام و نتیجه داوری مدیر:</div>
        ${repliesHtml}
      </div>
    </div>
  `;
}

// ============================================================================
// ADMIN AUTHENTICATION & SECURITY
// ============================================================================
function getSession() {
  const raw = sessionStorage.getItem(SESSION_KEY);
  return raw ? JSON.parse(raw) : null;
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const errBox = document.getElementById('login-error-box');
  errBox.classList.add('hidden');

  if (Date.now() < loginAttempts.lockUntil) {
    const sec = Math.ceil((loginAttempts.lockUntil - Date.now()) / 1000);
    errBox.textContent = `به دلیل تلاش‌های ناموفق متعدد، ورود به مدت ${sec} ثانیه مسدود است.`;
    errBox.classList.remove('hidden');
    return;
  }

  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const passHash = await sha256(password);

  const admin = DB.admins.find(a => a.username === username && a.passwordHash === passHash);
  if (!admin) {
    loginAttempts.count += 1;
    if (loginAttempts.count >= 5) {
      loginAttempts.lockUntil = Date.now() + 30000;
      loginAttempts.count = 0;
    }
    errBox.textContent = 'نام کاربری یا رمز عبور اشتباه است.';
    errBox.classList.remove('hidden');
    return;
  }

  loginAttempts = { count: 0, lockUntil: 0 };
  const session = { id: admin.id, name: admin.name, username: admin.username, role: admin.role };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  logAudit(`ورود موفق مدیر به پنل مدیریت`);
  openAdminDashboard(session);
  showToast(`خوش آمدید، ${admin.name}`);
}

function logoutAdmin() {
  logAudit('خروج مدیر از پنل مدیریت');
  sessionStorage.removeItem(SESSION_KEY);
  showPublicView();
  showToast('از پنل مدیریت خارج شدید.');
}

function openAdminDashboard(session) {
  document.getElementById('admin-login-screen').classList.add('hidden');
  document.getElementById('admin-dashboard-screen').classList.remove('hidden');

  const roleLabels = {
    super_admin: 'مدیر اصلی (دسترسی کامل)',
    competition_manager: 'مدیر مسابقات',
    reviewer: 'ناظر بررسی پاسخ‌ها'
  };

  document.getElementById('admin-display-name').textContent = session.name;
  document.getElementById('admin-role-badge').textContent = roleLabels[session.role] || session.role;

  const isReviewer = session.role === 'reviewer';
  document.getElementById('btn-new-comp').classList.toggle('hidden', isReviewer);
  document.getElementById('super-admin-users-box').classList.toggle('hidden', session.role !== 'super_admin');

  switchAdminTab('stats');
  lucide.createIcons();
}

function switchAdminTab(tabName) {
  document.querySelectorAll('.admin-tab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById(`admin-tab-${tabName}`).classList.remove('hidden');

  document.querySelectorAll('.admin-tab-btn').forEach(btn => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('bg-orange-500', active);
    btn.classList.toggle('text-white', active);
    btn.classList.toggle('bg-slate-900', !active);
  });

  if (tabName === 'stats') renderAdminStats();
  if (tabName === 'competitions') renderAdminCompetitions();
  if (tabName === 'winners') renderAdminWinnersTab();
  if (tabName === 'submissions') renderAdminSubmissions();
  if (tabName === 'content') renderAdminContent();
  if (tabName === 'security') renderAdminSecurity();
  lucide.createIcons();
}

// ============================================================================
// ADMIN: STATS, COMPETITIONS, WINNERS, SUBMISSIONS & CONTENT
// ============================================================================
function renderAdminStats() {
  document.getElementById('stat-total-comps').textContent = DB.competitions.length;
  const uniqueParticipants = new Set(DB.submissions.map(s => `${s.firstName}-${s.lastName}-${s.schoolName}`)).size;
  document.getElementById('stat-total-participants').textContent = uniqueParticipants;
  document.getElementById('stat-total-subs').textContent = DB.submissions.length;
  document.getElementById('stat-pending-subs').textContent = DB.submissions.filter(s => s.status === 'جدید').length;
  document.getElementById('stat-total-winners').textContent = DB.winners.length;

  document.getElementById('audit-logs-list').innerHTML = DB.auditLogs.map(l => `
    <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
      <span class="text-slate-200">${escapeHTML(l.action)}</span>
      <span class="text-slate-400 text-[11px]">${escapeHTML(l.user)} • ${escapeHTML(l.time)}</span>
    </div>
  `).join('');
}

function renderAdminCompetitions() {
  const session = getSession();
  const canEdit = session.role !== 'reviewer';
  const list = document.getElementById('admin-competitions-list');

  list.innerHTML = DB.competitions.map(c => `
    <div class="glass p-5 rounded-2xl border border-slate-800 space-y-3">
      <div class="flex items-start justify-between gap-2">
        <h4 class="font-bold text-white text-sm">${escapeHTML(c.title)}</h4>
        <span class="text-[11px] px-2.5 py-0.5 rounded-full font-bold ${c.status === 'active' ? 'bg-emerald-500/20 text-emerald-400' : c.status === 'ended' ? 'bg-slate-800 text-slate-400' : 'bg-amber-500/20 text-amber-400'}">
          ${c.status === 'active' ? 'فعال' : c.status === 'ended' ? 'پایان‌یافته' : 'غیرفعال'}
        </span>
      </div>
      <p class="text-xs text-slate-400 line-clamp-2">${escapeHTML(c.description)}</p>
      <div class="text-[11px] text-slate-400">شروع: ${escapeHTML(c.startDate)} | پایان: ${escapeHTML(c.endDate)}</div>
      ${canEdit ? `
        <div class="flex gap-2 pt-2 border-t border-slate-800">
          <button onclick="openCompEditorModal('${c.id}')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold">ویرایش</button>
          <button onclick="deleteCompetition('${c.id}')" class="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-bold">حذف</button>
        </div>
      ` : ''}
    </div>
  `).join('');
}

function openCompEditorModal(compId = null) {
  document.getElementById('comp-editor-modal').classList.remove('hidden');
  if (compId) {
    const c = DB.competitions.find(item => item.id === compId);
    document.getElementById('comp-editor-heading').textContent = 'ویرایش مسابقه';
    document.getElementById('edit-comp-id').value = c.id;
    document.getElementById('edit-comp-title').value = c.title;
    document.getElementById('edit-comp-image').value = c.image || '';
    document.getElementById('edit-comp-desc').value = c.description;
    document.getElementById('edit-comp-start').value = c.startDate;
    document.getElementById('edit-comp-end').value = c.endDate;
    document.getElementById('edit-comp-file').value = c.attachmentUrl || '';
    document.getElementById('edit-comp-status').value = c.status;
  } else {
    document.getElementById('comp-editor-heading').textContent = 'ایجاد مسابقه جدید';
    document.getElementById('edit-comp-id').value = '';
    document.getElementById('edit-comp-title').value = '';
    document.getElementById('edit-comp-image').value = '';
    document.getElementById('edit-comp-desc').value = '';
    document.getElementById('edit-comp-start').value = '';
    document.getElementById('edit-comp-end').value = '';
    document.getElementById('edit-comp-file').value = '';
    document.getElementById('edit-comp-status').value = 'active';
  }
}

function closeCompEditorModal() {
  document.getElementById('comp-editor-modal').classList.add('hidden');
}

function handleSaveCompetition(e) {
  e.preventDefault();
  const id = document.getElementById('edit-comp-id').value;
  const payload = {
    title: document.getElementById('edit-comp-title').value.trim(),
    image: document.getElementById('edit-comp-image').value.trim(),
    description: document.getElementById('edit-comp-desc').value.trim(),
    startDate: document.getElementById('edit-comp-start').value.trim(),
    endDate: document.getElementById('edit-comp-end').value.trim(),
    attachmentUrl: document.getElementById('edit-comp-file').value.trim(),
    status: document.getElementById('edit-comp-status').value
  };

  if (id) {
    const idx = DB.competitions.findIndex(c => c.id === id);
    DB.competitions[idx] = { ...DB.competitions[idx], ...payload };
    logAudit(`ویرایش مسابقه: ${payload.title}`);
  } else {
    DB.competitions.unshift({ id: 'comp-' + Date.now(), ...payload });
    logAudit(`ایجاد مسابقه جدید: ${payload.title}`);
  }

  saveDB();
  closeCompEditorModal();
  renderAdminCompetitions();
  showToast('اطلاعات مسابقه ذخیره شد.');
}

function deleteCompetition(id) {
  if (!confirm('آیا از حذف این مسابقه اطمینان دارید؟')) return;
  const comp = DB.competitions.find(c => c.id === id);
  DB.competitions = DB.competitions.filter(c => c.id !== id);
  DB.winners = DB.winners.filter(w => w.competitionId !== id);
  logAudit(`حذف مسابقه: ${comp ? comp.title : id}`);
  saveDB();
  renderAdminCompetitions();
  showToast('مسابقه حذف شد.');
}

// ============================================================================
// ADMIN: TOP WINNERS MANAGEMENT
// ============================================================================
function renderAdminWinnersTab() {
  const compSelect = document.getElementById('winner-comp-id');
  const filterSelect = document.getElementById('admin-winner-filter');
  const optionsHtml = DB.competitions.map(c => `<option value="${c.id}">${escapeHTML(c.title)}</option>`).join('');

  compSelect.innerHTML = optionsHtml;
  filterSelect.innerHTML = `<option value="all">همه مسابقات</option>` + optionsHtml;

  renderAdminWinners();
}

function handleAddWinner(e) {
  e.preventDefault();
  const session = getSession();
  if (session.role === 'reviewer') {
    showToast('سطح دسترسی ناظر امکان ثبت برگزیدگان را ندارد.', 'error');
    return;
  }

  const competitionId = document.getElementById('winner-comp-id').value;
  const rank = Number(document.getElementById('winner-rank').value);
  const score = document.getElementById('winner-score').value.trim();
  const fullName = document.getElementById('winner-fullname').value.trim();
  const grade = document.getElementById('winner-grade').value.trim();
  const school = document.getElementById('winner-school').value.trim();
  const projectTitle = document.getElementById('winner-project').value.trim();

  if (!competitionId || !fullName || !grade || !school) return;

  DB.winners.push({
    id: 'win-' + Date.now(),
    competitionId,
    rank,
    score,
    fullName,
    grade,
    school,
    projectTitle
  });

  const comp = DB.competitions.find(c => c.id === competitionId);
  logAudit(`ثبت نفر برتر (${fullName} - رتبه ${rank}) در مسابقه ${comp ? comp.title : ''}`);
  saveDB();

  document.getElementById('winner-score').value = '';
  document.getElementById('winner-fullname').value = '';
  document.getElementById('winner-grade').value = '';
  document.getElementById('winner-school').value = '';
  document.getElementById('winner-project').value = '';

  renderAdminWinners();
  showToast('فرد برتر با موفقیت به تالار افتخارات اضافه شد.');
}

function renderAdminWinners() {
  const filterVal = document.getElementById('admin-winner-filter').value;
  const list = document.getElementById('admin-winners-list');
  const session = getSession();
  const canDelete = session.role !== 'reviewer';

  const filtered = DB.winners
    .filter(w => filterVal === 'all' || w.competitionId === filterVal)
    .sort((a, b) => Number(a.rank) - Number(b.rank));

  if (!filtered.length) {
    list.innerHTML = `<div class="text-center py-8 text-xs text-slate-400">هنوز فرد برتری ثبت نشده است.</div>`;
    return;
  }

  list.innerHTML = filtered.map(w => {
    const comp = DB.competitions.find(c => c.id === w.competitionId);
    const info = getRankBadgeInfo(w.rank);
    return `
      <div class="p-4 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-3 text-xs">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2.5 py-0.5 rounded-full font-black ${info.badgeClass}">${info.medal} ${info.label}</span>
            <strong class="text-white text-sm">${escapeHTML(w.fullName)}</strong>
            ${w.score ? `<span class="text-amber-400 font-bold">(${escapeHTML(w.score)})</span>` : ''}
          </div>
          <div class="text-slate-400">${escapeHTML(w.grade)} • ${escapeHTML(w.school)}</div>
          <div class="text-[11px] text-orange-400">مسابقه: ${escapeHTML(comp ? comp.title : 'حذف‌شده')}</div>
        </div>
        ${canDelete ? `
          <button onclick="deleteWinner('${w.id}')" class="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 font-bold shrink-0">حذف</button>
        ` : ''}
      </div>
    `;
  }).join('');
}

function deleteWinner(id) {
  if (!confirm('آیا این فرد از لیست نفرات برتر حذف شود؟')) return;
  const w = DB.winners.find(item => item.id === id);
  DB.winners = DB.winners.filter(item => item.id !== id);
  logAudit(`حذف فرد برتر: ${w ? w.fullName : id}`);
  saveDB();
  renderAdminWinners();
  showToast('فرد برتر از لیست حذف شد.');
}

// ============================================================================
// ADMIN: SUBMISSIONS & REPLIES
// ============================================================================
function renderAdminSubmissions() {
  const compSelect = document.getElementById('sub-comp-filter');
  const currentCompVal = compSelect.value;
  compSelect.innerHTML = `<option value="all">همه مسابقات</option>` +
    DB.competitions.map(c => `<option value="${c.id}">${escapeHTML(c.title)}</option>`).join('');
  compSelect.value = currentCompVal || 'all';

  const q = (document.getElementById('sub-search-input').value || '').trim().toLowerCase();
  const statusVal = document.getElementById('sub-status-filter').value;

  const filtered = DB.submissions.filter(s => {
    const matchComp = compSelect.value === 'all' || s.competitionId === compSelect.value;
    const matchStatus = statusVal === 'all' || s.status === statusVal;
    const matchQuery = !q ||
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
      s.schoolName.toLowerCase().includes(q) ||
      s.trackingCode.toLowerCase().includes(q);
    return matchComp && matchStatus && matchQuery;
  });

  const container = document.getElementById('admin-submissions-list');
  if (!filtered.length) {
    container.innerHTML = `<div class="glass p-8 rounded-2xl border border-slate-800 text-center text-xs text-slate-400">پاسخی مطابق فیلترهای انتخابی یافت نشد.</div>`;
    return;
  }

  container.innerHTML = filtered.map(s => {
    const comp = DB.competitions.find(c => c.id === s.competitionId);
    return `
      <div class="glass p-5 rounded-2xl border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
        <div class="space-y-1.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono text-orange-400 font-bold bg-slate-950 px-2.5 py-0.5 rounded-lg border border-slate-800">${escapeHTML(s.trackingCode)}</span>
            <strong class="text-white text-sm">${escapeHTML(s.firstName)} ${escapeHTML(s.lastName)}</strong>
            <span class="text-slate-400">(${escapeHTML(s.studentClass)} • ${escapeHTML(s.schoolName)})</span>
          </div>
          <div class="text-slate-300">مسابقه: <strong>${escapeHTML(comp ? comp.title : 'حذف‌شده')}</strong></div>
          <div class="text-slate-400">زمان ارسال: ${escapeHTML(s.createdAt)} | وضعیت: <strong class="text-orange-400">${escapeHTML(s.status)}</strong></div>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          ${s.fileName ? `
            <button onclick="downloadSubmissionFile('${s.id}')" class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 font-bold flex items-center gap-1">
              <i data-lucide="download" class="w-3.5 h-3.5"></i> ${escapeHTML(s.fileName)}
            </button>
          ` : ''}
          <button onclick="openReplyModal('${s.id}')" class="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold">
            بررسی و پاسخ مدیر (${s.replies.length})
          </button>
        </div>
      </div>
    `;
  }).join('');
  lucide.createIcons();
}

async function downloadSubmissionFile(subId) {
  const sub = DB.submissions.find(s => s.id === subId);
  if (!sub || !sub.fileId) {
    showToast('این رکورد نمونه نمایشی است و فایل فیزیکی ندارد.', 'error');
    return;
  }
  const record = await FileVault.getFile(sub.fileId);
  if (!record || !record.blob) {
    showToast('فایل در حافظه مرورگر یافت نشد.', 'error');
    return;
  }
  const url = URL.createObjectURL(record.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = record.name;
  a.click();
  URL.revokeObjectURL(url);
}

function openReplyModal(subId) {
  const sub = DB.submissions.find(s => s.id === subId);
  if (!sub) return;
  document.getElementById('reply-sub-id').value = sub.id;
  document.getElementById('reply-status-select').value = sub.status;
  document.getElementById('reply-message-text').value = '';

  document.getElementById('reply-student-summary').innerHTML = `
    <div><strong>دانش‌آموز:</strong> ${escapeHTML(sub.firstName)} ${escapeHTML(sub.lastName)} (${escapeHTML(sub.studentClass)} - ${escapeHTML(sub.schoolName)})</div>
    <div><strong>کد پیگیری:</strong> <span class="font-mono text-orange-400">${escapeHTML(sub.trackingCode)}</span></div>
    <div class="pt-1 text-slate-300"><strong>توضیحات دانش‌آموز:</strong> ${escapeHTML(sub.notes || 'بدون توضیح متنی')}</div>
  `;

  renderReplyHistory(sub);
  document.getElementById('reply-modal').classList.remove('hidden');
}

function closeReplyModal() {
  document.getElementById('reply-modal').classList.add('hidden');
}

function renderReplyHistory(sub) {
  const box = document.getElementById('reply-history-list');
  box.innerHTML = sub.replies.length
    ? sub.replies.map(r => `
        <div class="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <div class="flex justify-between text-[11px] text-orange-400">
            <span>${escapeHTML(r.adminName)}</span>
            <span>${escapeHTML(r.timestamp)}</span>
          </div>
          <p class="text-slate-200">${escapeHTML(r.text)}</p>
        </div>
      `).join('')
    : `<div class="text-slate-500">سابقه‌ای ثبت نشده است.</div>`;
}

function submitAdminReply() {
  const subId = document.getElementById('reply-sub-id').value;
  const newStatus = document.getElementById('reply-status-select').value;
  const replyText = document.getElementById('reply-message-text').value.trim();
  const sub = DB.submissions.find(s => s.id === subId);
  if (!sub) return;

  const session = getSession();
  sub.status = newStatus;
  sub.updatedAt = nowPersian();

  if (replyText) {
    sub.replies.unshift({
      adminName: session.name,
      text: replyText,
      timestamp: nowPersian()
    });
  }

  logAudit(`به‌روزرسانی وضعیت پاسخ ${sub.trackingCode} به «${newStatus}»`);
  saveDB();
  renderReplyHistory(sub);
  renderAdminSubmissions();
  document.getElementById('reply-message-text').value = '';
  showToast('وضعیت و پاسخ مدیر ثبت شد.');
}

// ============================================================================
// ADMIN: ANNOUNCEMENTS, GALLERY & SECURITY
// ============================================================================
function renderAdminContent() {
  document.getElementById('admin-announcements-list').innerHTML = DB.announcements.map(a => `
    <div class="p-3 rounded-xl bg-slate-900 border border-slate-800 flex justify-between items-center gap-2 text-xs">
      <span class="text-white font-bold truncate">${escapeHTML(a.title)}</span>
      <button onclick="deleteAnnouncement('${a.id}')" class="text-rose-400 font-bold shrink-0">حذف</button>
    </div>
  `).join('');

  document.getElementById('admin-gallery-list').innerHTML = DB.gallery.map(g => `
    <div class="p-2 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5 text-xs">
      <img src="${escapeHTML(g.url)}" class="w-full h-24 object-cover rounded-lg" />
      <div class="flex justify-between items-center">
        <span class="truncate text-slate-300">${escapeHTML(g.title)}</span>
        <button onclick="deleteGalleryItem('${g.id}')" class="text-rose-400 font-bold">حذف</button>
      </div>
    </div>
  `).join('');
}

function handleAddAnnouncement(e) {
  e.preventDefault();
  const title = document.getElementById('ann-title').value.trim();
  const body = document.getElementById('ann-body').value.trim();
  DB.announcements.unshift({ id: 'ann-' + Date.now(), title, body, date: nowPersian().split('،')[0] });
  logAudit(`انتشار اطلاعیه: ${title}`);
  saveDB();
  e.target.reset();
  renderAdminContent();
  showToast('اطلاعیه منتشر شد.');
}

function deleteAnnouncement(id) {
  DB.announcements = DB.announcements.filter(a => a.id !== id);
  saveDB();
  renderAdminContent();
}

function handleAddGalleryItem(e) {
  e.preventDefault();
  const title = document.getElementById('gal-title').value.trim();
  const url = document.getElementById('gal-url').value.trim();
  DB.gallery.unshift({ id: 'gal-' + Date.now(), title, url });
  logAudit(`افزودن تصویر به گالری: ${title}`);
  saveDB();
  e.target.reset();
  renderAdminContent();
  showToast('تصویر به گالری اضافه شد.');
}

function deleteGalleryItem(id) {
  DB.gallery = DB.gallery.filter(g => g.id !== id);
  saveDB();
  renderAdminContent();
}

function renderAdminSecurity() {
  document.getElementById('admins-list').innerHTML = DB.admins.map(a => `
    <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-900 border border-slate-800">
      <div>
        <strong class="text-white">${escapeHTML(a.name)}</strong>
        <span class="text-slate-400 font-mono mr-2">(${escapeHTML(a.username)})</span>
      </div>
      <span class="text-orange-400 font-bold">${escapeHTML(a.role)}</span>
    </div>
  `).join('');
}

async function handleChangePassword(e) {
  e.preventDefault();
  const session = getSession();
  const oldPass = document.getElementById('old-pass').value;
  const newPass = document.getElementById('new-pass').value;

  const admin = DB.admins.find(a => a.id === session.id);
  if ((await sha256(oldPass)) !== admin.passwordHash) {
    showToast('رمز عبور فعلی اشتباه است.', 'error');
    return;
  }
  admin.passwordHash = await sha256(newPass);
  logAudit('تغییر رمز عبور حساب مدیر');
  saveDB();
  e.target.reset();
  showToast('رمز عبور با موفقیت تغییر یافت.');
}

async function handleCreateAdminUser(e) {
  e.preventDefault();
  const name = document.getElementById('new-admin-name').value.trim();
  const username = document.getElementById('new-admin-user').value.trim();
  const password = document.getElementById('new-admin-pass').value;
  const role = document.getElementById('new-admin-role').value;

  if (DB.admins.some(a => a.username === username)) {
    showToast('این نام کاربری قبلاً ثبت شده است.', 'error');
    return;
  }

  DB.admins.push({
    id: 'adm-' + Date.now(),
    name,
    username,
    passwordHash: await sha256(password),
    role
  });
  logAudit(`ایجاد مدیر جدید: ${username} (${role})`);
  saveDB();
  e.target.reset();
  renderAdminSecurity();
  showToast('مدیر جدید با موفقیت اضافه شد.');
}

// ============================================================================
// BOOTSTRAP APP
// ============================================================================
window.addEventListener('DOMContentLoaded', async () => {
  await loadDB();
  renderPublicPortal();
});