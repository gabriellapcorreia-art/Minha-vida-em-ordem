import { approvedContext } from './context-memory.js';

export function personalContext({ personal, preferences, memory = [] }) {
  return Object.freeze({
    name: personal?.assistant || 'Aurora',
    style: personal?.configured ? personal.style : preferences?.style || 'direto',
    ...approvedContext(memory),
  });
}

export function conversationContext(now = Date.now) {
  let last;
  return {
    remember(plan) {
      const hydration = plan.changes.filter(change => change.kind === 'hidratacao');
      if (hydration.length === 1) {
        const { id, before, fields } = hydration[0];
        last = { id, volume: fields.volume ?? before?.volume, day: fields.date ?? before?.date, at: now() };
      } else if (plan.changes.length || plan.legacy?.length) last = null;
    },
    correction(input) {
      const match = /^(?:corrigir para|era|na verdade,? eram?)\s+(\d+)\s*ml$/iu.exec(input.trim());
      if (!match) return null;
      if (!last || now() - last.at > 10 * 60_000) return { expired: true };
      return { id: last.id, command: 'corrigir hidratação: ' + last.volume + ' ml para ' + match[1] + ' ml | ' + last.day };
    },
  };
}
