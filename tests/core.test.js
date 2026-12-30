'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../assets/core.js');

// الثلاثاء 29 ديسمبر 2026
const NOW = new Date(2026, 11, 29, 18, 0, 0);
const MORNING = new Date(2026, 11, 29, 9, 0, 0);

function at(now, days, hour, minute) {
  const d = new Date(now.getTime());
  d.setDate(d.getDate() + days);
  d.setHours(hour == null ? 12 : hour, minute || 0, 0, 0);
  return d.toISOString();
}

function item(overrides) {
  return Object.assign({
    id: 'i1',
    title: 'واجب',
    courseId: 'c1',
    type: 'assignment',
    dueAt: at(NOW, 3, 23, 59),
    notes: '',
    done: false,
    doneAt: null,
    createdAt: at(NOW, -1, 12, 0)
  }, overrides || {});
}

const COURSES = [{ id: 'c1', name: 'برمجة' }, { id: 'c2', name: 'تفاضل' }];

test('validateItem يرفض البيانات الناقصة ويقبل الصح', () => {
  assert.equal(C.validateItem(item(), COURSES).ok, true);

  const bad = C.validateItem({ title: '', courseId: '', type: 'nope', dueAt: 'مش تاريخ' }, COURSES);
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length, 4);
});

test('validateItem يرفض كورس مش موجود', () => {
  const res = C.validateItem(item({ courseId: 'c9' }), COURSES);
  assert.equal(res.ok, false);
  assert.ok(res.errors.includes('الكورس مش موجود'));
});

test('الامتحان أهم من الواجب لما الميعاد واحد', () => {
  const exam = item({ id: 'i1', type: 'exam' });
  const assignment = item({ id: 'i2', type: 'assignment' });
  assert.ok(C.priorityScore(exam, NOW) > C.priorityScore(assignment, NOW));
});

test('الموعد المتأخر أعلى أولوية من القريب غير المتأخر', () => {
  const late = item({ id: 'i1', dueAt: at(NOW, -2, 12, 0) });
  const soon = item({ id: 'i2', dueAt: at(NOW, 1, 12, 0) });
  assert.ok(C.priorityScore(late, NOW) > C.priorityScore(soon, NOW));
});

test('الموعد المخلص أولويته أقل من أي حاجة مفتوحة', () => {
  assert.equal(C.priorityScore(item({ done: true }), NOW), -1);
});

test('statusOf يفرق بين متأخر / النهاردة / قريب / بعدين / مخلص', () => {
  assert.equal(C.statusOf(item({ dueAt: at(NOW, -1, 10) }), NOW), 'overdue');
  assert.equal(C.statusOf(item({ dueAt: at(NOW, 0, 23) }), NOW), 'today');
  assert.equal(C.statusOf(item({ dueAt: at(NOW, 2, 10) }), NOW), 'soon');
  assert.equal(C.statusOf(item({ dueAt: at(NOW, 9, 10) }), NOW), 'later');
  assert.equal(C.statusOf(item({ done: true }), NOW), 'done');
});

test('dueToday و upcoming و overdue بيفلتروا صح', () => {
  const items = [
    item({ id: 'a', dueAt: at(NOW, -1, 9) }),
    item({ id: 'b', dueAt: at(NOW, 0, 21) }),
    item({ id: 'c', dueAt: at(NOW, 2, 9) }),
    item({ id: 'd', dueAt: at(NOW, 12, 9) }),
    item({ id: 'e', dueAt: at(NOW, 0, 8), done: true })
  ];
  assert.deepEqual(C.overdue(items, NOW).map(i => i.id), ['a']);
  assert.deepEqual(C.dueToday(items, NOW).map(i => i.id), ['b']);
  assert.deepEqual(C.upcoming(items, NOW, 3).map(i => i.id), ['c']);
  assert.deepEqual(C.sortByDue(items).map(i => i.id), ['a', 'e', 'b', 'c', 'd']);
});

