import {
  COLORS, EMOJIS, SCHEMA_VERSION, addDays, bestStreak,
  createEmptyData, currentStreak, localDateString, normalizeHabit,
  rateWindow,
  startOfWeek, twelveWeekActivity, validateData, weeklyProgressIntensity
} from './domain.js';
import { parseImportText, readStoredData, writeStoredData } from './storage.js';

const byId = id => document.getElementById(id);
const nodes = {
  today: byId('today-label'), subtitle: byId('page-subtitle'),
  helpButton: byId('help-button'), helpPanel: byId('help-panel'),
  calendarList: byId('calendar-habits'), calendarEmpty: byId('calendar-empty'),
  statsList: byId('statistics-habits'), statsEmpty: byId('statistics-empty'),
  manageList: byId('manage-habits'), manageEmpty: byId('manage-empty'),
  calendarView: byId('calendar-view'), statsView: byId('statistics-view'), manageView: byId('manage-view'),
  dialog: byId('habit-dialog'), form: byId('habit-form'),
  warning: byId('storage-warning'), warningText: byId('storage-warning-text'),
  file: byId('import-file'), confirmDialog: byId('confirm-dialog'),
  confirmTitle: byId('confirm-title'), confirmCopy: byId('confirm-copy'),
  confirmDelete: byId('confirm-delete'), toastRegion: byId('toast-region')
};

const initial = readStoredData();
let data = initial.data ? normalizeData(initial.data) : createEmptyData();
let canWrite = initial.status === 'missing' || initial.status === 'ok';
let activeTab = 'calendar';
let fullView = false;
let returnFocus = null;
let confirmCallback = null;
let toastTimer;

function normalizeData(value) {
  return {
    schemaVersion: SCHEMA_VERSION,
    habits: (value.habits || []).map(habit => normalizeHabit(habit)),
    remindersFired: { ...(value.remindersFired || {}) }
  };
}

function element(tag, options = {}) {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = String(options.text);
  if (options.attrs) for (const [name, value] of Object.entries(options.attrs)) {
    if (value === false || value === null || value === undefined) continue;
    if (value === true) node.setAttribute(name, '');
    else node.setAttribute(name, String(value));
  }
  if (options.style) for (const [name, value] of Object.entries(options.style)) node.style.setProperty(name, value);
  return node;
}

function today() { return localDateString(); }

function prettyDate(dateString, options = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, options).format(new Date(year, month - 1, day));
}

function notify(message, kind = 'success') {
  nodes.toastRegion.replaceChildren();
  const toast = element('div', { className: `toast${kind === 'error' ? ' error' : ''}`, text: message, attrs: { role: kind === 'error' ? 'alert' : 'status' } });
  nodes.toastRegion.append(toast);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.remove(), 3600);
}

function focusAction(action, id, date) {
  const replacement = [...document.querySelectorAll('[data-action]')].find(node => node.dataset.action === action && node.dataset.id === id && node.dataset.date === date);
  replacement?.focus();
  return Boolean(replacement);
}

function showStorageWarning(message) {
  canWrite = false;
  nodes.warning.hidden = false;
  nodes.warningText.textContent = message;
  byId('add-button').disabled = true;
  byId('reset-storage-button').hidden = initial.status === 'unavailable' && message.includes('storage is unavailable');
  render();
}

function persistMutation(mutator) {
  if (!canWrite) {
    notify('Import a backup or start fresh before making changes.', 'error');
    return false;
  }
  const previous = JSON.stringify(data);
  const focusedAction = document.activeElement?.closest?.('[data-action]');
  const focusTarget = focusedAction ? { action: focusedAction.dataset.action, id: focusedAction.dataset.id, date: focusedAction.dataset.date } : null;
  mutator(data);
  try {
    writeStoredData(data);
    render();
    if (focusTarget) focusAction(focusTarget.action, focusTarget.id, focusTarget.date);
    return true;
  } catch (error) {
    data = JSON.parse(previous);
    showStorageWarning('Browser storage could not save changes. Your previous saved data is still available; export or import a backup to continue.');
    notify(error?.message || 'Could not save this change.', 'error');
    return false;
  }
}

function setTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab-button').forEach(button => {
    const selected = button.dataset.tab === tab;
    button.classList.toggle('is-active', selected);
    if (selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  const views = { calendar: nodes.calendarView, statistics: nodes.statsView, manage: nodes.manageView };
  for (const [name, view] of Object.entries(views)) {
    const visible = name === tab;
    view.hidden = !visible;
    view.classList.toggle('is-visible', visible);
  }
}

function iconBox(habit, className = 'habit-icon') {
  return element('span', { className, text: habit.icon, attrs: { 'aria-hidden': 'true' }, style: { '--habit-color': habit.color } });
}

function createMetric(value, unit, label) {
  const wrap = element('div', { className: 'metric' });
  const valueLine = element('div', { className: 'metric-value' });
  valueLine.append(element('span', { text: value }));
  if (unit) valueLine.append(element('span', { className: 'metric-unit', text: unit }));
  wrap.append(valueLine, element('div', { className: 'metric-label', text: label }));
  return wrap;
}

function addHabitCompletion(habitId, date = today()) {
  const habit = data.habits.find(item => item.id === habitId);
  if (!habit || date > today()) return;
  persistMutation(state => {
    const target = state.habits.find(item => item.id === habitId);
    const index = target.completions.indexOf(date);
    if (index >= 0) target.completions.splice(index, 1);
    else target.completions.push(date);
  });
}

function renderHeatmap(habit) {
  const weeks = fullView ? 104 : 13;
  const newestSunday = startOfWeek(today());
  const firstSunday = addDays(newestSunday, -(weeks - 1) * 7);
  const monthRow = element('div', { className: 'month-row', attrs: { 'aria-hidden': 'true' } });
  monthRow.style.width = `${weeks * 18 - 5}px`;
  for (let index = 0; index < weeks; index += 1) {
    const weekStart = addDays(firstSunday, index * 7);
    const [year, month] = weekStart.split('-');
    const prevSunday = addDays(weekStart, -7);
    if (index === 0 || weekStart.slice(0, 7) !== prevSunday.slice(0, 7)) {
      const label = element('span', { className: 'month-label', text: new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(Number(year), Number(month) - 1, 1)) });
      label.style.left = `${index * 18}px`;
      monthRow.append(label);
    }
  }

  const cells = element('div', { className: 'heatmap-cells', attrs: { role: 'group', 'aria-label': `${habit.name} daily activity` }, style: { '--habit-color': habit.color } });
  const completionSet = new Set(habit.completions);
  const last = today();
  for (let weekIndex = 0; weekIndex < weeks; weekIndex += 1) {
    const weekStart = addDays(firstSunday, weekIndex * 7);
    const intensity = weeklyProgressIntensity(habit, weekStart);
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = addDays(weekStart, dayIndex);
      const done = completionSet.has(date);
      const cell = element('button', {
        className: `heat-cell${date === last ? ' is-today' : ''}${date <= last ? ' is-clickable' : ''}`,
        attrs: { type: 'button', 'aria-label': `${prettyDate(date)}: ${done ? 'completed' : 'not completed'}${date <= last ? ', toggle completion' : ', future day'}`, title: `${prettyDate(date, { month: 'short', day: 'numeric', year: 'numeric' })} · ${done ? 'Done' : 'Not done'}`, disabled: date > last, 'data-date': date, 'data-action': 'toggle-date', 'data-id': habit.id },
        style: { '--habit-color': habit.color }
      });
      if (done) cell.dataset.level = String(intensity || 1);
      if (done) cell.setAttribute('aria-pressed', 'true');
      else cell.setAttribute('aria-pressed', 'false');
      cells.append(cell);
    }
  }
  const weekdayLabels = element('div', { className: 'weekday-labels', attrs: { 'aria-hidden': 'true' } });
  [' ', 'Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa'].forEach(label => weekdayLabels.append(element('span', { text: label })));
  const track = element('div', { className: 'heatmap-track' });
  track.append(monthRow, cells);
  const layout = element('div', { className: 'heatmap-layout' });
  layout.append(weekdayLabels, track);
  const scroller = element('div', { className: 'heatmap-scroll', attrs: { tabindex: '0', role: 'region', 'aria-label': `${habit.name} heatmap, ${fullView ? 'two years' : 'three months'}` } });
  scroller.append(layout);
  requestAnimationFrame(() => { scroller.scrollLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth); });
  return scroller;
}

