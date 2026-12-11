import { modules } from './views.js';

export const productDefaults = Object.freeze({
  name: 'Minha Vida em Ordem',
  title: 'Minha Vida em Ordem — 2027',
  enabledModules: Object.freeze([...modules.keys()]),
});

export function configureProduct({
  name = productDefaults.name,
  title = productDefaults.title,
  enabledModules = productDefaults.enabledModules,
} = {}) {
  return {
    name,
    title,
    enabledModules: [...new Set(['inicio', ...enabledModules])].filter(key => modules.has(key)),
  };
}