test('الخطة اليومية بتملا الشباك الزمني وتلف على المواعيد', () => {
  const items = [
    item({ id: 'i1', type: 'exam', dueAt: at(MORNING, 4, 9) }),
    item({ id: 'i2', type: 'assignment', dueAt: at(MORNING, 1, 23) })
  ];
  const plan = C.buildDailyPlan(items, MORNING, { startHour: 16, endHour: 22, sessionMinutes: 50, breakMinutes: 10 });
  assert.equal(plan.blocks.length, 4);
  assert.equal(plan.blocks[0].startLabel, '16:00');
  assert.equal(plan.blocks[0].endLabel, '16:50');
  assert.equal(plan.blocks[1].startLabel, '17:00');
  assert.equal(plan.totalMinutes, 200);
  assert.equal(plan.blocks[0].itemId, plan.blocks[2].itemId);
  assert.notEqual(plan.blocks[0].itemId, plan.blocks[1].itemId);
  assert.equal(plan.spareSlots, 2);
});

test('موعد واحد ماياخدش الشباك كله', () => {
  const plan = C.buildDailyPlan([item({ dueAt: at(MORNING, 0, 23) })], MORNING, { startHour: 16, endHour: 22 });
  assert.equal(plan.blocks.length, 2);
  assert.equal(plan.blocks[0].itemId, plan.blocks[1].itemId);
  assert.equal(plan.unscheduled, 0);
  assert.equal(plan.spareSlots, 4);
});

test('عدد الجلسات لكل موعد قابل للتعديل', () => {
  const items = [item({ id: 'i1' }), item({ id: 'i2' })];
  const plan = C.buildDailyPlan(items, MORNING, { startHour: 16, endHour: 22, maxSessionsPerItem: 3 });
  assert.equal(plan.blocks.length, 6);
  assert.equal(plan.spareSlots, 0);
});

test('مواعيد أكتر من الشباك: اللي ماوصلوش جلسة بيتحسبوا', () => {
  const items = [];
  for (let k = 1; k <= 7; k++) items.push(item({ id: 'i' + k, dueAt: at(MORNING, 1, 12) }));
  const plan = C.buildDailyPlan(items, MORNING, { startHour: 16, endHour: 22, maxSessionsPerItem: 1 });
  assert.equal(plan.blocks.length, 6);
  assert.equal(plan.unscheduled, 1);
  assert.equal(plan.spareSlots, 0);
});

test('الخطة بتبدأ من الوقت الحالي لو الشباك بدأ قبله', () => {
  const plan = C.buildDailyPlan([item({ dueAt: at(NOW, 1, 9) })], NOW, { startHour: 16, endHour: 22 });
  assert.equal(plan.blocks[0].startLabel, '18:00');
});

test('الخطة بتقفل لما يكون الوقت عدى آخر الشباك', () => {
  const late = new Date(2026, 11, 29, 23, 30, 0);
  const plan = C.buildDailyPlan([item({ dueAt: at(late, 1, 9) })], late, { startHour: 16, endHour: 22 });
  assert.equal(plan.blocks.length, 0);
  assert.equal(plan.windowClosed, true);
});

test('الشباك بيتقفل لو الوقت الباقي مش كفاية لجلسة', () => {
  const late = new Date(2026, 11, 29, 21, 30, 0);
  const plan = C.buildDailyPlan([item({ dueAt: at(late, 1, 9) })], late, { startHour: 16, endHour: 22, sessionMinutes: 50 });
  assert.equal(plan.blocks.length, 0);
  assert.equal(plan.windowClosed, true);
});

test('الخطة فاضية لو مفيش مواعيد مفتوحة', () => {
  const plan = C.buildDailyPlan([item({ done: true })], MORNING, {});
  assert.equal(plan.blocks.length, 0);
  assert.equal(plan.unscheduled, 0);
});

test('الخطة بتستبعد المواعيد البعيدة عن الأفق', () => {
  const plan = C.buildDailyPlan([item({ dueAt: at(MORNING, 40, 9) })], MORNING, { horizonDays: 14 });
  assert.equal(plan.blocks.length, 0);
});