function renderCalendarCard(habit) {
  const done = habit.completions.includes(today());
  const streakUnit = habit.targetDays === 7 ? 'days' : 'weeks';
  const card = element('article', { className: 'habit-card', attrs: { 'aria-label': habit.name }, style: { '--habit-color': habit.color } });
  const top = element('div', { className: 'habit-card-top' });
  const check = element('button', { className: `done-button${done ? ' is-done' : ''}`, attrs: { type: 'button', 'aria-label': `${done ? 'Uncheck' : 'Check off'} ${habit.name} for today`, 'aria-pressed': String(done), 'data-action': 'toggle-today', 'data-id': habit.id, style: `--habit-color:${habit.color}` } });
  top.append(check, iconBox(habit));
  const title = element('div', { className: 'habit-title-wrap' });
  title.append(element('h3', { className: 'habit-title', text: habit.name }), element('p', { className: 'habit-category', text: habit.category }));
  top.append(title);
  const metrics = element('div', { className: 'habit-metrics' });
  metrics.append(createMetric(currentStreak(habit), streakUnit, 'current streak'), createMetric(bestStreak(habit), streakUnit, 'best streak'), createMetric(`${rateWindow(habit).rate}%`, '', '30-day rate'));
  top.append(metrics);
  const divider = element('div', { className: 'habit-divider', attrs: { 'aria-hidden': 'true' } });
  const heatmapWrap = element('div', { className: 'heatmap-wrap' });
  heatmapWrap.append(renderHeatmap(habit));
  const bottom = element('div', { className: 'heatmap-bottom' });
  const legend = element('div', { className: 'heatmap-legend', attrs: { 'aria-label': 'Less to More activity' }, style: { '--habit-color': habit.color } });
  legend.append(element('span', { text: 'Less' }));
  for (let level = 0; level <= 3; level += 1) legend.append(element('span', { className: `legend-cell${level ? ` level-${level}` : ''}`, attrs: { 'aria-hidden': 'true' } }));
  legend.append(element('span', { text: 'More' }));
  bottom.append(legend, element('span', { className: 'habit-target-hint', text: habit.targetDays === 7 ? 'Daily rhythm · a mark for every day' : `Weekly rhythm · aim for ${habit.targetDays} ${habit.targetDays === 1 ? 'day' : 'days'} each week` }));
  heatmapWrap.append(bottom);
  card.append(top, divider, heatmapWrap);
  return card;
}

