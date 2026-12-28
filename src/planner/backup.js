import { UserError } from '../errors.js';
import { safeLink } from './rules.js';
import { templates } from '../life/catalog.js';

export const limitBackup = 4 * 1024 * 1024;
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function naturalKey(kind, row) {
  if (kind === 'checklistMarks') return row.item && row.date ? row.item + ':' + row.date : '';
  if (kind === 'reminderMarks') return row.reminder && row.date ? row.reminder + ':' + row.date : '';
  if (kind === 'experience') return 'experience';
  if (kind === 'moduleLabels') return row.module;
  if (kind === 'auroraPreferences') return 'preferencias';
  if (kind === 'auroraAlerts') return row.window;
  if (kind === 'rituais') {
    if (['rotina-adaptavel','estrategia-projetos','preferencia-autoavaliacao'].includes(row.kind)) return row.kind;
    if (row.kind === 'planejamento-importado') return row.kind + ':' + row.year + ':' + row.packageKey;
    if (row.kind === 'acontecimento-externo') return row.kind + ':' + row.eventKey;
    if (row.kind === 'revisao-projeto') return 'revisao-projeto:' + row.project + ':' + row.period + ':' + row.periodStart;
    if (row.kind === 'avaliacao-planejada') return row.kind + ':' + row.importYear + ':' + row.importPackage + ':' + row.importKey;
    if (row.kind === 'avaliacao-resultado') return row.kind + ':' + row.evaluation + ':' + row.reviewDate;
    if (row.kind === 'autoavaliacao') return 'autoavaliacao:' + row.effective + ':' + row.dimensionKey;
    return row.date;
  }
  if (kind === 'reminders' && row.source) return row.source;
  if (kind === 'readingGoals') return row.month || String(row.year);
  if (kind === 'faturas') return row.card && row.month ? row.card + ':' + row.month : '';
  return row.origin && row.date ? row.origin + ':' + row.date : '';
}

function studyObject(kind, field, value) {
  const plain = item => item && Object.getPrototypeOf(item) === Object.prototype;
  const time = text => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
  const window = item => plain(item) && Object.keys(item).length === 2 && Object.hasOwn(item, 'start') &&
    Object.hasOwn(item, 'end') && time(item.start) && time(item.end) && item.start < item.end;
  if (kind === 'studyPlanning' && field === 'windows' && plain(value)) {
    return Object.entries(value).every(([day, ranges]) => ['dom','seg','ter','qua','qui','sex','sab'].includes(day) &&
      (Array.isArray(ranges) ? ranges.length <= 24 && ranges.every(window) : window(ranges)));
  }
  if (['topics','reminders'].includes(kind) && field === 'studyBlock' && plain(value)) {
    const instant = input => typeof input === 'string' && Number.isFinite(Date.parse(input)) &&
      new Date(input).toISOString() === input;
    return Object.keys(value).length === 3 && /^\d{4}-\d{2}-\d{2}$/.test(value.day) &&
      instant(value.start) && instant(value.end) && value.start < value.end;
  }
  return false;
}

