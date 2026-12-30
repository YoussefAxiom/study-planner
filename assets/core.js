/* خطّتي — منطق التخطيط (بدون DOM) — يعمل في المتصفح وفي Node للاختبارات */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  if (root) { root.PlannerCore = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // رابط جاي من ملف مستورد ممكن يكون أي scheme، منها javascript: — و esc()
  // بتهرّب الحروف بس مابتحددش الـ scheme، فالمسموح هنا http و https بس.
  function safeHref(value) {
    var url = String(value == null ? '' : value).trim();
    return /^https?:\/\//i.test(url) ? url : '';
  }

  var MINUTE = 60 * 1000;
  var HOUR = 60 * MINUTE;
  var DAY = 24 * HOUR;

  var TYPES = ['exam', 'quiz', 'assignment', 'project', 'lecture', 'other'];
  var TYPE_LABELS = {
    exam: 'امتحان',
    quiz: 'كويز',
    assignment: 'واجب',
    project: 'مشروع',
    lecture: 'محاضرة',
    other: 'تاني'
  };
  var TYPE_WEIGHTS = { exam: 3, quiz: 2.5, assignment: 2, project: 1.6, lecture: 1.2, other: 1 };

  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function startOfDay(value) {
    var d = new Date(value);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function dayDiff(a, b) {
    return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / DAY);
  }

  function plural(n, forms) {
    if (n === 1) return forms[0];
    if (n === 2) return forms[1];
    if (n >= 3 && n <= 10) return n + ' ' + forms[2];
    return n + ' ' + forms[3];
  }

  function humanizeRemaining(ms) {
    var abs = Math.abs(ms);
    var late = ms < 0;
    var days = Math.floor(abs / DAY);
    var hours = Math.floor((abs % DAY) / HOUR);
    var minutes = Math.max(1, Math.floor((abs % HOUR) / MINUTE));
    var text;
    if (abs < HOUR) {
      text = plural(minutes, ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة']);
    } else if (abs < DAY) {
      text = plural(hours, ['ساعة', 'ساعتين', 'ساعات', 'ساعة']);
    } else if (days <= 10) {
      text = plural(days, ['يوم', 'يومين', 'أيام', 'يوم']);
    } else {
      text = days + ' يوم';
    }
    return (late ? 'فات ' : 'باقي ') + text;
  }

  function formatTime(value) {
    var d = new Date(value);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function formatDateAr(value, withYear) {
    var d = new Date(value);
    var out = WEEKDAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
    if (withYear !== false) out += ' ' + d.getFullYear();
    return out;
  }

  function formatDateTimeAr(value) {
    return formatDateAr(value) + ' · ' + formatTime(value);
  }

  function isDate(value) {
    return !isNaN(new Date(value).getTime());
  }

  function isDated(item) {
    return !!(item && item.dueAt) && isDate(item.dueAt);
  }

  function validateItem(input, courses) {
    var errors = [];
    if (!input) return { ok: false, errors: ['مفيش بيانات'] };
    var title = String(input.title == null ? '' : input.title).trim();
    if (title.length < 2) errors.push('اكتب اسم واضح للموعد');
    if (!input.courseId) errors.push('اختار الكورس');
    else if (courses && !courses.some(function (c) { return c.id === input.courseId; })) errors.push('الكورس مش موجود');
    if (!input.dueAt) {
      if (!input.noDue) errors.push('حدد التاريخ والوقت، أو علّم «من غير ميعاد»');
    } else if (!isDate(input.dueAt)) {
      errors.push('التاريخ أو الوقت مش صحيح');
    }
    if (TYPES.indexOf(input.type) === -1) errors.push('اختار نوع الموعد');
    return { ok: errors.length === 0, errors: errors };
  }

  function validateCourse(input) {
    var errors = [];
    var name = String((input && input.name) || '').trim();
    if (name.length < 2) errors.push('اكتب اسم الكورس');
    return { ok: errors.length === 0, errors: errors };
  }

  function priorityScore(item, now) {
    if (!item || item.done) return -1;
    if (!isDated(item)) return 0;
    var daysLeft = (new Date(item.dueAt).getTime() - now.getTime()) / DAY;
    var weight = TYPE_WEIGHTS[item.type] || 1;
    var d = Math.max(0.25, daysLeft);
    return weight * 100 / d;
  }

  function statusOf(item, now) {
    if (!item) return 'later';
    if (item.done) return 'done';
    if (!isDated(item)) return 'undated';
    var days = dayDiff(new Date(item.dueAt), now);
    if (days < 0) return 'overdue';
    if (days === 0) return 'today';
    if (days <= 3) return 'soon';
    return 'later';
  }

  function openItems(items) {
    return (items || []).filter(function (i) { return !i.done; });
  }

  function sortByDue(items) {
    return (items || []).slice().sort(function (a, b) {
      if (!isDated(a) && !isDated(b)) return 0;
      if (!isDated(a)) return 1;
      if (!isDated(b)) return -1;
      return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
    });
  }

  function overdue(items, now) {
    return sortByDue(openItems(items).filter(function (i) { return isDated(i) && dayDiff(new Date(i.dueAt), now) < 0; }));
  }

  function dueToday(items, now) {
    return sortByDue(openItems(items).filter(function (i) { return isDated(i) && dayDiff(new Date(i.dueAt), now) === 0; }));
  }

  function upcoming(items, now, days) {
    var limit = days == null ? 7 : days;
    return sortByDue(openItems(items).filter(function (i) {
      if (!isDated(i)) return false;
      var d = dayDiff(new Date(i.dueAt), now);
      return d > 0 && d <= limit;
    }));
  }

  function undated(items) {
    return openItems(items).filter(function (i) { return !isDated(i); });
  }

  function nextItem(items, now) {
    var open = openItems(items).filter(function (i) { return isDated(i) && new Date(i.dueAt).getTime() >= now.getTime(); });
    return sortByDue(open)[0] || null;
  }

  function computeStats(items, now) {
    var open = openItems(items);
    return {
      total: (items || []).length,
      open: open.length,
      done: (items || []).length - open.length,
      overdue: overdue(items, now).length,
      today: dueToday(items, now).length,
      undated: undated(items).length,
      next: nextItem(items, now)
    };
  }

  function durationLabel(minutes) {
    if (minutes < 60) return plural(minutes, ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة']);
    var hours = Math.round(minutes / 60 * 10) / 10;
    if (hours === 1) return 'ساعة واحدة';
    if (hours === 2) return 'ساعتين';
    if (hours % 1 === 0 && hours <= 10) return hours + ' ساعات';
    return hours + ' ساعة';
  }

  function actionFor(item, now) {
    var days = dayDiff(new Date(item.dueAt), now);
    switch (item.type) {
      case 'exam': return days <= 1 ? 'مراجعة أخيرة' : 'مراجعة للامتحان';
      case 'quiz': return 'تحضير للكويز';
      case 'assignment': return 'شغل على الواجب';
      case 'project': return 'تنفيذ المشروع';
      case 'lecture': return 'مراجعة المحاضرة';
      default: return 'شغل على الموعد';
    }
  }

  // عتبات التنبيه: مرتبة تصاعديًا، وبنختار أقرب عتبة اتحطيت (الأصغر اللي المتبقي بيدخلها)
  var REMINDER_STEPS = [
    { key: 'now', at: 0 },
    { key: 'h1', at: HOUR },
    { key: 'h6', at: 6 * HOUR },
    { key: 'd1', at: 24 * HOUR }
  ];

  function reminderFor(item, now) {
    if (!item || item.done || !isDated(item)) return null;
    var ms = new Date(item.dueAt).getTime() - now.getTime();
    if (ms < -HOUR || ms > 24 * HOUR) return null;
    var step = null;
    for (var i = 0; i < REMINDER_STEPS.length; i++) {
      if (ms <= REMINDER_STEPS[i].at) { step = REMINDER_STEPS[i]; break; }
    }
    if (!step) return null;
    var text;
    if (step.key === 'now') text = ms < 0 ? 'فات ميعاده' : 'الميعاد جه';
    else text = humanizeRemaining(ms);
    return {
      itemId: item.id,
      title: item.title,
      key: item.id + ':' + step.key,
      step: step.key,
      text: text,
      dueAt: item.dueAt
    };
  }

  function dueReminders(items, now, notified) {
    var seen = notified || {};
    return (items || [])
      .map(function (i) { return reminderFor(i, now); })
      .filter(function (r) { return r && !seen[r.key]; });
  }

  function runReminders(items, now, notified, notify) {
    var next = Object.assign({}, notified || {});
    var due = dueReminders(items, now, next);
    var sent = [];
    due.forEach(function (r) {
      var ok = false;
      try { ok = notify(r) !== false; } catch (err) { ok = false; }
      if (ok) { next[r.key] = true; sent.push(r.key); }
    });
    return { notified: next, sent: sent, failed: due.length - sent.length };
  }

  function buildDailyPlan(items, now, options) {
    var opts = Object.assign({
      startHour: 16,
      endHour: 22,
      sessionMinutes: 50,
      breakMinutes: 10,
      maxSessions: 6,
      maxSessionsPerItem: 2,
      horizonDays: 14
    }, options || {});

    var pool = openItems(items)
      .filter(function (i) { return isDated(i) && dayDiff(new Date(i.dueAt), now) <= opts.horizonDays; })
      .map(function (i) { return { item: i, score: priorityScore(i, now) }; })
      .sort(function (a, b) {
        return b.score - a.score || new Date(a.item.dueAt).getTime() - new Date(b.item.dueAt).getTime();
      });

    var result = { blocks: [], totalMinutes: 0, unscheduled: 0, spareSlots: 0, windowClosed: false };
    if (!pool.length) { result.unscheduled = 0; return result; }

    var end = new Date(now);
    end.setHours(opts.endHour, 0, 0, 0);

    var cursor = new Date(now);
    cursor.setHours(opts.startHour, 0, 0, 0);
    if (cursor.getTime() < now.getTime()) {
      cursor = new Date(now.getTime());
      cursor.setSeconds(0, 0);
      var over = cursor.getMinutes() % 15;
      if (over) cursor.setMinutes(cursor.getMinutes() + (15 - over));
    }
    if (cursor.getTime() >= end.getTime()) {
      result.windowClosed = true;
      return result;
    }

    var slots = [];
    while (slots.length < opts.maxSessions) {
      var s = new Date(cursor.getTime());
      var e = new Date(cursor.getTime() + opts.sessionMinutes * MINUTE);
      if (e.getTime() > end.getTime()) break;
      slots.push({ start: s, end: e });
      cursor = new Date(e.getTime() + opts.breakMinutes * MINUTE);
    }

    if (!slots.length) {
      // مفيش ولا جلسة بتدخل في الوقت الباقي من الشباك
      result.windowClosed = true;
      return result;
    }

    // بنلف على المواعيد بالترتيب، وبندّي كل موعد عدد جلسات محدود في اليوم الواحد.
    // من غير الحد ده، موعد واحد بس بياخد الشباك كله وبيطلع 6 جلسات متطابقة.
    var perItem = opts.maxSessionsPerItem == null ? 2 : Math.max(1, Math.floor(opts.maxSessionsPerItem));
    var rotation = [];
    for (var round = 0; round < perItem; round++) {
      pool.forEach(function (entry) { rotation.push(entry); });
    }

    var blocks = [];
    for (var idx = 0; idx < slots.length && idx < rotation.length; idx++) {
      var entry = rotation[idx];
      var slot = slots[idx];
      blocks.push({
        itemId: entry.item.id,
        title: entry.item.title,
        courseId: entry.item.courseId,
        type: entry.item.type,
        action: actionFor(entry.item, now),
        start: slot.start,
        end: slot.end,
        startLabel: formatTime(slot.start),
        endLabel: formatTime(slot.end)
      });
    }

    var touched = {};
    blocks.forEach(function (b) { touched[b.itemId] = true; });

    result.blocks = blocks;
    result.totalMinutes = blocks.length * opts.sessionMinutes;
    result.spareSlots = slots.length - blocks.length;
    result.unscheduled = pool.length - Object.keys(touched).length;
    return result;
  }

  function normalizeProfile(raw) {
    var profile = { projects: [], certificates: [], skills: [] };
    if (!raw || typeof raw !== 'object') return profile;
    profile.projects = (Array.isArray(raw.projects) ? raw.projects : [])
      .filter(function (p) { return p && p.name; })
      .map(function (p) {
        return {
          name: String(p.name),
          description: p.description ? String(p.description) : '',
          url: p.url ? String(p.url) : '',
          language: p.language ? String(p.language) : '',
          updatedAt: isDate(p.updatedAt) ? new Date(p.updatedAt).toISOString() : ''
        };
      })
      .sort(function (a, b) {
        if (!a.updatedAt && !b.updatedAt) return a.name.localeCompare(b.name);
        if (!a.updatedAt) return 1;
        if (!b.updatedAt) return -1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
    profile.certificates = (Array.isArray(raw.certificates) ? raw.certificates : [])
      .filter(function (c) { return c && c.name; })
      .map(function (c) {
        return {
          name: String(c.name),
          issuer: c.issuer ? String(c.issuer) : '',
          url: c.url ? String(c.url) : ''
        };
      });
    profile.skills = (Array.isArray(raw.skills) ? raw.skills : [])
      .map(function (sk) { return String(sk).trim(); })
      .filter(function (sk) { return sk.length > 0; });
    return profile;
  }

  function nextId(list, prefix) {
    var max = 0;
    (list || []).forEach(function (row) {
      var n = parseInt(String(row.id || '').replace(/[^0-9]/g, ''), 10);
      if (!isNaN(n) && n > max) max = n;
    });
    return (prefix || 'i') + (max + 1);
  }

  function defaultSettings() {
    return { startHour: 16, endHour: 22, sessionMinutes: 50, breakMinutes: 10, horizonDays: 14, reminders: true };
  }

  function createState() {
    return { version: 1, courses: [], items: [], profile: { projects: [], certificates: [], skills: [] }, settings: defaultSettings(), notified: {} };
  }

  function migrateState(raw) {
    var parsed = raw;
    if (typeof raw === 'string') {
      if (!raw.trim()) return null;
      try { parsed = JSON.parse(raw); } catch (err) { return null; }
    }
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.courses) || !Array.isArray(parsed.items)) return null;
    var state = createState();
    state.version = 1;
    state.courses = parsed.courses
      .filter(function (c) { return c && c.id && c.name; })
      .map(function (c) { return { id: String(c.id), name: String(c.name), teacher: c.teacher ? String(c.teacher) : '' }; });
    state.items = parsed.items
      .filter(function (i) { return i && i.id && i.title && (i.dueAt ? isDate(i.dueAt) : true); })
      .map(function (i) {
        return {
          id: String(i.id),
          title: String(i.title),
          courseId: String(i.courseId || ''),
          type: TYPES.indexOf(i.type) === -1 ? 'other' : i.type,
          dueAt: i.dueAt ? new Date(i.dueAt).toISOString() : '',
          notes: i.notes ? String(i.notes) : '',
          done: !!i.done,
          doneAt: i.doneAt || null,
          createdAt: i.createdAt || new Date(0).toISOString()
        };
      });
    state.profile = normalizeProfile(parsed.profile);
    state.settings = Object.assign(defaultSettings(), parsed.settings || {});
    state.notified = parsed.notified && typeof parsed.notified === 'object' ? parsed.notified : {};
    state.demo = !!parsed.demo;
    return state;
  }

  var DEMO_COURSES = ['برمجة الحاسب', 'التفاضل والتكامل', 'فيزياء'];
  var DEMO_TITLES = [
    'واجب البرمجة 3 (arrays)',
    'كويز التفاضل',
    'امتحان الفيزياء النهائي',
    'تسليم مشروع البرمجة',
    'مراجعة محاضرة 6'
  ];

  function isSampleState(state) {
    if (!state || !Array.isArray(state.courses) || !Array.isArray(state.items)) return false;
    if (state.courses.length !== DEMO_COURSES.length) return false;
    var names = state.courses.map(function (c) { return c.name; });
    if (!DEMO_COURSES.every(function (n) { return names.indexOf(n) !== -1; })) return false;
    if (state.items.length < DEMO_TITLES.length) return false;
    return DEMO_TITLES.every(function (t) {
      return state.items.some(function (i) { return i.title === t; });
    });
  }

  function stripSample(state) {
    var next = createState();
    next.settings = Object.assign(defaultSettings(), (state && state.settings) || {});
    next.notified = (state && state.notified) || {};
    var items = ((state && state.items) || []).filter(function (i) { return DEMO_TITLES.indexOf(i.title) === -1; });
    var usedCourseIds = items.map(function (i) { return i.courseId; });
    next.items = items;
    next.courses = ((state && state.courses) || []).filter(function (c) {
      if (DEMO_COURSES.indexOf(c.name) === -1) return true;
      return usedCourseIds.indexOf(c.id) !== -1;
    });
    next.demo = false;
    return next;
  }

  function sampleState(now) {
    var base = now ? new Date(now.getTime()) : new Date();
    function at(days, hour, minute) {
      var d = new Date(base.getTime());
      d.setDate(d.getDate() + days);
      d.setHours(hour, minute || 0, 0, 0);
      return d.toISOString();
    }
    var state = createState();
    state.courses = [
      { id: 'c1', name: 'برمجة الحاسب', teacher: 'د. مجدي' },
      { id: 'c2', name: 'التفاضل والتكامل', teacher: 'د. سعيد' },
      { id: 'c3', name: 'فيزياء', teacher: 'د. حسن' }
    ];
    state.items = [
      { id: 'i1', title: 'واجب البرمجة 3 (arrays)', courseId: 'c1', type: 'assignment', dueAt: at(-1, 23, 59), notes: 'سلمه على Moodle', done: false, doneAt: null, createdAt: at(-5, 12, 0) },
      { id: 'i2', title: 'كويز التفاضل', courseId: 'c2', type: 'quiz', dueAt: at(0, 21, 0), notes: 'محاولة واحدة', done: false, doneAt: null, createdAt: at(-3, 12, 0) },
      { id: 'i3', title: 'امتحان الفيزياء النهائي', courseId: 'c3', type: 'exam', dueAt: at(4, 9, 0), notes: 'قاعة 214', done: false, doneAt: null, createdAt: at(-7, 12, 0) },
      { id: 'i4', title: 'تسليم مشروع البرمجة', courseId: 'c1', type: 'project', dueAt: at(2, 18, 0), notes: 'ريبو + README', done: false, doneAt: null, createdAt: at(-6, 12, 0) },
      { id: 'i5', title: 'مراجعة محاضرة 6', courseId: 'c2', type: 'lecture', dueAt: at(1, 20, 0), notes: '', done: false, doneAt: null, createdAt: at(-1, 12, 0) }
    ];
    return state;
  }

  return {
    MINUTE: MINUTE,
    HOUR: HOUR,
    DAY: DAY,
    TYPES: TYPES,
    TYPE_LABELS: TYPE_LABELS,
    TYPE_WEIGHTS: TYPE_WEIGHTS,
    MONTHS: MONTHS,
    WEEKDAYS: WEEKDAYS,
    pad: pad,
    startOfDay: startOfDay,
    dayDiff: dayDiff,
    plural: plural,
    humanizeRemaining: humanizeRemaining,
    formatTime: formatTime,
    formatDateAr: formatDateAr,
    formatDateTimeAr: formatDateTimeAr,
    isDate: isDate,
    isDated: isDated,
    undated: undated,
    validateItem: validateItem,
    validateCourse: validateCourse,
    priorityScore: priorityScore,
    statusOf: statusOf,
    openItems: openItems,
    sortByDue: sortByDue,
    overdue: overdue,
    dueToday: dueToday,
    upcoming: upcoming,
    nextItem: nextItem,
    computeStats: computeStats,
    actionFor: actionFor,
    durationLabel: durationLabel,
    buildDailyPlan: buildDailyPlan,
    REMINDER_STEPS: REMINDER_STEPS,
    reminderFor: reminderFor,
    dueReminders: dueReminders,
    runReminders: runReminders,
    safeHref: safeHref,
    nextId: nextId,
    normalizeProfile: normalizeProfile,
    defaultSettings: defaultSettings,
    createState: createState,
    migrateState: migrateState,
    sampleState: sampleState,
    isSampleState: isSampleState,
    stripSample: stripSample,
    DEMO_TITLES: DEMO_TITLES
  };
});
