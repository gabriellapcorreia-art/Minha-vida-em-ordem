import { planningImportView } from '../planner/planning-import-view.js';
import { editorialCard } from '../life/highlights.js';
import { UserError } from '../errors.js';
import { dayInZone } from '../domain.js';
import { el, form, edit, values, required, photo } from '../ui.js';
import { line, file } from './fields.js';

export async function profile(ctx) {
  const row = ctx.profile;
  const themeChoice = ctx.personal?.configured ? '' : '<label>Tema<select name="tema"><option value="automatico">Automático</option><option value="claro">Claro</option><option value="escuro">Escuro</option></select></label>';
  const editor = values(form(line('Nome de exibição', 'nome_exibicao', 'text', 'required maxlength="80"') +
    themeChoice +
    line('Fuso horário (ex.: America/Sao_Paulo)', 'fuso_horario', 'text', 'required maxlength="100"') + file,
  'Salvar perfil', async data => {
    const fields = { nome_exibicao: required(data.nome_exibicao), tema: data.tema ?? row.tema, fuso_horario: required(data.fuso_horario) };
    try {
      dayInZone(new Date(), fields.fuso_horario);
    } catch {
      throw new UserError('Informe um fuso válido, como America/Sao_Paulo.');
    }
    if (data.foto.size) fields.foto_path = await ctx.store.upload('fotos-perfil', data.foto);
    const updated = await ctx.store.profile(fields);
    await ctx.profileSaved(updated);
  }), row);
  const links = el('div',null,'life-jumps profile-links');
  for (const [route,label] of [['personalizar','Preferências e aparência'],['backup','Privacidade e cópia de segurança'],['aurora-config','Configurações da Aurora']]) {
    if (!ctx.enabledModules.includes(route)) continue;
    const link = el('a',label,'home-shortcut');
    link.href = '#' + route;
    links.append(link);
  }
  return editorialCard('Meu perfil','perfil', photo(ctx.store, 'fotos-perfil', row.foto_path, 'Foto do perfil', 'avatar'),
    ...(row.nome_exibicao ? [el('p',row.nome_exibicao,'profile-display-name')] : []),edit('Editar perfil',editor),links,...(ctx.planner ? [await planningImportView(ctx)] : []));
}