function lifeAuditSnapshot(kind, row, key, value) {
  if (kind !== 'auroraHistory' || key !== 'previous' || !value || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const fields = {
    utilizacoes_correction: ['treatment','outcome','date','time'],
    sintomas_correction:['type','date','end','intensity','note'],
    atendimentos_correction:['type','date','time','status','result','document','expense'],
    cuidados_correction: ['type','date','status','recurring','intervalDays'],
  }[row.action];
  return Array.isArray(fields) && Object.keys(value).length === fields.length && fields.every(name =>
    Object.hasOwn(value,name) && (typeof value[name] === 'string' || ['intervalDays','intensity'].includes(name) && Number.isInteger(value[name])));
}

function ritualObject(kind,row,key,value) {
  if (kind !== 'rituais' || !value || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const exact = (item,expected) => item && Object.getPrototypeOf(item) === Object.prototype &&
    Object.keys(item).length === expected.length && expected.every(name => Object.hasOwn(item,name));
  const version = name => ['minima','habitual','completa'].includes(name);
  const ref = input => typeof input === 'string' && /^(habit|care|manual):[a-z0-9-]{1,100}$/i.test(input);
  if (key === 'weeklyReflection') return exact(value,['reflection','next']) &&
    [value.reflection,value.next].every(input => typeof input === 'string' && input.length <= 2000);
  if (key === 'adaptableRoutine') return exact(value,['version','excluded']) && version(value.version) &&
    Array.isArray(value.excluded) && value.excluded.length <= 1000 && value.excluded.every(ref);
  if (key !== 'settings' || row.kind !== 'rotina-adaptavel' || !exact(value,['defaults','activities','holidays'])) return false;
  const plain = item => item && Object.getPrototypeOf(item) === Object.prototype;
  return plain(value.defaults) && Object.entries(value.defaults).every(([name,entry]) =>
    ['util','fim','feriado'].includes(name) && version(entry)) &&
    plain(value.activities) && Object.keys(value.activities).length <= 1000 &&
    Object.entries(value.activities).every(([name,entry]) => ref(name) &&
      Array.isArray(entry) && entry.length <= 3 && entry.every(version)) &&
    Array.isArray(value.holidays) && value.holidays.length <= 120 && value.holidays.every(day =>
      typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day));
}

function planningBackupMetadata(kind,row,key,value) {
  const plain = item => item && Object.getPrototypeOf(item) === Object.prototype;
  const identifier = text => typeof text === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(text);
  if (kind === 'experience' && key === 'agendaColors') {
    return plain(value) && Object.entries(value).every(([name,color]) =>
      name.trim() && name.length <= 80 && !['__proto__','constructor','prototype'].includes(name) &&
      typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color));
  }
  if (kind !== 'rituais' || row.kind !== 'planejamento-importado') return false;
  if (key === 'months') {
    const seen = new Set();
    return Array.isArray(value) && value.length <= 12 && value.every(entry => {
      if (!plain(entry) || Object.keys(entry).length !== 2 || typeof entry.month !== 'string' ||
          !/^(0[1-9]|1[0-2])$/.test(entry.month) || seen.has(entry.month) ||
          !Array.isArray(entry.notes) || entry.notes.length > 100 ||
          !entry.notes.every(note => typeof note === 'string' && note.trim() && note.length <= 500)) return false;
      seen.add(entry.month);
      return true;
    });
  }
  if (key === 'recordAreas') {
    return plain(value) && Object.keys(value).length <= 600 && Object.entries(value).every(([record,entry]) =>
      identifier(record) && plain(entry) && Object.keys(entry).length === 3 && identifier(entry.area) &&
      typeof entry.name === 'string' && entry.name.trim() && entry.name.length <= 150 &&
      ['meta','projeto','tarefa','agenda','habito','orçamento','acontecimento','avaliacao','prioridade','checklist','itemChecklist','lembrete','destino','vinculoMeta','fundo','leitura','ambiente','familiar','pratica','cuidado','curso','carreira'].includes(entry.type));
  }
  return false;
}

function sanitize(kind, row) {
  if (!row || Object.getPrototypeOf(row) !== Object.prototype) throw new UserError('Registro de backup inválido.');
  if (!['checklistMarks', 'reminderMarks'].includes(kind) && !idPattern.test(row.id ?? '')) {
    throw new UserError('Registro de backup sem identificador válido.');
  }
  if (['checklistMarks', 'reminderMarks'].includes(kind) && !naturalKey(kind, row)) throw new UserError('Marcação inválida no backup.');
  for (const [key, value] of Object.entries(row)) {
    if ((kind === 'experience' && key === 'agendaColors' ||
        kind === 'rituais' && row.kind === 'planejamento-importado' && ['months','recordAreas'].includes(key)) &&
        !planningBackupMetadata(kind,row,key,value)) throw new UserError('Formato interno do backup inválido.');
    if (['__proto__', 'prototype', 'constructor'].includes(key) ||
        value && typeof value === 'object' && (!Array.isArray(value) || value.some(item => item != null && typeof item === 'object')) &&
        !studyObject(kind,key,value) && !lifeAuditSnapshot(kind,row,key,value) && !ritualObject(kind,row,key,value) &&
        !planningBackupMetadata(kind,row,key,value)) {
      throw new UserError('Formato interno do backup inválido.');
    }
    if (value && (templates[kind]?.[1]?.[key]?.type === 'url' || kind === 'books' && key === 'link')) safeLink(value);
    if (value && key === 'image' && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value)) {
      throw new UserError('Imagem inválida no backup.');
    }
  }
  return row;
}

export function readBackup(value, owner, collections) {
  const invalid = () => new UserError('Use uma cópia do planejador desta conta, versão 1.');
  if (typeof value !== 'string' || new TextEncoder().encode(value).length > limitBackup) throw invalid();
  let backup;
  try { backup = JSON.parse(value); } catch { throw invalid(); }
  if (backup?.format !== 'mvo-planner' || backup.version !== 1 || backup.owner !== owner ||
      !backup.records || Object.getPrototypeOf(backup.records) !== Object.prototype) throw invalid();
  for (const [kind, rows] of Object.entries(backup.records)) {
    if (!collections.has(kind) || kind === 'auroraOperations' || !Array.isArray(rows)) throw invalid();
    for (const row of rows) sanitize(kind, row);
  }
  return backup.records;
}

export function mergeBackup(current, records) {
  let added = 0;
  let skipped = 0;
  for (const [kind, rows] of Object.entries(records)) {
    const active = current[kind] ??= [];
    const ids = new Set(active.map(row => row.id).filter(Boolean));
    const keys = new Set(active.map(row => naturalKey(kind, row)).filter(Boolean));
    for (const row of rows) {
      const key = naturalKey(kind, row);
      if (ids.has(row.id) || key && keys.has(key)) { skipped++; continue; }
      active.push(row);
      if (row.id) ids.add(row.id);
      if (key) keys.add(key);
      added++;
    }
  }
  return { added, skipped };
}