test('humanizeRemaining بتكتب عربي مفهوم', () => {
  assert.equal(C.humanizeRemaining(3 * C.DAY), 'باقي 3 أيام');
  assert.equal(C.humanizeRemaining(2 * C.HOUR), 'باقي ساعتين');
  assert.equal(C.humanizeRemaining(45 * C.MINUTE), 'باقي 45 دقيقة');
  assert.equal(C.humanizeRemaining(-1 * C.DAY), 'فات يوم');
  assert.equal(C.humanizeRemaining(1 * C.DAY), 'باقي يوم');
});

test('تنسيق التاريخ عربي وثابت', () => {
  assert.equal(C.formatDateAr(new Date(2026, 11, 29, 10, 0, 0)), 'الثلاثاء 29 ديسمبر 2026');
  assert.equal(C.formatTime(new Date(2026, 11, 29, 9, 5, 0)), '09:05');
});

test('computeStats بيعد صح', () => {
  const items = [
    item({ id: 'a', dueAt: at(NOW, -1, 9) }),
    item({ id: 'b', dueAt: at(NOW, 0, 21) }),
    item({ id: 'c', done: true, dueAt: at(NOW, 5, 9) })
  ];
  const stats = C.computeStats(items, NOW);
  assert.equal(stats.total, 3);
  assert.equal(stats.open, 2);
  assert.equal(stats.done, 1);
  assert.equal(stats.overdue, 1);
  assert.equal(stats.today, 1);
  assert.equal(stats.next.id, 'b');
});

test('migrateState بيرجع null للمدخلات الغلط وبيصلح الناقص', () => {
  assert.equal(C.migrateState(null), null);
  assert.equal(C.migrateState(''), null);
  assert.equal(C.migrateState('{'), null);
  assert.equal(C.migrateState({ courses: 'x', items: [] }), null);

  const state = C.migrateState(JSON.stringify({
    courses: [{ id: 'c1', name: 'برمجة' }],
    items: [{ id: 'i1', title: 'واجب', courseId: 'c1', type: 'weird', dueAt: at(NOW, 2, 9) }]
  }));
  assert.equal(state.items.length, 1);
  assert.equal(state.items[0].type, 'other');
  assert.equal(state.settings.startHour, 16);
  assert.deepEqual(state.notified, {});
});

test('البيانات التجريبية سليمة وكل مواعيدها على كورسات موجودة', () => {
  const sample = C.sampleState(NOW);
  assert.ok(sample.courses.length >= 3);
  assert.ok(sample.items.length >= 4);
  sample.items.forEach((row) => {
    assert.equal(C.validateItem(row, sample.courses).ok, true, row.title);
  });
});

test('nextId بيكمل من آخر رقم', () => {
  assert.equal(C.nextId([], 'i'), 'i1');
  assert.equal(C.nextId([{ id: 'i1' }, { id: 'i7' }], 'i'), 'i8');
});

test('durationLabel بتكتب المدة بالعربي الصح', () => {
  assert.equal(C.durationLabel(45), '45 دقيقة');
  assert.equal(C.durationLabel(60), 'ساعة واحدة');
  assert.equal(C.durationLabel(120), 'ساعتين');
  assert.equal(C.durationLabel(240), '4 ساعات');
  assert.equal(C.durationLabel(102), '1.7 ساعة');
});

test('نص الجلسة للامتحان مكتوب صح', () => {
  assert.equal(C.actionFor(item({ type: 'exam', dueAt: at(NOW, 5, 9) }), NOW), 'مراجعة للامتحان');
});

test('الحالة الجديدة بتبدأ فاضية من غير أي بيانات تجريبية', () => {
  const fresh = C.createState();
  assert.deepEqual(fresh.courses, []);
  assert.deepEqual(fresh.items, []);
  assert.equal(C.isSampleState(fresh), false);
});

test('بيانات النسخة التجريبية بتتعرف وبتتشال من غير ما تلمس بيانات المستخدم', () => {
  const sample = C.sampleState(NOW);
  assert.equal(C.isSampleState(sample), true);

  sample.items.push({ id: 'i99', title: 'واجب الكالكولس بتاعي', courseId: 'c1', type: 'assignment', dueAt: at(NOW, 3, 12), notes: '', done: false, doneAt: null, createdAt: at(NOW, 0, 9) });
  assert.equal(C.isSampleState(sample), true);

  const cleaned = C.stripSample(sample);
  assert.equal(cleaned.demo, false);
  assert.deepEqual(cleaned.items.map(i => i.title), ['واجب الكالكولس بتاعي']);
  assert.deepEqual(cleaned.courses.map(c => c.name), ['برمجة الحاسب']);
});

