import { planningImportView } from '../planner/planning-import-view.js';
import { editorialCard } from '../life/highlights.js';
import { UserError } from '../errors.js';
import { dayInZone } from '../domain.js';
import { el, card, form, edit, values, required, photo } from '../ui.js';
import { line, file } from './fields.js';

export function profileIdentity(ctx) {
  const row = ctx.profile;
  const themeChoice = ctx.personal?.configured ? '' : '<label>Tema<select name="tema"><option value="automatico">Automático</option><option value="claro">Claro</option><option value="escuro">Escuro</option></select></label>';
  const editor = values(form(line('Nome de exibição', 'nome_exibicao', 'text', 'required maxlength="80"') +
    themeChoice +
    line('Fuso horário', 'fuso_horario', 'text', 'required maxlength="100"') + file,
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
  const zoneInput = editor.elements.fuso_horario;
  const useDeviceZone = el('button','Usar o fuso deste aparelho','quiet');
  useDeviceZone.type = 'button';
  const zoneDescription = el('p',null,'muted');
  zoneDescription.setAttribute('aria-live','polite');
  function showZone() {
    try {
      const display = new Intl.DateTimeFormat('pt-BR',{
        timeZone:zoneInput.value,hour:'2-digit',minute:'2-digit',timeZoneName:'long',
      }).format(new Date());
      zoneDescription.textContent = 'Hora neste fuso: ' + display + '.';
    } catch {
      zoneDescription.textContent = 'Confira o fuso ou use o do seu aparelho.';
    }
  }
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  useDeviceZone.hidden = !deviceZone;
  useDeviceZone.onclick = () => { zoneInput.value = deviceZone; showZone(); };
  zoneInput.addEventListener('change',showZone);
  zoneInput.closest('label').after(zoneDescription,useDeviceZone);
  showZone();

  const photoInput = editor.elements.foto;
  const preview = el('img',null,'avatar');
  preview.alt = 'Prévia da nova foto de perfil';
  preview.hidden = true;
  photoInput.closest('label').after(preview);
  photoInput.addEventListener('change',() => {
    const file = photoInput.files[0];
    preview.hidden = true;
    preview.removeAttribute('src');
    if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (photoInput.files[0] === file) preview.src = reader.result;
    };
    preview.onload = () => { preview.hidden = false; };
    reader.readAsDataURL(file);
  });

  const identity = el('div',null,'profile-identity');
  const portrait = row.foto_path ? photo(ctx.store,'fotos-perfil',row.foto_path,'Foto do perfil','avatar') :
    el('span',(row.nome_exibicao || ctx.personal?.nickname || 'P').trim().charAt(0).toLocaleUpperCase('pt-BR'),'profile-initial');
  identity.append(portrait,el('strong',row.nome_exibicao || 'Identidade e preferências','profile-display-name'));
  const profileCard = editorialCard('Meu perfil','perfil',identity,edit('Editar perfil',editor));
  profileCard.classList.add('profile-editorial');
  return profileCard;
}

export async function profile(ctx) {
  const links = el('div',null,'life-jumps profile-links');
  for (const [route,label] of [['personalizar','Preferências e aparência'],['backup','Privacidade e cópia de segurança'],['aurora-config','Configurações da Aurora']]) {
    if (!ctx.enabledModules.includes(route)) continue;
    const link = el('a',label,'home-shortcut');
    link.href = '#' + route;
    links.append(link);
  }
  return [profileIdentity(ctx),card('Preferências e dados',links,...(ctx.planner ? [await planningImportView(ctx)] : []))];
}
