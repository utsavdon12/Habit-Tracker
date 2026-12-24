export const SCHEMA_VERSION = 1;
export const CATEGORIES = Object.freeze(['Health & Fitness', 'Learning', 'Productivity', 'Mindfulness', 'Other']);
export const EMOJIS = Object.freeze(['✦', '🏃', '📚', '🧘', '💧', '🌱', '✍️', '🎨', '🧹', '💤', '🥗', '🚲', '🎧', '🧠', '☀️', '🫖', '💪', '🪴', '🧵', '🎯', '🧊', '🍊', '🕯️', '🐚', '🌙', '🧘‍♀️', '📝', '🪷', '🫧', '✨']);
export const COLORS = Object.freeze(['#a78bfa', '#c084fc', '#e879f9', '#f472b6', '#fb7185', '#f87171', '#fb923c', '#fbbf24', '#facc15', '#a3e635', '#84cc16', '#4ade80', '#34d399', '#2dd4bf', '#22d3ee', '#38bdf8', '#60a5fa', '#818cf8', '#94a3b8', '#f5f0ff']);

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDate(value) {
  if (typeof value !== 'string') return null;
  const match = DATE_RE.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { year, month, day };
}

export function isValidDateString(value) { return parseDate(value) !== null; }

export function dateToOrdinal(value) {
  const parts = parseDate(value);
  if (!parts) throw new RangeError(`Invalid local date: ${value}`);
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000);
}