function renderStatisticsCard(habit) {
  const streakUnit = habit.targetDays === 7 ? 'days' : 'weeks';
  const streak = currentStreak(habit);
  const best = bestStreak(habit);
  const rate = rateWindow(habit);
  const card = element('article', { className: 'stats-card', style: { '--habit-color': habit.color } });
  const head = element('div', { className: 'stats-head' });
  head.append(iconBox(habit));
  const copy = element('div', { className: 'stats-head-copy' });
  copy.append(element('h3', { text: habit.name }), element('p', { text: habit.category }));
  head.append(copy);
  const main = element('div', { className: 'stats-main' });
  for (const [value, label] of [[streak, 'Current streak'], [best, 'Longest streak'], [`${rate.rate}%`, '30-day rate']]) {
    const col = element('div');
    const number = element('div', { className: 'stats-number' });
    number.append(element('span', { text: value }));
    if (label !== '30-day rate') number.append(element('span', { text: ` ${streakUnit}` }));
    col.append(number, element('div', { className: 'stats-label', text: label }));
    main.append(col);
  }
  const rateRow = element('div', { className: 'rate-row' });
  rateRow.append(element('span', { className: 'rate-title', text: '30-day rate' }));
  const progress = element('div', { className: 'rate-progress', attrs: { role: 'progressbar', 'aria-label': `${habit.name} 30-day rate`, 'aria-valuenow': rate.rate, 'aria-valuemin': 0, 'aria-valuemax': 100 } });
  const fill = element('span');
  fill.style.width = `${rate.rate}%`;
  progress.append(fill);
  rateRow.append(progress, element('span', { className: 'rate-percent', text: `${rate.rate}%` }));
  const activityLabel = element('div', { className: 'activity-label' });
  activityLabel.append(element('span', { text: 'Weekly activity' }), element('span', { text: 'Last 12 weeks' }));
  const strip = element('div', { className: 'activity-strip', attrs: { role: 'img', 'aria-label': `${habit.name} weekly activity over the last 12 weeks` }, style: { '--habit-color': habit.color } });
  for (const week of twelveWeekActivity(habit)) {
    const cell = element('span', { className: `activity-week${week.count ? ' has-activity' : ''}${week.met ? ' met-target' : ''}`, attrs: { title: `${prettyDate(week.week, { month: 'short', day: 'numeric' })} week: ${week.count} ${week.count === 1 ? 'completion' : 'completions'}${week.met ? ', target met' : ''}` } });
    strip.append(cell);
  }
  card.append(head, main, rateRow, activityLabel, strip);
  return card;
}

function actionButton(label, glyph, action, id, disabled = false, extraClass = '') {
  const button = element('button', { className: `small-action${extraClass ? ` ${extraClass}` : ''}`, text: glyph, attrs: { type: 'button', 'aria-label': label, title: label, 'data-action': action, 'data-id': id, disabled } });
  return button;
}

function renderManageCard(habit, index) {
  const card = element('article', { className: 'manage-card' });
  card.append(iconBox(habit));
  const main = element('div', { className: 'manage-main' });
  const targetText = habit.targetDays === 7 ? 'Every day' : `${habit.targetDays} days a week`;
  main.append(element('h3', { text: habit.name }), element('p', { text: `${habit.category} · ${targetText}` }));
  const actions = element('div', { className: 'manage-actions' });
  actions.append(actionButton('Move up', '↑', 'move-up', habit.id, index === 0), actionButton('Move down', '↓', 'move-down', habit.id, index === data.habits.length - 1), actionButton(`Edit ${habit.name}`, '✎', 'edit', habit.id), actionButton(`Delete ${habit.name}`, '×', 'delete', habit.id, false, 'delete'));
  card.append(main, actions);
  return card;
}

function render() {
  nodes.today.textContent = prettyDate(today());
  nodes.subtitle.textContent = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date());
  byId('add-button').disabled = !canWrite;
  nodes.calendarList.replaceChildren();
  nodes.statsList.replaceChildren();
  nodes.manageList.replaceChildren();
  nodes.calendarEmpty.hidden = data.habits.length > 0;
  nodes.statsEmpty.hidden = data.habits.length > 0;
  nodes.manageEmpty.hidden = data.habits.length > 0;
  for (const habit of data.habits) {
    nodes.calendarList.append(renderCalendarCard(habit));
    nodes.statsList.append(renderStatisticsCard(habit));
  }
  data.habits.forEach((habit, index) => nodes.manageList.append(renderManageCard(habit, index)));
  byId('full-view-toggle').checked = fullView;
}

function buildChoiceOptions() {
  const emojiHolder = byId('emoji-options');
  const colorHolder = byId('color-options');
  EMOJIS.forEach((emoji, index) => {
    const label = element('label', { className: 'emoji-option' });
    const input = element('input', { attrs: { type: 'radio', name: 'habit-icon', value: emoji, 'aria-label': `Icon ${index + 1}: ${emoji}`, checked: index === 0 } });
    label.append(input, element('span', { text: emoji, attrs: { 'aria-hidden': 'true' } }));
    emojiHolder.append(label);
  });
  COLORS.forEach((color, index) => {
    const label = element('label', { className: 'color-option' });
    const input = element('input', { attrs: { type: 'radio', name: 'habit-color', value: color, 'aria-label': `Color ${index + 1}`, checked: index === 0 } });
    label.append(input, element('span', { style: { '--swatch': color }, attrs: { 'aria-hidden': 'true' } }));
    colorHolder.append(label);
  });
}

