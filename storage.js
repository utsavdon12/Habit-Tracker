import { createEmptyData, validateData } from './domain.js';

export const STORAGE_KEY = 'small-hours.data';

export function readStoredData(storage) {
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    const raw = targetStorage.getItem(STORAGE_KEY);
    if (raw === null) return { status: 'missing', data: createEmptyData() };
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch { return { status: 'corrupt', data: null, message: 'The saved JSON could not be read. Import a backup or start fresh to replace it.' }; }
    const validation = validateData(parsed);
    if (!validation.valid) return { status: 'corrupt', data: null, message: validation.errors[0] || 'The saved data is not valid.' };
    return { status: 'ok', data: { ...parsed, remindersFired: parsed.remindersFired || {} } };
  } catch {
    return { status: 'unavailable', data: null, message: 'Browser storage is unavailable. Your changes cannot be saved in this browser.' };
  }
}

export function writeStoredData(data, storage) {
  const validation = validateData(data);
  if (!validation.valid) throw new TypeError(`Refusing to save invalid data: ${validation.errors[0]}`);
  const targetStorage = storage ?? globalThis.localStorage;
  targetStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function parseImportText(text, today) {
  let value;
  try { value = JSON.parse(text); }
  catch { return { valid: false, errors: ['This file is not valid JSON.'] }; }
  return validateData(value, today);
}

