import { unlockOfflineVault } from './offline-vault.js';
import { encryptedQueue } from './encrypted-queue.js';

const access = document.querySelector('#offline-access');
const capture = document.querySelector('#offline-capture');
const content = document.querySelector('#offline-content');
const status = document.querySelector('#offline-status');
let view;
let generation = 0;
let expiry;

function lock() {
  generation++;
  document.documentElement.dataset.palette = 'neutra';
  document.documentElement.dataset.theme = 'automatico';
  view = undefined;
  clearTimeout(expiry);
  content.replaceChildren();
  capture.hidden = true;
  access.reset();
  capture.reset();
}

function line(value) {
  const p = document.createElement('p');
  p.textContent = value;
  content.append(p);
}

document.querySelector('#offline-lock').onclick = () => {
  lock();
  status.textContent = 'Cópia offline bloqueada.';
};
window.addEventListener('pagehide',lock);
window.addEventListener('storage',() => {
  if (view && !view.isCurrent()) lock();
});

access.onsubmit = async event => {
  event.preventDefault();
  const password = new FormData(access).get('password');
  lock();
  const requested = generation;
  try {
    const opened = await unlockOfflineVault(localStorage,password);
    if (requested !== generation || !opened.isCurrent()) return;
    const queue = encryptedQueue({storage:localStorage,owner:opened.snapshot.owner,passphrase:password,optIn:true});
    view = {...opened,queue};
    capture.hidden = false;
    document.documentElement.dataset.palette = opened.snapshot.palette ?? 'neutra';
    document.documentElement.dataset.theme = opened.snapshot.theme ?? 'automatico';
    content.focus();
    line('Cópia de ' + view.snapshot.day);
    if (Number.isInteger(view.snapshot.appointments)) line(view.snapshot.appointments + ' compromisso(s) agendado(s)');
    for (const task of view.snapshot.tasks) line('Tarefa · ' + task.name + (task.date ? ' · ' + task.date : ''));
    for (const name of view.snapshot.habits) line('Hábito ativo · ' + name);
    const labels = {checklists:'Marcações de checklist',water:'Hidratação (ml)',study:'Estudos (min)',
      health:'Registros de Saúde Intestinal',finance:'Lançamentos financeiros realizados'};
    for (const [key,value] of Object.entries(view.snapshot.counts ?? {})) {
      if (Object.hasOwn(labels,key)) line(labels[key] + ' · ' + value);
    }

    expiry = setTimeout(lock,view.snapshot.expires - Date.now());
    status.textContent = 'Cópia desbloqueada. Os registros podem estar desatualizados.';
  } catch (error) {
    if (requested === generation) status.textContent = error.message;
  }
};

capture.onsubmit = async event => {
  event.preventDefault();
  const current = view;
  if (!current?.isCurrent()) { lock(); return; }
  try {
    await current.queue.enqueue(new FormData(capture).get('command'));
    if (view !== current) return;
    capture.reset();
    status.textContent = 'Rascunho cifrado. Revise o envio após reconectar.';
  } catch (error) {
    if (view === current) status.textContent = error.message;
  }
};
