import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES, COLORS, EMOJIS, SCHEMA_VERSION, addDays, bestStreak,
  currentStreak, dateToOrdinal, isValidDateString, localDateString,
  ordinalToDate, rateWindow, startOfWeek, twelveWeekActivity, validateData,
  weeklyProgressIntensity
} from '../domain.js';
import { parseImportText, readStoredData, STORAGE_KEY } from '../storage.js';

function habit(overrides = {}) {
  return {
    id: 'habit-a', name: 'Read', icon: EMOJIS[0], color: COLORS[0],
    category: CATEGORIES[4], targetDays: 7, notes: '', createdAt: '2024-01-01',
    completions: [], reminderEnabled: false, reminderTime: '09:00', ...overrides
  };
}

function data(habits = [habit()], remindersFired = {}) {
  return { schemaVersion: SCHEMA_VERSION, habits, remindersFired };
}

test('local date arithmetic crosses month and year boundaries', () => {
  assert.equal(addDays('2023-12-31', 1), '2024-01-01');
  assert.equal(addDays('2024-01-01', -1), '2023-12-31');
  assert.equal(addDays('2024-04-30', 1), '2024-05-01');
  assert.equal(startOfWeek('2024-01-01'), '2023-12-31');
});

test('date validation and arithmetic include leap day', () => {
  assert.equal(isValidDateString('2024-02-29'), true);
  assert.equal(isValidDateString('2023-02-29'), false);
  assert.equal(isValidDateString('2024-13-01'), false);
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2024-02-29', 1), '2024-03-01');
  assert.equal(ordinalToDate(dateToOrdinal('2000-02-29')), '2000-02-29');
});

test('local date formatting and day arithmetic remain stable across DST transitions', () => {
  const previousTZ = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    assert.equal(localDateString(new Date(2024, 2, 10, 0, 15)), '2024-03-10');
    assert.equal(addDays('2024-03-09', 1), '2024-03-10');
    assert.equal(addDays('2024-03-10', 1), '2024-03-11');
    assert.equal(addDays('2024-11-03', 1), '2024-11-04');
  } finally {
    if (previousTZ === undefined) delete process.env.TZ;
    else process.env.TZ = previousTZ;
  }
});

test('daily current streak lets an unfinished today sit above the run', () => {
  const today = '2024-04-10';
  const item = habit({ completions: ['2024-04-07', '2024-04-08', '2024-04-09'] });
  assert.equal(currentStreak(item, today), 3);
  item.completions.push(today);
  assert.equal(currentStreak(item, today), 4);
  item.completions = ['2024-04-08'];
  assert.equal(currentStreak(item, today), 0);
});

test('daily longest streak counts every historical consecutive run', () => {
  const item = habit({ completions: ['2024-01-01', '2024-01-02', '2024-01-04', '2024-01-05', '2024-01-06', '2024-12-31'] });
  assert.equal(bestStreak(item, '2024-12-30'), 3);
});

test('weekly streaks use Sunday to Saturday and ignore an unfinished current week', () => {
  const item = habit({ targetDays: 3, completions: [
    '2024-03-03', '2024-03-04', '2024-03-05',
    '2024-03-10', '2024-03-11', '2024-03-12',
    '2024-03-18'
  ] });
  assert.equal(startOfWeek('2024-03-17'), '2024-03-17');
  assert.equal(currentStreak(item, '2024-03-19'), 2);
  assert.equal(bestStreak(item, '2024-03-19'), 2);
  item.completions.push('2024-03-19', '2024-03-20');
  assert.equal(currentStreak(item, '2024-03-20'), 3);
});

test('weekly heatmap intensity reflects target progress', () => {
  const item = habit({ targetDays: 6, completions: ['2024-05-05', '2024-05-06'] });
  assert.equal(weeklyProgressIntensity(item, '2024-05-05'), 1);
  item.completions.push('2024-05-07', '2024-05-08');
  assert.equal(weeklyProgressIntensity(item, '2024-05-05'), 2);
  item.completions.push('2024-05-09', '2024-05-10');
  assert.equal(weeklyProgressIntensity(item, '2024-05-05'), 3);
  assert.equal(twelveWeekActivity(item, '2024-05-11').length, 12);
});

test('30-day rate uses age since the earlier creation or first completion', () => {
  const item = habit({ createdAt: '2024-01-01', completions: ['2024-01-03'] });
  const result = rateWindow(item, '2024-01-05');
  assert.equal(result.start, '2024-01-01');
  assert.equal(result.days, 5);
  assert.equal(result.expected, 5);
  assert.equal(result.rate, 20);
});

test('30-day rate caps at 100 percent and uses target-scaled expectations', () => {
  const item = habit({ targetDays: 3, createdAt: '2024-06-01', completions: ['2024-06-01', '2024-06-02', '2024-06-03'] });
  const result = rateWindow(item, '2024-06-03');
  assert.equal(result.expected, 9 / 7);
  assert.equal(result.rate, 100);
  const fullMonth = habit({ createdAt: '2020-01-01', completions: Array.from({ length: 30 }, (_, i) => addDays('2024-06-01', i)) });
  assert.equal(rateWindow(fullMonth, '2024-06-30').rate, 100);
});

test('import validation accepts a complete supported backup', () => {
  const input = JSON.stringify(data([habit({ completions: ['2024-01-02'] })]));
  const result = parseImportText(input, '2024-01-03');
  assert.equal(result.valid, true);
});

test('habit picker options cover every supported icon and color', () => {
  assert.equal(EMOJIS.length, 30);
  assert.equal(COLORS.length, 20);
  assert.equal(validateData(data([habit({ icon: EMOJIS[0], color: COLORS[0] })])).valid, true);
});

test('import validation rejects malformed JSON, wrong schema, duplicates and future dates', () => {
  assert.equal(parseImportText('{bad json', '2024-01-03').valid, false);
  assert.equal(validateData({ ...data(), schemaVersion: 99 }, '2024-01-03').valid, false);
  assert.equal(validateData(data([habit(), habit()]), '2024-01-03').valid, false);
  assert.equal(validateData(data([habit({ completions: ['2024-01-04'] })]), '2024-01-03').valid, false);
  assert.equal(validateData(data([habit({ completions: ['2024-02-30'] })]), '2024-03-01').valid, false);
});

test('import validation rejects invalid targets, reminders, categories and unknown IDs in history', () => {
  assert.equal(validateData(data([habit({ targetDays: 0 })]), '2024-01-03').valid, false);
  assert.equal(validateData(data([habit({ reminderEnabled: true, reminderTime: '25:90' })]), '2024-01-03').valid, false);
  assert.equal(validateData(data([habit({ category: 'Unknown' })]), '2024-01-03').valid, false);
  assert.equal(validateData(data([habit()], { 'missing-id': '2024-01-02' }), '2024-01-03').valid, false);
});

test('corrupted stored data is reported and left untouched', () => {
  const values = new Map([[STORAGE_KEY, '{not-json']]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const result = readStoredData(storage);
  assert.equal(result.status, 'corrupt');
  assert.equal(values.get(STORAGE_KEY), '{not-json');
});