buildChoiceOptions();

function selectedValue(name) { return nodes.form.querySelector(`input[name="${name}"]:checked`)?.value; }
function selectValue(name, value) {
  const radio = [...nodes.form.querySelectorAll(`input[name="${name}"]`)].find(input => input.value === value);
  if (radio) radio.checked = true;
}

function openHabitDialog(habit = null, trigger = document.activeElement) {
  if (!canWrite) { notify('Import a backup or start fresh before making changes.', 'error'); return; }
  returnFocus = trigger;
  nodes.form.reset();
  byId('habit-id').value = habit?.id || '';
  byId('habit-name').value = habit?.name || '';
  byId('character-count').textContent = `${[...(habit?.name || '')].length} / 60`;
  byId('name-error').textContent = '';
  byId('habit-category').value = habit?.category || 'Other';
  byId('habit-target').value = String(habit?.targetDays || 7);
  byId('habit-notes').value = habit?.notes || '';
  selectValue('habit-icon', habit?.icon || EMOJIS[0]);
  selectValue('habit-color', habit?.color || COLORS[0]);
  byId('habit-reminder').checked = Boolean(habit?.reminderEnabled);
  byId('reminder-time').value = habit?.reminderTime || '09:00';
  byId('reminder-time-wrap').hidden = !habit?.reminderEnabled;
  byId('dialog-title').textContent = habit ? 'Edit your ritual' : 'A new ritual';
  byId('dialog-save').replaceChildren();
  byId('dialog-save').append(document.createTextNode(habit ? 'Save changes ' : 'Add habit '), element('span', { text: '↗', attrs: { 'aria-hidden': 'true' } }));
  nodes.dialog.showModal();
  requestAnimationFrame(() => byId('habit-name').focus());
}