test('لو المستخدم غيّر البيانات التجريبية مبقاش يتعرف عليها', () => {
  const sample = C.sampleState(NOW);
  sample.courses = [{ id: 'c1', name: 'كورسي' }];
  sample.items = [];
  assert.equal(C.isSampleState(sample), false);
});

test('بروفايل المستخدم بيتنضف وبيترتب بتاريخ آخر تحديث', () => {
  const profile = C.normalizeProfile({
    projects: [
      { name: 'old', updatedAt: '2026-12-01T10:00:00Z' },
      { name: 'new', updatedAt: '2026-12-29T10:00:00Z', language: 'Python' },
      { name: '', updatedAt: '2026-12-29T10:00:00Z' }
    ],
    certificates: [{ name: 'HackerRank SQL (Basic)', issuer: 'HackerRank', url: 'https://example.com/c' }, {}],
    skills: ['C++', '  ', 'Python']
  });
  assert.deepEqual(profile.projects.map(p => p.name), ['new', 'old']);
  assert.equal(profile.projects[0].language, 'Python');
  assert.equal(profile.certificates.length, 1);
  assert.deepEqual(profile.skills, ['C++', 'Python']);
});

test('البروفايل بيتحفظ ويرجع مع الاستيراد', () => {
  const state = C.createState();
  state.profile = { projects: [{ name: 'study-planner', url: 'https://github.com/YoussefAxiom/study-planner', updatedAt: '2026-12-29T19:11:03Z' }], certificates: [], skills: ['HTML'] };
  const back = C.migrateState(JSON.stringify(state));
  assert.equal(back.profile.projects[0].name, 'study-planner');
  assert.deepEqual(back.profile.skills, ['HTML']);
});

test('العناصر من غير ميعاد بتتقبل وبتتعرض من غير تاريخ', () => {
  const undated = { title: 'Answer Sheet', courseId: 'c1', type: 'assignment', dueAt: '', noDue: true };
  assert.equal(C.validateItem(undated, COURSES).ok, true);

  const missing = { title: 'Answer Sheet', courseId: 'c1', type: 'assignment', dueAt: '' };
  assert.equal(C.validateItem(missing, COURSES).ok, false);

  const row = item({ id: 'u1', dueAt: '' });
  assert.equal(C.isDated(row), false);
  assert.equal(C.statusOf(row, NOW), 'undated');
  assert.equal(C.overdue([row], NOW).length, 0);
  assert.equal(C.dueToday([row], NOW).length, 0);
  assert.equal(C.undated([row]).length, 1);
});

test('المواعيد من غير تاريخ مبتدخلش خطة اليوم وبتيجي آخر الترتيب', () => {
  const dated = item({ id: 'd1', dueAt: at(NOW, 1, 9) });
  const noDate = item({ id: 'u1', dueAt: '' });
  const plan = C.buildDailyPlan([dated, noDate], MORNING, {});
  assert.equal(plan.blocks.some(b => b.itemId === 'u1'), false);
  assert.deepEqual(C.sortByDue([noDate, dated]).map(i => i.id), ['d1', 'u1']);
  assert.equal(C.computeStats([dated, noDate], NOW).undated, 1);
});

test('عنصر من غير تاريخ بيفضل موجود بعد الاستيراد', () => {
  const state = C.createState();
  state.items = [{ id: 'u1', title: 'Sheet Answer', courseId: 'c1', type: 'assignment', dueAt: '', notes: '', done: false }];
  const back = C.migrateState(JSON.stringify(state));
  assert.equal(back.items.length, 1);
  assert.equal(back.items[0].dueAt, '');
});

