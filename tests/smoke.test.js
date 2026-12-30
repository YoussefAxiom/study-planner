'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));

test('الصفحة عربية و RTL', () => {
  const html = read('index.html');
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /خطّتي/);
});

test('كل ملف بتستخدمه الصفحة موجود', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((href) => !href.startsWith('http') && !href.startsWith('#'));
  assert.ok(refs.length >= 4);
  refs.forEach((ref) => assert.ok(exists(ref), 'ناقص: ' + ref));
});

test('الصفحة مابتحملش أي حاجة من الإنترنت', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /https?:\/\//);
});

test('المانيفست JSON صحيح', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.dir, 'rtl');
  assert.equal(manifest.lang, 'ar');
});

test('README و STATUS و CI موجودين', () => {
  assert.ok(exists('README.md'));
  assert.ok(exists('STATUS.md'));
  assert.ok(exists('.github/workflows/ci.yml'));
  assert.match(read('.github/workflows/ci.yml'), /npm test/);
});

test('ملف المنطق بيحمل صح من غير المتصفح', () => {
  const core = require('../assets/core.js');
  assert.equal(typeof core.buildDailyPlan, 'function');
  assert.equal(typeof core.migrateState, 'function');
});

test('مفيش استدعاء localStorage في منطق التخطيط', () => {
  assert.doesNotMatch(read('assets/core.js'), /localStorage/);
});

test('الفتحة الأولى مبتزرعش بيانات تجريبية', () => {
  const app = read('assets/app.js');
  assert.doesNotMatch(app, /var fresh = C\.sampleState/);
  assert.match(app, /var fresh = C\.createState\(\)/);
});

test('الـservice worker موجود ومسجّل وكل ملفاته موجودة فعلًا', () => {
  const html = read('index.html');
  assert.match(html, /navigator\.serviceWorker\.register\('sw\.js'\)/);

  const sw = read('sw.js');
  assert.match(sw, /addEventListener\('install'/);
  assert.match(sw, /addEventListener\('fetch'/);
  assert.match(sw, /var CACHE = 'khatty-v\d+'/);

  const shell = [...sw.matchAll(/'(\.[^']*)'/g)].map((m) => m[1]).filter((e) => e.startsWith('./'));
  assert.ok(shell.length >= 6);
  shell.forEach((entry) => {
    const target = entry.replace(/^\.\//, '') || 'index.html';
    assert.ok(exists(target), 'الـservice worker بيخزّن ملف مش موجود: ' + entry);
  });
});