function closeHabitDialog() {
  if (nodes.dialog.open) nodes.dialog.close();
  if (returnFocus?.isConnected && returnFocus.getClientRects().length) returnFocus.focus();
  else byId('add-button').focus();
}

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `habit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

nodes.form.addEventListener('submit', event => {
  event.preventDefault();
  const name = byId('habit-name').value.trim();
  const length = [...name].length;
  if (!name || length > 60) {
    byId('name-error').textContent = name ? 'Keep the name to 60 characters or fewer.' : 'Give your habit a name first.';
    byId('habit-name').focus();
    return;
  }
  const id = byId('habit-id').value || createId();
  const existing = data.habits.find(habit => habit.id === id);
  const reminderEnabled = byId('habit-reminder').checked;
  const habit = normalizeHabit({
    id, name, icon: selectedValue('habit-icon'), color: selectedValue('habit-color'),
    category: byId('habit-category').value, targetDays: Number(byId('habit-target').value),
    notes: byId('habit-notes').value, createdAt: existing?.createdAt || today(),
    completions: existing?.completions || [], reminderEnabled,
    reminderTime: byId('reminder-time').value || '09:00'
  });
  if (!validateData({ schemaVersion: SCHEMA_VERSION, habits: [habit], remindersFired: {} }).valid) {
    byId('name-error').textContent = 'Some habit details are invalid. Please review the form.';
    return;
  }
  const saved = persistMutation(state => {
    const index = state.habits.findIndex(item => item.id === id);
    if (index >= 0) state.habits[index] = habit;
    else state.habits.push(habit);
  });
  if (saved) {
    closeHabitDialog();
    if (existing) focusAction('edit', id, undefined);
    notify(existing ? 'Your ritual was updated.' : 'A new ritual found its place.');
  }
});

byId('habit-name').addEventListener('input', event => {
  const input = event.currentTarget;
  const chars = [...input.value];
  if (chars.length > 60) {
    const cursor = [...input.value.slice(0, input.selectionStart)].length;
    input.value = chars.slice(0, 60).join('');
    const nextCursor = [...input.value].slice(0, cursor).join('').length;
    input.setSelectionRange(nextCursor, nextCursor);
  }
  byId('character-count').textContent = `${[...input.value].length} / 60`;
  byId('name-error').textContent = '';
});
byId('dialog-cancel').addEventListener('click', closeHabitDialog);
byId('dialog-x').addEventListener('click', closeHabitDialog);
nodes.dialog.addEventListener('click', event => { if (event.target === nodes.dialog) closeHabitDialog(); });
byId('habit-reminder').addEventListener('change', async event => {
  const enabled = event.currentTarget.checked;
  byId('reminder-time-wrap').hidden = !enabled;
  if (!enabled) return;
  if (!('Notification' in window)) { notify('This browser does not support notifications.', 'error'); return; }
  if (Notification.permission === 'default') {
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') notify('Notifications are blocked. You can still save this habit.', 'error');
    } catch { notify('Notification permission could not be requested.', 'error'); }
  } else if (Notification.permission === 'denied') notify('Notifications are blocked in this browser’s settings.', 'error');
});

nodes.helpButton.addEventListener('click', () => {
  nodes.helpPanel.hidden = !nodes.helpPanel.hidden;
  nodes.helpButton.setAttribute('aria-expanded', String(!nodes.helpPanel.hidden));
  byId('help-button-label').textContent = nodes.helpPanel.hidden ? 'Show help' : 'Hide help';
});
document.querySelector('.help-close').addEventListener('click', () => {
  nodes.helpPanel.hidden = true;
  nodes.helpButton.setAttribute('aria-expanded', 'false');
  byId('help-button-label').textContent = 'Show help';
  nodes.helpButton.focus();
});
document.querySelectorAll('.tab-button').forEach(button => button.addEventListener('click', () => setTab(button.dataset.tab)));
document.querySelectorAll('.empty-state .button').forEach(button => button.addEventListener('click', () => openHabitDialog(null, button)));
byId('add-button').addEventListener('click', event => openHabitDialog(null, event.currentTarget));
byId('full-view-toggle').addEventListener('change', event => { fullView = event.currentTarget.checked; render(); });
byId('print-button').addEventListener('click', () => window.print());

document.addEventListener('click', event => {
  const action = event.target.closest('[data-action]');
  if (!action || action.disabled) return;
  const { action: name, id, date } = action.dataset;
  if (name === 'toggle-today') { addHabitCompletion(id); return; }
  if (name === 'toggle-date') { addHabitCompletion(id, date); return; }
  const habit = data.habits.find(item => item.id === id);
  if (!habit) return;
  if (name === 'edit') { openHabitDialog(habit, action); return; }
  if (name === 'move-up' || name === 'move-down') {
    persistMutation(state => {
      const index = state.habits.findIndex(item => item.id === id);
      const next = index + (name === 'move-up' ? -1 : 1);
      if (index >= 0 && next >= 0 && next < state.habits.length) [state.habits[index], state.habits[next]] = [state.habits[next], state.habits[index]];
    });
    return;
  }
  if (name === 'delete') {
    openConfirmation('Delete this habit?', `“${habit.name}” and its check-ins will be removed from this browser.`, 'Delete habit', () => {
      const previousIndex = data.habits.findIndex(item => item.id === id);
      persistMutation(state => {
        state.habits = state.habits.filter(item => item.id !== id);
        delete state.remindersFired[id];
      });
      const nextHabit = data.habits[Math.min(previousIndex, data.habits.length - 1)];
      if (nextHabit) focusAction('delete', nextHabit.id, undefined);
      else document.querySelector('[data-tab="manage"]')?.focus();
    });
  }
});

function openConfirmation(title, copy, buttonText, callback, trigger = document.activeElement) {
  confirmCallback = callback;
  nodes.confirmTitle.textContent = title;
  nodes.confirmCopy.textContent = copy;
  nodes.confirmDelete.textContent = buttonText;
  nodes.confirmDialog.showModal();
  requestAnimationFrame(() => byId('confirm-cancel').focus());
  nodes.confirmDialog.dataset.restoreFocus = trigger?.id || '';
}
byId('confirm-cancel').addEventListener('click', () => nodes.confirmDialog.close());
nodes.confirmDialog.addEventListener('click', event => { if (event.target === nodes.confirmDialog) nodes.confirmDialog.close(); });
byId('confirm-delete').addEventListener('click', () => {
  const callback = confirmCallback;
  confirmCallback = null;
  nodes.confirmDialog.close();
  callback?.();
});
nodes.confirmDialog.addEventListener('close', () => {
  const id = nodes.confirmDialog.dataset.restoreFocus;
  if (id) byId(id)?.focus();
});

byId('export-button').addEventListener('click', () => {
  if (!canWrite) { notify('Saved data is unavailable until you import or start fresh.', 'error'); return; }
  const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = element('a', { attrs: { href: url, download: `small-hours-${today()}.json` } });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  notify('Your backup is ready.');
});
function requestImport() { nodes.file.value = ''; nodes.file.click(); }
byId('import-button').addEventListener('click', requestImport);
byId('recover-import-button').addEventListener('click', requestImport);
nodes.file.addEventListener('change', async event => {
  const file = event.currentTarget.files?.[0];
  if (!file) return;
  let text;
  try { text = await file.text(); }
  catch { notify('Could not read that file.', 'error'); return; }
  const validation = parseImportText(text, today());
  if (!validation.valid) {
    notify(`Import rejected: ${validation.errors[0]}`, 'error');
    return;
  }
  const replacement = normalizeData(JSON.parse(text));
  openConfirmation('Replace your saved habits?', `This backup contains ${replacement.habits.length} ${replacement.habits.length === 1 ? 'habit' : 'habits'}. Your current data will be replaced.`, 'Replace data', () => {
    try {
      writeStoredData(replacement);
      data = replacement;
      canWrite = true;
      nodes.warning.hidden = true;
      render();
      notify('Your backup has been restored.');
    } catch (error) {
      notify(error?.message || 'Could not save the imported file.', 'error');
    }
  });
});

byId('reset-storage-button').addEventListener('click', () => {
  openConfirmation('Start fresh?', 'This replaces the unreadable saved data with an empty habit list.', 'Start fresh', () => {
    const fresh = createEmptyData();
    try {
      writeStoredData(fresh);
      data = fresh;
      canWrite = true;
      nodes.warning.hidden = true;
      render();
      notify('A fresh start is ready.');
    } catch (error) { notify(error?.message || 'Could not reset browser storage.', 'error'); }
  });
});

document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || nodes.dialog.open || nodes.confirmDialog.open) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
  if (event.key.toLowerCase() === 'n') {
    event.preventDefault();
    openHabitDialog(null, document.activeElement);
  } else if (/^[1-5]$/.test(event.key)) {
    const habit = data.habits[Number(event.key) - 1];
    if (habit) addHabitCompletion(habit.id);
  }
});

function checkReminders() {
  if (!canWrite || !('Notification' in window) || Notification.permission !== 'granted') return;
  const date = today();
  const time = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
  const pending = data.habits.filter(habit => habit.reminderEnabled && habit.reminderTime <= time && !habit.completions.includes(date) && data.remindersFired[habit.id] !== date);
  for (const habit of pending) {
    try {
      new Notification(`A little time for ${habit.name}`, { body: 'A small promise is waiting for you.', tag: `small-hours-${habit.id}-${date}` });
      persistMutation(state => { state.remindersFired[habit.id] = date; });
    } catch { /* Browser notification delivery can fail if page permission changes. */ }
  }
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); });
setInterval(checkReminders, 30_000);
if (initial.status === 'corrupt' || initial.status === 'unavailable') showStorageWarning(initial.message);
else render();
