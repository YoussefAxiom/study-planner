/* خطّتي — واجهة الاستخدام. كل البيانات في localStorage على جهاز الطالب. */
(function () {
  'use strict';

  var C = window.PlannerCore;
  var STORAGE_KEY = 'khatty.state.v1';

  var TABS = ['today', 'items', 'plan', 'courses', 'profile'];
  var hashTab = (window.location.hash || '').replace('#', '');
  var ui = { tab: TABS.indexOf(hashTab) === -1 ? 'today' : hashTab, filter: 'open', course: 'all', form: false, errors: [], toast: '' };
  var storageBroken = false;
  var state = loadState();
  var toastTimer = null;

  function loadState() {
    var raw = null;
    try { raw = window.localStorage.getItem(STORAGE_KEY); }
    catch (err) { storageBroken = true; }
    var migrated = C.migrateState(raw);
    if (migrated) {
      if (!migrated.demo && C.isSampleState(migrated)) {
        migrated.demo = true;
        persist(migrated);
      }
      return migrated;
    }
    var fresh = C.createState();
    persist(fresh);
    return fresh;
  }

  function persist(next) {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); }
    catch (err) { storageBroken = true; }
  }

  function commit() {
    persist(state);
    render();
  }

  // A link that came from an imported file may carry any scheme, including
  // javascript:. esc() escapes the characters but does not judge the scheme.
  function safeHref(value) {
    var url = String(value == null ? '' : value).trim();
    return /^https?:\/\//i.test(url) ? url : '';
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function courseName(id) {
    var found = state.courses.filter(function (c) { return c.id === id; })[0];
    return found ? found.name : 'بدون كورس';
  }

  function openCountFor(courseId) {
    return state.items.filter(function (i) { return i.courseId === courseId && !i.done; }).length;
  }

  function itemCard(item, now) {
    var status = C.statusOf(item, now);
    var ms = new Date(item.dueAt).getTime() - now.getTime();
    var label = status === 'done' ? 'خلص' : (status === 'undated' ? 'بدون ميعاد' : C.humanizeRemaining(ms));
    return '<article class="card item ' + status + '">' +
        '<div class="item-main">' +
          '<div class="item-top">' +
            '<span class="chip type-' + item.type + '">' + C.TYPE_LABELS[item.type] + '</span>' +
            '<span class="chip ghost">' + esc(courseName(item.courseId)) + '</span>' +
          '</div>' +
          '<h3>' + esc(item.title) + '</h3>' +
          '<p class="meta">' + (C.isDated(item) ? C.formatDateTimeAr(item.dueAt) + ' · ' : '') + '<strong>' + esc(label) + '</strong></p>' +
          (item.notes ? '<p class="notes">' + esc(item.notes) + '</p>' : '') +
        '</div>' +
        '<div class="item-actions">' +
          '<button class="btn small ghost" data-action="toggle-done" data-id="' + esc(item.id) + '">' +
            (item.done ? 'رجّعه' : 'خلصته') + '</button>' +
          '<button class="btn small danger" data-action="delete-item" data-id="' + esc(item.id) + '">حذف</button>' +
        '</div>' +
      '</article>';
  }

  function planBlock(block) {
    return '<div class="plan-block">' +
        '<div class="plan-time">' + block.startLabel + '<br><span class="muted">' + block.endLabel + '</span></div>' +
        '<div class="plan-body">' +
          '<h3>' + esc(block.title) + '</h3>' +
          '<p class="action">' + esc(C.TYPE_LABELS[block.type]) + ' · ' + esc(courseName(block.courseId)) + ' · ' + esc(block.action) + '</p>' +
        '</div>' +
      '</div>';
  }

  function statsRow(now) {
    var stats = C.computeStats(state.items, now);
    return '<div class="stats">' +
        '<div class="stat"><b>' + stats.open + '</b><span>مفتوح</span></div>' +
        '<div class="stat"><b>' + stats.today + '</b><span>النهاردة</span></div>' +
        '<div class="stat"><b>' + stats.overdue + '</b><span>متأخر</span></div>' +
        '<div class="stat"><b>' + stats.done + '</b><span>خلص</span></div>' +
      '</div>';
  }

  function alertsFor(now) {
    return C.openItems(state.items).filter(function (item) {
      var ms = new Date(item.dueAt).getTime() - now.getTime();
      return ms <= 24 * C.HOUR && ms > -C.HOUR;
    });
  }

  function demoBanner() {
    if (!state.demo) return '';
    return '<div class="banner warn">دي بيانات تجريبية عشان تشوف الأداة شغالة، مش مواعيدك. ' +
      '<button class="btn small ghost" data-action="clear-demo">امسحها وابدأ</button></div>';
  }

  function onboarding() {
    return '<section class="section"><div class="card" style="display:grid;gap:10px">' +
        '<h2>ابدأ من هنا</h2>' +
        '<p class="muted">ضيف كورساتك الأول، وبعدها مواعيد الواجبات والكويزات والامتحانات. كل حاجة بتتحفظ على جهازك انت بس.</p>' +
        '<button class="btn" data-action="tab" data-id="courses">ضيف كورس</button>' +
        '<button class="btn ghost" data-action="load-sample">جرّب ببيانات تجريبية</button>' +
      '</div></section>';
  }

  function isEmpty() {
    return state.courses.length === 0 && state.items.length === 0;
  }

  function todayView(now) {
    var plan = C.buildDailyPlan(state.items, now, state.settings);
    var todayItems = C.dueToday(state.items, now);
    var soon = C.upcoming(state.items, now, 3);
    var late = C.overdue(state.items, now);
    var alerts = alertsFor(now);

    var html = '<section class="hero">' +
        '<div class="hero-row"><h1>خطّتي</h1><span class="badge">نسخة أولى</span></div>' +
        '<p class="muted">' + C.formatDateAr(now) + '</p>' +
        statsRow(now) +
      '</section>';

    if (state.demo) html += demoBanner();

    if (isEmpty()) {
      return html + onboarding() + '<p class="footer-note">البيانات على جهازك بس، مفيش سيرفر ومفيش حساب.</p>';
    }

    if (storageBroken) {
      html += '<div class="banner danger">المتصفح رافض يخزّن البيانات (وضع خاص؟). أي حاجة تضيفها هتضيع لما تقفل الصفحة.</div>';
    }

    if (late.length) {
      html += '<div class="banner danger">' + (late.length === 1
        ? 'عندك موعد واحد فات ميعاده. ابدأ بيه.'
        : (late.length === 2 ? 'عندك موعدين فات ميعادهم. ابدأ بيهم.'
          : 'عندك ' + late.length + ' مواعيد فاتت. ابدأ بيهم.')) + '</div>';
    }

    if (alerts.length) {
      html += '<section class="section"><div class="section-head"><h2>تنبيهات قريبة</h2></div>' +
        alerts.map(function (item) {
          var ms = new Date(item.dueAt).getTime() - now.getTime();
          return '<div class="banner warn">' + esc(item.title) + ' · ' + esc(C.humanizeRemaining(ms)) + '</div>';
        }).join('') + '</section>';
    }

    html += '<section class="section">' +
        '<div class="section-head"><h2>خطة النهاردة</h2>' +
          '<button class="btn small ghost" data-action="tab" data-id="plan">الخطة كاملة</button></div>' +
        (plan.blocks.length
          ? plan.blocks.slice(0, 3).map(planBlock).join('') +
            (plan.blocks.length > 3 ? '<p class="muted">و' + C.plural(plan.blocks.length - 3, ['جلسة', 'جلستين', 'جلسات', 'جلسة']) + ' كمان في تبويب الخطة.</p>' : '') +
            (plan.spareSlots > 0 ? '<p class="muted">فيه وقت فاضي في الشباك النهاردة — ضيف مواعيد تانية تستغله.</p>' : '')
          : '<div class="card empty">' + (plan.windowClosed
              ? 'وقت المذاكرة النهاردة خلص (' + state.settings.startHour + ':00 – ' + state.settings.endHour + ':00). تقدر تعدّل المواعيد من تبويب الخطة.'
              : 'مفيش مواعيد قريبة. ضيف واجب أو امتحان وهتلاقي خطة هنا.') + '</div>') +
      '</section>';

    html += '<section class="section">' +
        '<div class="section-head"><h2>النهاردة</h2>' +
          '<button class="btn small ghost" data-action="open-form">+ موعد</button></div>' +
        (todayItems.length ? todayItems.map(function (i) { return itemCard(i, now); }).join('')
          : '<div class="card empty">مفيش حاجة مستحقة النهاردة.</div>') +
      '</section>';

    html += '<section class="section">' +
        '<div class="section-head"><h2>الجاي (3 أيام)</h2></div>' +
        (soon.length ? soon.map(function (i) { return itemCard(i, now); }).join('')
          : '<div class="card empty">مفيش حاجة في التلات أيام الجاية.</div>') +
      '</section>';

    var noDate = C.undated(state.items);
    if (noDate.length) {
      html += '<section class="section">' +
          '<div class="section-head"><h2>من غير ميعاد (' + noDate.length + ')</h2></div>' +
          noDate.map(function (i) { return itemCard(i, now); }).join('') +
        '</section>';
    }

    html += '<p class="footer-note">البيانات على جهازك بس، مفيش سيرفر ومفيش حساب.</p>';
    return html;
  }

  function itemForm() {
    var today = new Date();
    var dateDefault = C.pad(today.getFullYear()) + '-' + C.pad(today.getMonth() + 1) + '-' + C.pad(today.getDate());
    var draft = ui.draft || {};
    var typeOptions = C.TYPES.map(function (t) {
      var chosen = draft.type ? t === draft.type : t === 'assignment';
      return '<option value="' + t + '"' + (chosen ? ' selected' : '') + '>' + C.TYPE_LABELS[t] + '</option>';
    }).join('');
    var courseOptions = state.courses.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (draft.courseId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    return '<form class="card" id="item-form" data-action="noop">' +
        '<h2>موعد جديد</h2>' +
        '<label>الاسم<input name="title" type="text" required maxlength="120" placeholder="مثال: واجب البرمجة 3" value="' + esc(draft.title || '') + '"></label>' +
        '<div class="row-2">' +
          '<label>الكورس<select name="courseId" required>' + (courseOptions || '<option value="">ضيف كورس الأول</option>') + '</select></label>' +
          '<label>النوع<select name="type">' + typeOptions + '</select></label>' +
        '</div>' +
        '<div class="row-2">' +
          '<label>التاريخ<input name="date" type="date" value="' + esc(draft.date || dateDefault) + '"></label>' +
          '<label>الوقت<input name="time" type="time" value="' + esc(draft.time || '23:59') + '"></label>' +
        '</div>' +
        '<label class="check"><input name="noDue" type="checkbox"' + (draft.noDue ? ' checked' : '') + '> من غير ميعاد (مش هيدخل في الخطة)</label>' +
        '<label>ملاحظات (اختياري)<textarea name="notes" maxlength="400" placeholder="قاعة الامتحان، لينك التسليم...">' + esc(draft.notes || '') + '</textarea></label>' +
        (ui.errors.length ? '<div class="errors">' + ui.errors.map(function (e) { return '<span>• ' + esc(e) + '</span>'; }).join('') + '</div>' : '') +
        '<div class="row-2">' +
          '<button class="btn" type="button" data-action="save-item">حفظ الموعد</button>' +
          '<button class="btn ghost" type="button" data-action="close-form">إلغاء</button>' +
        '</div>' +
      '</form>';
  }

  function itemsView(now) {
    var filters = [
      { key: 'open', label: 'مفتوح' },
      { key: 'today', label: 'النهاردة' },
      { key: 'overdue', label: 'متأخر' },
      { key: 'undated', label: 'بدون ميعاد' },
      { key: 'done', label: 'خلص' },
      { key: 'all', label: 'الكل' }
    ];

    var list = state.items.slice();
    if (ui.filter === 'open') list = C.openItems(list);
    if (ui.filter === 'today') list = C.dueToday(state.items, now);
    if (ui.filter === 'overdue') list = C.overdue(state.items, now);
    if (ui.filter === 'undated') list = C.undated(state.items);
    if (ui.filter === 'done') list = list.filter(function (i) { return i.done; });
    if (ui.course !== 'all') list = list.filter(function (i) { return i.courseId === ui.course; });
    list = C.sortByDue(list);

    var courseFilter = '<select data-action="filter-course" aria-label="فلتر الكورس">' +
        '<option value="all">كل الكورسات</option>' +
        state.courses.map(function (c) {
          return '<option value="' + esc(c.id) + '"' + (ui.course === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
        }).join('') + '</select>';

    return '<section class="hero">' +
        '<div class="hero-row"><h1>المواعيد</h1>' +
          '<button class="btn small" data-action="open-form">+ موعد</button></div>' +
        '<p class="muted">مسجل: ' + state.items.length + ' · مفتوح: ' + C.openItems(state.items).length + '</p>' +
      '</section>' +
      demoBanner() +
      (ui.form ? '<section class="section">' + itemForm() + '</section>' : '') +
      '<section class="section">' +
        '<div class="filters">' + filters.map(function (f) {
          return '<button class="chip' + (ui.filter === f.key ? ' active' : '') + '" data-action="filter" data-id="' + f.key + '">' + f.label + '</button>';
        }).join('') + '</div>' +
        '<div style="margin:10px 0">' + courseFilter + '</div>' +
        (list.length ? list.map(function (i) { return itemCard(i, now); }).join('')
          : '<div class="card empty">' + (state.items.length
              ? 'مفيش مواعيد في الفلتر ده.'
              : 'لسه مفيش مواعيد. اضغط «+ موعد» وضيف أول واحد.') + '</div>') +
      '</section>';
  }

  function planView(now) {
    var plan = C.buildDailyPlan(state.items, now, state.settings);
    return '<section class="hero">' +
        '<div class="hero-row"><h1>خطة النهاردة</h1><span class="badge">' + C.formatDateAr(now, false) + '</span></div>' +
        '<p class="muted">الجلسات مرتبة حسب أقرب ميعاد وأهميته. عدّل وقت المذاكرة تحت.</p>' +
      '</section>' +
      '<section class="section">' +
        (plan.windowClosed
          ? '<div class="banner info">وقت المذاكرة النهاردة خلص (' + state.settings.startHour + ':00 – ' + state.settings.endHour + ':00). تعدّل المواعيد من تحت.</div>'
          : (plan.blocks.length
              ? plan.blocks.map(planBlock).join('') +
                '<p class="muted">إجمالي ' + C.durationLabel(plan.totalMinutes) + ' · ' + C.plural(plan.blocks.length, ['جلسة واحدة', 'جلستين', 'جلسات', 'جلسة']) +
                (plan.unscheduled ? ' · ' + plan.unscheduled + ' موعد مش لاحق ياخد جلسة النهاردة' : '') + '</p>' +
                (plan.spareSlots > 0 ? '<p class="muted">فيه وقت فاضي كمان في الشباك — ضيف مواعيد تانية أو طوّل الجلسة من تحت.</p>' : '')
              : '<div class="card empty">' + (isEmpty()
                  ? 'لسه مفيش كورسات ولا مواعيد. ابدأ من تبويب الكورسات.'
                  : 'مفيش مواعيد في المدى القريب، فمفيش خطة.') + '</div>')) +
      '</section>' +
      '<section class="section">' +
        '<div class="section-head"><h2>إعدادات الخطة</h2></div>' +
        '<form class="card" data-action="noop">' +
          '<div class="row-2">' +
            '<label>تبدأ الساعة<input name="startHour" type="number" min="0" max="23" value="' + state.settings.startHour + '"></label>' +
            '<label>تخلص الساعة<input name="endHour" type="number" min="1" max="24" value="' + state.settings.endHour + '"></label>' +
          '</div>' +
          '<div class="row-2">' +
            '<label>طول الجلسة (دقيقة)<input name="sessionMinutes" type="number" min="20" max="120" step="5" value="' + state.settings.sessionMinutes + '"></label>' +
            '<label>مدى الخطة (أيام)<input name="horizonDays" type="number" min="1" max="60" value="' + state.settings.horizonDays + '"></label>' +
          '</div>' +
          '<button class="btn" type="button" data-action="save-settings">حفظ الإعدادات</button>' +
        '</form>' +
      '</section>';
  }

  function coursesView(now) {
    var rows = state.courses.map(function (c) {
      var open = openCountFor(c.id);
      return '<div class="course-row">' +
          '<div><strong>' + esc(c.name) + '</strong>' +
            (c.teacher ? '<p class="muted">' + esc(c.teacher) + '</p>' : '') +
            '<p class="muted">' + C.plural(open, ['موعد مفتوح', 'موعدين مفتوحين', 'مواعيد مفتوحة', 'موعد مفتوح']) + '</p></div>' +
          '<button class="btn small danger" data-action="delete-course" data-id="' + esc(c.id) + '">حذف</button>' +
        '</div>';
    }).join('');

    return '<section class="hero">' +
        '<div class="hero-row"><h1>الكورسات</h1><span class="badge">' + state.courses.length + '</span></div>' +
        '<p class="muted">ضيف كورساتك الأول، وبعدها المواعيد بقت أسهل في الترتيب.</p>' +
      '</section>' +
      '<section class="section">' +
        '<form class="card" data-action="noop">' +
          '<h2>كورس جديد</h2>' +
          '<label>اسم الكورس<input name="courseName" type="text" maxlength="80" placeholder="مثال: برمجة الحاسب"></label>' +
          '<label>الدكتور / المدرس (اختياري)<input name="teacher" type="text" maxlength="80" placeholder="د. مجدي"></label>' +
          '<button class="btn" type="button" data-action="save-course">ضيف الكورس</button>' +
        '</form>' +
      '</section>' +
      '<section class="section">' +
        '<div class="section-head"><h2>كورساتك</h2></div>' +
        '<div class="card">' + (rows || '<p class="empty">لسه مفيش كورسات.</p>') + '</div>' +
      '</section>' +
      (state.courses.length && !state.items.length
        ? '<section class="section"><div class="card" style="display:grid;gap:10px">' +
            '<h2>الخطوة اللي بعدها</h2>' +
            '<p class="muted">الكورسات اتسجلت. ضيف أول موعد (واجب أو كويز أو امتحان) وهتلاقي «خطة النهاردة» اتبنت لوحدها.</p>' +
            '<button class="btn" data-action="open-form">ضيف أول موعد</button>' +
          '</div></section>'
        : '') +
      '<section class="section">' +
        '<div class="section-head"><h2>بياناتك</h2></div>' +
        '<div class="card" style="display:grid;gap:10px">' +
          '<p class="muted">كل حاجة محفوظة في المتصفح على جهازك. اعمل نسخة احتياطية قبل ما تمسح بيانات المتصفح.</p>' +
          '<button class="btn ghost" data-action="ask-notify">' + (notificationsOn() ? 'التنبيهات شغالة ✓' : 'شغّل تنبيهات المتصفح') + '</button>' +
          '<button class="btn ghost" data-action="export">نزّل نسخة JSON</button>' +
          '<label>استورد نسخة<input id="import-input" type="file" accept="application/json,.json"></label>' +
          '<button class="btn danger" data-action="reset-sample">رجّع البيانات التجريبية</button>' +
        '</div>' +
      '</section>';
  }

  function profileView(now) {
    var p = state.profile || { projects: [], certificates: [], skills: [] };
    var hasAny = p.projects.length || p.certificates.length || p.skills.length;

    var projects = p.projects.length
      ? p.projects.map(function (proj) {
          return '<article class="card item">' +
              '<div class="item-main">' +
                '<div class="item-top">' +
                  (proj.language ? '<span class="chip ghost">' + esc(proj.language) + '</span>' : '') +
                  (proj.updatedAt ? '<span class="chip">آخر تحديث ' + C.formatDateAr(proj.updatedAt, false) + '</span>' : '') +
                '</div>' +
                '<h3>' + esc(proj.name) + '</h3>' +
                (proj.description ? '<p class="notes">' + esc(proj.description) + '</p>' : '') +
                (safeHref(proj.url) ? '<p class="meta"><a href="' + esc(safeHref(proj.url)) + '" target="_blank" rel="noopener">' + esc(safeHref(proj.url).replace('https://', '')) + '</a></p>' : '') +
              '</div>' +
            '</article>';
        }).join('')
      : '<div class="card empty">مفيش مشاريع مسجلة.</div>';

    var certificates = p.certificates.length
      ? '<div class="card">' + p.certificates.map(function (cert) {
          return '<div class="course-row">' +
              '<div><strong>' + esc(cert.name) + '</strong>' +
                (cert.issuer ? '<p class="muted">' + esc(cert.issuer) + '</p>' : '') +
                (safeHref(cert.url) ? '<p class="muted"><a href="' + esc(safeHref(cert.url)) + '" target="_blank" rel="noopener">' + esc(safeHref(cert.url).replace('https://', '')) + '</a></p>' : '') +
              '</div>' +
            '</div>';
        }).join('') + '</div>'
      : '<div class="card empty">مفيش شهادات مسجلة.</div>';

    var skills = p.skills.length
      ? '<div class="card"><div class="filters" style="flex-wrap:wrap;overflow:visible">' +
          p.skills.map(function (sk) { return '<span class="chip ghost">' + esc(sk) + '</span>'; }).join('') +
        '</div></div>'
      : '<div class="card empty">مفيش مهارات مسجلة.</div>';

    return '<section class="hero">' +
        '<div class="hero-row"><h1>ملفي</h1><span class="badge">' + (p.projects.length + p.certificates.length) + '</span></div>' +
        '<p class="muted">مشاريعك وشهاداتك ومهاراتك. كل عنصر بمصدره وتاريخه، ومفيش حاجة مخترعة.</p>' +
      '</section>' +
      (hasAny ? '' : '<div class="banner info">القسم ده فاضي. استورد نسختك من تبويب «الكورسات ← بياناتك».</div>') +
      '<section class="section"><div class="section-head"><h2>مشاريعي (' + p.projects.length + ')</h2></div>' + projects + '</section>' +
      '<section class="section"><div class="section-head"><h2>شهاداتي (' + p.certificates.length + ')</h2></div>' + certificates + '</section>' +
      '<section class="section"><div class="section-head"><h2>مهاراتي (' + p.skills.length + ')</h2></div>' + skills + '</section>';
  }

  function notificationsOn() {
    return typeof window.Notification !== 'undefined' && window.Notification.permission === 'granted';
  }

  function navBar() {
    var tabs = [
      { key: 'today', label: 'النهاردة' },
      { key: 'items', label: 'المواعيد' },
      { key: 'plan', label: 'الخطة' },
      { key: 'courses', label: 'الكورسات' },
      { key: 'profile', label: 'ملفي' }
    ];
    return tabs.map(function (t) {
      return '<button class="' + (ui.tab === t.key ? 'active' : '') + '" data-action="tab" data-id="' + t.key + '">' + t.label + '</button>';
    }).join('');
  }

  function render() {
    var now = new Date();
    var app = document.getElementById('app');
    var nav = document.getElementById('nav');
    if (!app) return;

    var body = '';
    if (ui.tab === 'today') body = todayView(now);
    else if (ui.tab === 'items') body = itemsView(now);
    else if (ui.tab === 'plan') body = planView(now);
    else if (ui.tab === 'profile') body = profileView(now);
    else body = coursesView(now);

    app.innerHTML = body + (ui.toast ? '<div class="toast">' + esc(ui.toast) + '</div>' : '');
    if (nav) nav.innerHTML = navBar();
  }

  function toast(message) {
    ui.toast = message;
    render();
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { ui.toast = ''; render(); }, 2600);
  }

  function formValue(form, name) {
    var field = form.querySelector('[name="' + name + '"]');
    return field ? field.value : '';
  }

  function saveItem() {
    var form = document.getElementById('item-form');
    if (!form) return;
    var noDueBox = form.querySelector('[name="noDue"]');
    var noDue = !!(noDueBox && noDueBox.checked);
    var date = formValue(form, 'date');
    var time = formValue(form, 'time') || '23:59';
    var dueAt = new Date(date + 'T' + time);
    var raw = {
      title: formValue(form, 'title'),
      courseId: formValue(form, 'courseId'),
      type: formValue(form, 'type'),
      date: date,
      time: time,
      noDue: noDue,
      notes: formValue(form, 'notes')
    };
    var check = C.validateItem({
      title: raw.title,
      courseId: raw.courseId,
      type: raw.type,
      dueAt: noDue ? '' : (isNaN(dueAt.getTime()) ? '' : dueAt.toISOString()),
      noDue: noDue
    }, state.courses);
    if (!check.ok) { ui.errors = check.errors; ui.draft = raw; render(); return; }
    ui.errors = [];
    ui.draft = null;
    state.items.push({
      id: C.nextId(state.items, 'i'),
      title: raw.title.trim(),
      courseId: raw.courseId,
      type: raw.type,
      dueAt: noDue ? '' : dueAt.toISOString(),
      notes: raw.notes.trim(),
      done: false,
      doneAt: null,
      createdAt: new Date().toISOString()
    });
    ui.form = false;
    commit();
    toast('الموعد اتضاف');
  }

  function saveCourse() {
    var form = document.querySelector('#app form');
    if (!form) return;
    var name = formValue(form, 'courseName');
    var check = C.validateCourse({ name: name });
    if (!check.ok) { toast(check.errors[0]); return; }
    state.courses.push({ id: C.nextId(state.courses, 'c'), name: name.trim(), teacher: formValue(form, 'teacher').trim() });
    commit();
    toast('الكورس اتضاف');
  }

  function saveSettings() {
    var form = document.querySelector('#app form');
    if (!form) return;
    var start = parseInt(formValue(form, 'startHour'), 10);
    var end = parseInt(formValue(form, 'endHour'), 10);
    var session = parseInt(formValue(form, 'sessionMinutes'), 10);
    var horizon = parseInt(formValue(form, 'horizonDays'), 10);
    if (isNaN(start) || isNaN(end) || start < 0 || end > 24 || start >= end) { toast('وقت البداية لازم يكون قبل النهاية'); return; }
    state.settings.startHour = start;
    state.settings.endHour = end;
    if (!isNaN(session)) state.settings.sessionMinutes = Math.min(120, Math.max(20, session));
    if (!isNaN(horizon)) state.settings.horizonDays = Math.min(60, Math.max(1, horizon));
    commit();
    toast('الإعدادات اتحفظت');
  }

  function exportData() {
    var payload = JSON.stringify(state, null, 2);
    var blob = new Blob([payload], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'khatty-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast('النسخة نزلت');
  }

  function importData(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var next = C.migrateState(String(reader.result || ''));
      if (!next) { toast('الملف مش نسخة صحيحة'); return; }
      if (!window.confirm('هيتم استبدال البيانات الحالية بـ ' + C.plural(next.items.length, ['موعد', 'موعدين', 'مواعيد', 'موعد']) + ' و' + C.plural(next.courses.length, ['كورس', 'كورسين', 'كورسات', 'كورس']) + '. نكمل؟')) return;
      state = next;
      commit();
      toast('البيانات اتحملت');
    };
    reader.readAsText(file);
  }

  function askNotify() {
    if (typeof window.Notification === 'undefined') { toast('المتصفح ده مش بيدعم التنبيهات'); return; }
    if (window.Notification.permission === 'granted') { toast('التنبيهات شغالة بالفعل'); return; }
    window.Notification.requestPermission().then(function (permission) {
      if (permission === 'granted') { state.settings.reminders = true; commit(); toast('التنبيهات اتشغلت'); }
      else toast('من غير إذن التنبيهات مش هتشتغل');
    });
  }

  function checkReminders() {
    if (!state.settings.reminders || !notificationsOn()) return;
    var result = C.runReminders(state.items, new Date(), state.notified, function (reminder) {
      new window.Notification('خطّتي: ' + reminder.title, {
        body: reminder.text + ' · ' + C.formatDateTimeAr(reminder.dueAt)
      });
      return true;
    });
    if (result.sent.length) {
      state.notified = result.notified;
      persist(state);
    }
  }

  document.addEventListener('click', function (event) {
    var target = event.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');
    var id = target.getAttribute('data-id');

    if (action === 'noop') return;

    if (action === 'tab') {
      ui.tab = id;
      ui.errors = [];
      ui.draft = null;
      try { window.history.replaceState(null, '', '#' + id); } catch (err) { /* file:// */ }
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (action === 'open-form') {
      if (!state.courses.length) {
        ui.tab = 'courses';
        ui.form = false;
        ui.errors = [];
        ui.draft = null;
        try { window.history.replaceState(null, '', '#courses'); } catch (err) { /* file:// */ }
        render();
        toast('ضيف كورس الأول، وبعدين تقدر تضيف مواعيد');
        return;
      }
      if (ui.tab === 'items' && ui.form) {
        var openForm = document.getElementById('item-form');
        if (openForm) openForm.scrollIntoView({ block: 'start' });
        return;
      }
      ui.tab = 'items';
      ui.form = true;
      ui.errors = [];
      try { window.history.replaceState(null, '', '#items'); } catch (err) { /* file:// */ }
      render();
      return;
    }
    if (action === 'close-form') { ui.form = false; ui.errors = []; ui.draft = null; render(); return; }
    if (action === 'save-item') { saveItem(); return; }
    if (action === 'save-course') { saveCourse(); return; }
    if (action === 'save-settings') { saveSettings(); return; }
    if (action === 'toggle-done') {
      state.items = state.items.map(function (item) {
        if (item.id !== id) return item;
        var done = !item.done;
        return Object.assign({}, item, { done: done, doneAt: done ? new Date().toISOString() : null });
      });
      commit();
      return;
    }
    if (action === 'delete-item') {
      var item = state.items.filter(function (i) { return i.id === id; })[0];
      if (!item) return;
      if (!window.confirm('تحذف "' + item.title + '"؟')) return;
      state.items = state.items.filter(function (i) { return i.id !== id; });
      commit();
      toast('اتحذف');
      return;
    }
    if (action === 'delete-course') {
      var course = state.courses.filter(function (c) { return c.id === id; })[0];
      if (!course) return;
      var used = state.items.filter(function (i) { return i.courseId === id; }).length;
      if (!window.confirm(used ? 'الكورس ده عليه ' + C.plural(used, ['موعد', 'موعدين', 'مواعيد', 'موعد']) + '. تحذفه وتسيب المواعيد من غير كورس؟' : 'تحذف الكورس؟')) return;
      state.courses = state.courses.filter(function (c) { return c.id !== id; });
      if (ui.course === id) ui.course = 'all';
      commit();
      return;
    }
    if (action === 'filter') { ui.filter = id; render(); return; }
    if (action === 'load-sample') {
      state = C.sampleState(new Date());
      state.demo = true;
      commit();
      toast('دي بيانات تجريبية، امسحها في أي وقت');
      return;
    }
    if (action === 'clear-demo') {
      if (!window.confirm('هيتم مسح المواعيد التجريبية. نكمل؟')) return;
      state = C.stripSample(state);
      commit();
      toast('اتمسحت البيانات التجريبية');
      return;
    }
    if (action === 'export') { exportData(); return; }
    if (action === 'ask-notify') { askNotify(); return; }
    if (action === 'reset-sample') {
      if (!window.confirm('هيتم مسح كل بياناتك وترجع للبيانات التجريبية. متأكد؟')) return;
      state = C.sampleState(new Date());
      state.demo = true;
      commit();
      toast('رجعت البيانات التجريبية');
      return;
    }
  });

  document.addEventListener('change', function (event) {
    var target = event.target;
    if (target && target.id === 'import-input') { importData(target.files && target.files[0]); return; }
    if (target && target.getAttribute('data-action') === 'filter-course') {
      ui.course = target.value;
      render();
    }
  });

  window.addEventListener('hashchange', function () {
    var next = (window.location.hash || '').replace('#', '');
    if (TABS.indexOf(next) !== -1 && next !== ui.tab) {
      ui.tab = next;
      render();
    }
  });

  render();
  checkReminders();
  setInterval(function () { checkReminders(); }, 60000);
  setInterval(function () { if (ui.tab === 'today' || ui.tab === 'plan') render(); }, 60000);
})();
