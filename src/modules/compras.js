import { editorialCard, statTiles } from '../life/highlights.js';
import { syncWishAcquisition } from '../planner/wellbeing.js';
import { el, form, card, list, edit, values, required, checkbox } from '../ui.js';
import { name, category, line, area, optional, sorted, entry } from './fields.js';

export async function shopping(ctx) {
  const { store: db, saved } = ctx;
  const rows = await db.list('compras');
  const editor = row => values(form(name + category +
    line('Quantidade', 'quantidade', 'number', 'required min="0.01" step="0.01"') +
    line('Unidade', 'unidade', 'text', 'maxlength="40"') +
    line('Preço estimado (R$)', 'valor_estimado', 'number', 'min="0" step="0.01"') +
    area('Observação', 'observacao'), row ? 'Salvar item' : 'Adicionar item', async data => {
    const payload = { nome: required(data.nome), categoria: optional(data.categoria) ?? 'Outros',
      quantidade: Number(data.quantidade), unidade: optional(data.unidade) ?? 'unidade',
      valor_estimado: data.valor_estimado === '' ? null : Number(data.valor_estimado),
      observacao: optional(data.observacao) };
    if (row) await db.update('compras', row.id, payload);
    else await db.add('compras', payload);
    await saved('Item salvo.');
  }), row ?? { quantidade: 1, unidade: 'unidade', categoria: 'Outros' });
  const active = sorted(rows.filter(row => !row.arquivado),'nome').sort((a,b) => Number(a.comprado) - Number(b.comprado));
  const renderItem = row => {
    const node = entry();
    node.append(checkbox(row.nome, row.comprado, async checked => {
      const fields = {comprado:checked,data_compra:checked ? new Date().toISOString() : null};
      const plan = {changes:[]};
      if (ctx.enabledModules.includes('desejos') && ctx.planner.canCommitMixed) await syncWishAcquisition(ctx,row,checked,plan,fields.data_compra);
      if (plan.changes.length) {
        await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,[{table:'compras',id:row.id,before:row,fields}]);
      } else await db.update('compras',row.id,fields);
      await saved('Lista atualizada.');
    }), el('p', [row.quantidade + ' ' + (row.unidade ?? ''), row.categoria,
      row.valor_estimado == null ? null : Number(row.valor_estimado).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
      row.observacao].filter(Boolean).join(' · '), 'muted'), edit('Editar item', editor(row)));
    return node;
  };
  const categories = [...new Set(active.map(row => row.categoria || 'Outros'))].sort((a,b) => a.localeCompare(b,'pt-BR'));
  const items = categories.length ? categories.flatMap(label => [
    el('h3',label,'shopping-category'),list(active.filter(row => (row.categoria || 'Outros') === label),'',renderItem),
  ]) : [el('p','Sua lista está livre. Adicione o primeiro item quando precisar.')];
  const quick = form('<label>Incluir rapidamente<input name="item" required maxlength="150"></label>', 'Incluir na lista', async data => {
    await db.add('compras',{nome:required(data.item),categoria:'Outros',quantidade:1,unidade:'unidade'});
    await saved('Item salvo.');
  });
  const dashboard = editorialCard('Sua lista','compras',statTiles([['Pendentes',active.filter(row => !row.comprado).length],
    ['Comprados',active.filter(row => row.comprado).length]]),quick);
  dashboard.classList.add('shopping-dashboard');
  const checklist = card('Itens por categoria',...items);
  checklist.classList.add('shopping-checklist');
  return [dashboard,checklist,card('Novo item',editor())];
}
