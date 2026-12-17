import { editorialCard } from '../life/highlights.js';
import { UserError } from '../errors.js';
import { dayInZone } from '../domain.js';
import { form, edit, values, required, photo } from '../ui.js';
import { line, file } from './fields.js';

export function profile(ctx) {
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
  return editorialCard('Meu perfil','perfil',photo(ctx.store, 'fotos-perfil', row.foto_path, 'Foto do perfil', 'avatar'), edit('Editar perfil',editor));
}
