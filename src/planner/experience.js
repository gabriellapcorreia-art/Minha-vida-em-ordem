import { UserError } from '../errors.js';
import { normalize } from '../domain.js';

export const fixedRoutes = ['inicio', 'agenda', 'aurora', 'evolucao', 'personalizar', 'perfil', 'aurora-config', 'backup'];
export const palettes = { neutra: 'Neutra', rose: 'Rosé & Amora', oceano: 'Oceano', bosque: 'Bosque' };
export const themes = { automatico: 'Automático', claro: 'Claro', escuro: 'Escuro' };
export const styles = { direto: 'Direto', acolhedor: 'Acolhedor', detalhado: 'Detalhado' };
export const activity = { desligada: 'Desligada', discreta: 'Discreta', ativa: 'Ativa' };
export const starter = ['habitos', 'checklists', 'projetos', 'lembretes', 'perfil'];
export const neutral = { nickname: '', assistant: 'Aurora', palette: 'neutra', theme: 'automatico',
  style: 'direto', proactivity: 'desligada', missing: '', configured: false };

export function labelFor(key, registry, overrides, assistant) {
  if (key === 'aurora') return assistant;
  if (key === 'aurora-config') return 'Configurar ' + assistant;
  return overrides?.[key] || registry.get(key)?.label || '';
}

export function personalRoutes(available, profile, areas, labels = {}) {
  const registry = new Map([...available, ...areas]);
  const keys = profile.configured ? [...fixedRoutes, ...(profile.enabled ?? [])] : [...registry.keys()];
  return new Map([...new Set(keys)].filter(key => registry.has(key)).map(key => {
    const route = registry.get(key);
    return [key, { ...route, label: labelFor(key, registry, labels, profile.assistant) }];
  }));
}

export function resolveModule(name, catalog, labels = {}) {
  const query = normalize(name);
  const found = [...catalog].filter(([key, label]) => [key, label, labels[key]].some(value => value && normalize(value) === query));
  if (found.length !== 1) throw new UserError('Identifique a área pelo nome exato e único.');
  return found[0][0];
}

export async function moduleCommand(ctx, text) {
  if (!ctx.configureModule) return null;
  const guide = text.match(/^configurar\s+(?:[aá]rea\s+)?(.+)$/iu);
  if (guide) {
    const key = resolveModule(guide[1], ctx.moduleCatalog, ctx.moduleLabels);
    const prompts = {
      agenda: 'Qual é o próximo compromisso? Diga, por exemplo, “marcar revisão amanhã às 14h”.',
      habitos: 'Qual hábito você quer acompanhar? Se ele já existe, diga “concluí” seguido do nome.',
      financeiro: 'Você tem uma despesa para registrar? Diga o valor e a descrição, por exemplo, “registrar despesa 20 reais: material”.',
      biblioteca: 'Quer atualizar uma leitura existente? Diga “atualizar leitura: título página 25”.',
      projetos: 'Qual é sua primeira ideia de projeto? Escreva “ideia:” e descreva o que quer fazer.',
      lembretes: 'O que você quer lembrar? Diga “lembrete: separar material amanhã às 18h”.',
    };
    return prompts[key] ?? 'Qual informação você quer organizar nessa área? Se ainda não houver comando para ela, diga “tarefa:” para registrar o próximo passo no Início.';
  }
  const operation = text.match(/^(ativar|ocultar)\s+(?:m[oó]dulo\s+)?(.+)$/iu);
  const rename = text.match(/^renomear\s+(.+?)\s+para\s+(.+)$/iu);
  const position = text.match(/^mover\s+(.+?)\s+para\s+(\d+)$/iu);
  const create = text.match(/^criar [áa]rea\s+(.+)$/iu);
  if (create) {
    await ctx.addArea(create[1]);
    return 'Área personalizada criada.';
  }
  const candidate = operation?.[2] ?? rename?.[1] ?? position?.[1];
  if (!candidate) return null;
  const key = resolveModule(candidate, ctx.moduleCatalog, ctx.moduleLabels);
  await ctx.configureModule(key, { enabled: operation ? normalize(operation[1]) === 'ativar' : undefined,
    label: rename?.[2], index: position ? Number(position[2]) - 1 : undefined });
  return 'Configuração da área atualizada.';
}
