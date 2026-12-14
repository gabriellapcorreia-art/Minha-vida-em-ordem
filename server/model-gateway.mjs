import { bowelCommand } from '../src/life/bowel.js';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { groups } from '../src/life/catalog.js';
import { lifeFields } from '../src/life/operations.js';
import { UserError } from '../src/errors.js';

const entityModules = Object.fromEntries(Object.entries(groups).flatMap(([route, group]) => Object.keys(group.entities).map(kind => [kind, route])));
const localOnly = new Set(['intestino','familia','dependentes','extratos','tratamentos','documentos']);
const localCounts = new Set(['saude','filhos','documentos']);
const deviceOnly = kind => localOnly.has(kind) || localCounts.has(entityModules[kind]);
const sensitive = new Set(['financeiro','filhos','saude','pessoal','documentos']);
const observed = {
  agenda: 'agenda', habitos: 'habitos', compras: 'compras', conquistas: 'conquistas', notas: 'test_notes', perfil: 'perfil',
  checklists: 'checklists', metas: 'goals', projetos: 'projects', estudos: 'sessions', biblioteca: 'books', lembretes: 'reminders',
  personalizar: 'experience', 'aurora-config': 'auroraMemory',
};
const report = z.object({ type: z.literal('count'), route: z.string().max(60) }).strict();
const create = z.object({ type: z.literal('register'), kind: z.string().max(45), fields: z.record(z.string().max(2000)) }).strict();
const planSchema = z.object({ steps: z.array(z.discriminatedUnion('type', [report, create])).min(1).max(8) }).strict();

export async function prepareModelPlan({ provider, account, prompt, savePlan, now = Date.now }) {
  if (!account?.id || !Array.isArray(account.modules) || typeof prompt !== 'string' || prompt.length > 2000) {
    throw new UserError('Pedido ou sessão inválida.');
  }
  if (bowelCommand(prompt) || /^(?:comi|regist(?:re|rar) (?:uma )?refei[çc][ãa]o)\b/iu.test(prompt.trim())) throw new UserError('Esta solicitação deve permanecer no dispositivo.');
  const routes = account.modules;
  const kinds = Object.entries(entityModules).filter(([kind, route]) => routes.includes(route) && !deviceOnly(kind));
  const raw = await provider.plan({ prompt, tools: { count: routes.filter(route => !localCounts.has(route)), register: kinds.map(([kind]) => kind) } });
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) throw new UserError('O plano retornou dados fora do contrato.');
  const steps = [];
  let approval = false;
  for (const step of parsed.data.steps) {
    if (step.type === 'count') {
      if (!routes.includes(step.route) || localCounts.has(step.route) || !(Object.hasOwn(observed, step.route) || Object.values(entityModules).includes(step.route))) {
        throw new UserError('Módulo indisponível.');
      }
      steps.push(step);
    } else {
      const route = entityModules[step.kind];
      if (!routes.includes(route) || deviceOnly(step.kind)) {
        throw new UserError('Esta operação exige o fluxo manual.');
      }
      const fields = await lifeFields(step.kind, step.fields);
      // Operações pelo modelo com referências precisam de uma validação relacional futura.
      if (Object.values(fields).some(value => typeof value === 'string' && /^[a-z]+:[a-f0-9-]{36}$/i.test(value))) {
        throw new UserError('Vincule registros pela tela para verificar a referência.');
      }
      approval ||= sensitive.has(route);
      steps.push({ type: 'register', kind: step.kind, fields, id: crypto.randomUUID() });
    }
  }
  const plan = { id: crypto.randomUUID(), owner: account.id, expires: now() + 10 * 60 * 1000, steps, approval };
  await savePlan(plan);
  return { id: plan.id, steps, approval, digest: digestPlan(plan) };
}

export function digestPlan(plan) {
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
}

export async function executeModelPlan({ account, planId, loadPlan, verifyApproval, planner, store, approvalReceipt, now = Date.now }) {
  if (!account) throw new UserError('Sessão inválida.');
  const plan = await loadPlan(account.id, planId);
  if (!plan || plan.owner !== account.id || plan.id !== planId || plan.expires < now()) throw new UserError('Plano indisponível.');

  if (plan.approval && !await verifyApproval(account.id, digestPlan(plan), approvalReceipt)) {
    throw new UserError('Confirme este plano antes de executar.');
  }
  const counts = [];
  for (const step of plan.steps.filter(row => row.type === 'count')) {
    if (!account.modules.includes(step.route) || localCounts.has(step.route)) throw new UserError('A permissão do módulo mudou.');
    const table = observed[step.route];
    const core = ['agenda','habitos','compras','conquistas','notas','perfil'].includes(step.route);
    const kinds = table ? [table] : Object.keys(entityModules).filter(kind => entityModules[kind] === step.route && !deviceOnly(kind));
    const data = await Promise.all(kinds.map(kind => (core ? store : planner).list(kind)));
    counts.push({ route: step.route, total: data.flat().length });
  }
  const mutations = plan.steps.filter(row => row.type === 'register');
  if (mutations.some(row => deviceOnly(row.kind) || !account.modules.includes(entityModules[row.kind]))) throw new UserError('A permissão do módulo mudou.');
  const result = mutations.length ? await planner.commitAurora(plan.id,
    mutations.map(row => ({ id: row.id, kind: row.kind, before: null, fields: row.fields }))) : { applied: 0, duplicate: false };
  return { ...result, counts };
}