test('تنبيه واحد بس لأقرب عتبة، والتسمية بالمتبقي الحقيقي', () => {
  const inHourAndHalf = item({ id: 'a', dueAt: new Date(NOW.getTime() + 1.5 * C.HOUR).toISOString() });
  const due = C.dueReminders([inHourAndHalf], NOW, {});
  assert.equal(due.length, 1);
  assert.equal(due[0].step, 'h6');
  assert.equal(due[0].text, 'باقي ساعة');

  const in20h = item({ id: 'b', dueAt: new Date(NOW.getTime() + 20 * C.HOUR).toISOString() });
  const due20 = C.dueReminders([in20h], NOW, {});
  assert.equal(due20.length, 1);
  assert.equal(due20[0].step, 'd1');
  assert.equal(due20[0].text, 'باقي 20 ساعة');

  const in30m = item({ id: 'c', dueAt: new Date(NOW.getTime() + 30 * C.MINUTE).toISOString() });
  assert.equal(C.dueReminders([in30m], NOW, {})[0].step, 'h1');
  assert.equal(C.dueReminders([in30m], NOW, {})[0].text, 'باقي 30 دقيقة');
});

test('التنبيه بييجي مرة واحدة وبيتقفل بعد كده', () => {
  const soon = item({ id: 'a', dueAt: new Date(NOW.getTime() + 2 * C.HOUR).toISOString() });
  assert.equal(C.dueReminders([soon], NOW, {}).length, 1);
  assert.equal(C.dueReminders([soon], NOW, { 'a:h6': true }).length, 0);
});

test('التنبيه مابيتسجلش لو العرض فشل، وبيتعاود تاني', () => {
  const soon = item({ id: 'a', dueAt: new Date(NOW.getTime() + 2 * C.HOUR).toISOString() });
  const failed = C.runReminders([soon], NOW, {}, function () { throw new Error('المتصفح رفض'); });
  assert.equal(failed.sent.length, 0);
  assert.equal(failed.failed, 1);
  assert.deepEqual(failed.notified, {});

  const ok = C.runReminders([soon], NOW, failed.notified, function () { return true; });
  assert.equal(ok.sent.length, 1);
  assert.equal(ok.notified['a:h6'], true);
});

test('مفيش تنبيه لعنصر متأخر أكتر من ساعة أو بعيد أو مخلص أو من غير تاريخ', () => {
  const old = item({ id: 'a', dueAt: new Date(NOW.getTime() - 3 * C.HOUR).toISOString() });
  const far = item({ id: 'b', dueAt: new Date(NOW.getTime() + 30 * C.HOUR).toISOString() });
  const done = item({ id: 'c', dueAt: new Date(NOW.getTime() + C.HOUR).toISOString(), done: true });
  const noDate = item({ id: 'd', dueAt: '' });
  assert.equal(C.dueReminders([old, far, done, noDate], NOW, {}).length, 0);

  const justLate = item({ id: 'e', dueAt: new Date(NOW.getTime() - 30 * C.MINUTE).toISOString() });
  const late = C.dueReminders([justLate], NOW, {});
  assert.equal(late.length, 1);
  assert.equal(late[0].text, 'فات ميعاده');
});

test('safeHref يرفض أي رابط مش http(s) — اللي جاي من ملف مستورد', () => {
  // السكيمات اللي المفروض تترفض كلها
  assert.equal(C.safeHref('javascript:alert(1)'), '');
  assert.equal(C.safeHref('JavaScript:alert(1)'), '');
  assert.equal(C.safeHref('  javascript:alert(1)  '), '');
  assert.equal(C.safeHref('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='), '');
  assert.equal(C.safeHref('vbscript:msgbox(1)'), '');
  assert.equal(C.safeHref('file:///etc/passwd'), '');
  assert.equal(C.safeHref('example.com'), '');
  assert.equal(C.safeHref('//example.com'), '');
  assert.equal(C.safeHref(''), '');
  assert.equal(C.safeHref(null), '');
  assert.equal(C.safeHref(undefined), '');

  // والمسموح
  assert.equal(C.safeHref('https://example.com/x'), 'https://example.com/x');
  assert.equal(C.safeHref('http://example.com'), 'http://example.com');
  assert.equal(C.safeHref('HTTPS://Example.com'), 'HTTPS://Example.com');
  assert.equal(C.safeHref(' https://example.com/x '), 'https://example.com/x');
});