export function ordinalToDate(ordinal) {
  if (!Number.isInteger(ordinal)) throw new RangeError('Ordinal must be an integer');
  const date = new Date(ordinal * 86_400_000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function addDays(value, amount) {
  if (!Number.isInteger(amount)) throw new RangeError('Day offset must be an integer');
  return ordinalToDate(dateToOrdinal(value) + amount);
}

export function daysBetween(earlier, later) { return dateToOrdinal(later) - dateToOrdinal(earlier); }

export function startOfWeek(value) {
  const offsetFromSunday = ((dateToOrdinal(value) + 4) % 7 + 7) % 7;
  return ordinalToDate(dateToOrdinal(value) - offsetFromSunday);
}

export function weekKey(value) { return startOfWeek(value); }

function sortedUniqueDates(dates) {
  return [...new Set(dates)].sort();
}

export function completedCountInRange(habit, start, end) {
  return habit.completions.reduce((count, date) => count + (date >= start && date <= end ? 1 : 0), 0);
}

export function weeklyCount(habit, weekStart) {
  const weekEnd = addDays(weekStart, 6);
  return completedCountInRange(habit, weekStart, weekEnd);
}

export function weekMetTarget(habit, weekStart) { return weeklyCount(habit, weekStart) >= habit.targetDays; }

function consecutiveWeekRun(habit, startWeek) {
  let count = 0;
  let week = startWeek;
  while (weekMetTarget(habit, week)) {
    count += 1;
    week = addDays(week, -7);
  }
  return count;
}

export function currentStreak(habit, today = localDateString()) {
  if (habit.targetDays === 7) {
    const completed = new Set(habit.completions);
    let cursor = completed.has(today) ? today : addDays(today, -1);
    let count = 0;
    while (completed.has(cursor)) { count += 1; cursor = addDays(cursor, -1); }
    return count;
  }

  const thisWeek = startOfWeek(today);
  const lastFinishedWeek = addDays(thisWeek, -7);
  const anchor = weekMetTarget(habit, thisWeek) ? thisWeek : lastFinishedWeek;
  return consecutiveWeekRun(habit, anchor);
}

export function bestStreak(habit, today = localDateString()) {
  if (habit.targetDays === 7) {
    const dates = sortedUniqueDates(habit.completions);
    let best = 0, run = 0, previous = null;
    for (const date of dates) {
      if (date > today) continue;
      run = previous && daysBetween(previous, date) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      previous = date;
    }
    return best;
  }

  const currentWeek = startOfWeek(today);
  const metWeeks = [...new Set(habit.completions.filter(date => date <= today).map(startOfWeek))]
    .filter(week => week !== currentWeek || weekMetTarget(habit, week))
    .sort();
  let best = 0, run = 0, previous = null;
  for (const week of metWeeks) {
    if (weekMetTarget(habit, week)) {
      run = previous && daysBetween(previous, week) === 7 ? run + 1 : 1;
      best = Math.max(best, run);
      previous = week;
    }
  }
  return best;
}

export function rateWindow(habit, today = localDateString()) {
  const firstCompletion = habit.completions.length ? [...habit.completions].sort()[0] : null;
  let start = addDays(today, -29);
  let earliestActivity = habit.createdAt || today;
  if (firstCompletion && firstCompletion < earliestActivity) earliestActivity = firstCompletion;
  if (earliestActivity > start) start = earliestActivity;
  if (start > today) start = today;
  const days = Math.max(1, daysBetween(start, today) + 1);
  const completions = completedCountInRange(habit, start, today);
  const expected = days * habit.targetDays / 7;
  return { start, days, completions, expected, rate: Math.min(100, Math.round(completions / expected * 100)) };
}

export function weeklyProgressIntensity(habit, date) {
  const count = weeklyCount(habit, startOfWeek(date));
  const progress = count / habit.targetDays;
  if (progress <= 0) return 0;
  if (progress <= 1 / 3) return 1;
  if (progress <= 2 / 3) return 2;
  return 3;
}

export function twelveWeekActivity(habit, today = localDateString()) {
  const currentWeek = startOfWeek(today);
  return Array.from({ length: 12 }, (_, index) => {
    const week = addDays(currentWeek, (index - 11) * 7);
    const count = weeklyCount(habit, week);
    return { week, count, met: count >= habit.targetDays };
  });
}

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

export function validateData(value, today = localDateString()) {
  const errors = [];
  if (!isObject(value)) return { valid: false, errors: ['The file must contain a JSON object.'] };
  if (value.schemaVersion !== SCHEMA_VERSION) errors.push(`Unsupported schema version. Expected ${SCHEMA_VERSION}.`);
  if (!Array.isArray(value.habits)) errors.push('Habits must be a list.');
  if (value.remindersFired !== undefined && !isObject(value.remindersFired)) errors.push('Reminder history must be an object.');
  if (errors.length) return { valid: false, errors };

  const ids = new Set();
  value.habits.forEach((habit, index) => {
    const prefix = `Habit ${index + 1}`;
    if (!isObject(habit)) { errors.push(`${prefix} must be an object.`); return; }
    if (typeof habit.id !== 'string' || !habit.id.trim() || habit.id.length > 100) errors.push(`${prefix} needs a valid id.`);
    else if (ids.has(habit.id)) errors.push(`${prefix} has a duplicate id.`);
    else ids.add(habit.id);
    if (typeof habit.name !== 'string' || !habit.name.trim() || [...habit.name].length > 60) errors.push(`${prefix} needs a name between 1 and 60 characters.`);
    if (!EMOJIS.includes(habit.icon)) errors.push(`${prefix} has an unsupported icon.`);
    if (!COLORS.includes(habit.color)) errors.push(`${prefix} has an unsupported color.`);
    if (!CATEGORIES.includes(habit.category)) errors.push(`${prefix} has an unsupported category.`);
    if (!Number.isInteger(habit.targetDays) || habit.targetDays < 1 || habit.targetDays > 7) errors.push(`${prefix} target must be from 1 to 7.`);
    if (!isValidDateString(habit.createdAt) || habit.createdAt > today) errors.push(`${prefix} has an invalid creation date.`);
    if (!Array.isArray(habit.completions)) errors.push(`${prefix} completions must be a list.`);
    else {
      const seen = new Set();
      for (const date of habit.completions) {
        if (!isValidDateString(date) || date > today) errors.push(`${prefix} has an invalid or future completion date.`);
        else if (seen.has(date)) errors.push(`${prefix} has duplicate completion dates.`);
        else seen.add(date);
      }
    }
    if (habit.notes !== undefined && typeof habit.notes !== 'string') errors.push(`${prefix} notes must be text.`);
    if (habit.reminderEnabled !== undefined && typeof habit.reminderEnabled !== 'boolean') errors.push(`${prefix} reminder setting must be true or false.`);
    if (habit.reminderTime !== undefined && (typeof habit.reminderTime !== 'string' || !TIME_RE.test(habit.reminderTime))) errors.push(`${prefix} has an invalid reminder time.`);
    if (habit.reminderEnabled === true && !TIME_RE.test(habit.reminderTime || '')) errors.push(`${prefix} needs a reminder time.`);
  });

  const fired = value.remindersFired || {};
  for (const [id, date] of Object.entries(fired)) {
    if (!ids.has(id) || !isValidDateString(date) || date > today) errors.push('Reminder history contains an invalid entry.');
  }
  return { valid: errors.length === 0, errors };
}

export function createEmptyData() { return { schemaVersion: SCHEMA_VERSION, habits: [], remindersFired: {} }; }

export function normalizeHabit(habit) {
  return {
    id: habit.id,
    name: habit.name.trim(),
    icon: habit.icon,
    color: habit.color,
    category: habit.category,
    targetDays: habit.targetDays,
    notes: habit.notes || '',
    createdAt: habit.createdAt,
    completions: sortedUniqueDates(habit.completions || []),
    reminderEnabled: Boolean(habit.reminderEnabled),
    reminderTime: habit.reminderTime || '09:00'
  };
}
