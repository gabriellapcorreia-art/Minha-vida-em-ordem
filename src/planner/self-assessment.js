import { normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { card, el, entry, list, line, area, select, editForm, fromStore } from './fields.js';
import { advanceMonth } from '../life/operations.js';
import { localDay } from '../life/highlights.js';

const dimensions = {
  'Autoestima física':'Autoestima física','Autoestima emocional':'Autoestima emocional',
  'Autoestima intelectual':'Autoestima intelectual','Autoestima nos relacionamentos':'Autoestima nos relacionamentos',
  Autoconfiança:'Autoconfiança',Disciplina:'Disciplina',Constância:'Constância',
  'Organização mental':'Organização mental','Desenvolvimento intelectual':'Desenvolvimento intelectual',
  Autonomia:'Autonomia','Posicionamento pessoal':'Posicionamento pessoal',outra:'Outra dimensão',
};

export function assessmentComparison(records, item) {
  return records.filter(row => row.id !== item.id && normalize(row.dimension) === normalize(item.dimension) &&
    row.effective < item.effective).sort((a,b) => b.effective.localeCompare(a.effective))[0];
}

export async function selfAssessment(ctx) {
  const [rituals,habits] = await Promise.all([ctx.planner.list('rituais'),fromStore(ctx,'habitos','habitos')]);
  const records = rituals.filter(row => row.kind === 'autoavaliacao').sort((a,b) => b.effective.localeCompare(a.effective));
  const settings = rituals.find(row => row.kind === 'preferencia-autoavaliacao');
  const frequencies = {nenhuma:'Sem frequência',semanal:'Semanal',mensal:'Mensal',trimestral:'Trimestral'};
  const pace = editForm('Frequência das minhas avaliações',
    select('Frequência pessoal','frequency',frequencies),'Salvar frequência',{frequency:settings?.frequency ?? 'nenhuma'},async data => {
      if (!Object.hasOwn(frequencies,data.frequency)) throw new UserError('Confira a frequência escolhida.');
      const id = settings?.id ?? crypto.randomUUID();
      const identity = {kind:'preferencia-autoavaliacao'};
      await ctx.planner.commitAurora(crypto.randomUUID(),[{kind:'rituais',id,identity,before:settings ?? null,
        fields:{id,...identity,frequency:data.frequency}}]);
      await ctx.saved('Frequência guardada.');
    });
  const last = records.find(row => row.effective <= ctx.today)?.effective;
  const next = last && (settings?.frequency === 'semanal' ?
    new Date(Date.parse(last) + 7 * 86400000).toISOString().slice(0,10) :
    settings?.frequency === 'mensal' ? advanceMonth(last,1) : settings?.frequency === 'trimestral' ? advanceMonth(last,3) : '');
  const active = new Map(habits.filter(row => row.ativo !== false).map(row => [row.id,row.nome]));
  const ratingForm = editForm('Registrar minha percepção',
    select('Dimensão','dimension',dimensions) + line('Nome da dimensão personalizada','custom','text','maxlength="100"') +
    line('Data da reflexão','day','date','required max="' + ctx.today + '"') +
    line('Sua avaliação (0 a 10)','rating','number','required min="0" max="10" step="1"') +
    area('O que percebi','reflection') + area('Que situação mostra isso?','evidence') +
    select('Hábito associado','habit',active,'Sem vínculo'),
    'Guardar percepção',{day:ctx.today},async data => {
      const dimension = data.dimension === 'outra' ? data.custom.trim() : dimensions[data.dimension];
      const rating = Number(data.rating);
      if (!dimension || dimension.length > 100 || data.rating === '' || !Number.isInteger(rating) || rating < 0 || rating > 10 ||
          !/^\d{4}-\d\d-\d\d$/.test(data.day) || data.day > ctx.today || data.habit && !active.has(data.habit)) {
        throw new UserError('Confira a dimensão, a data, a sua nota e o hábito escolhido.');
      }
      const previous = records.find(row => row.effective === data.day && normalize(row.dimension) === normalize(dimension));
      const id = previous?.id ?? crypto.randomUUID();
      const identity = {kind:'autoavaliacao',effective:data.day,dimensionKey:normalize(dimension)};
      await ctx.planner.commitAurora(crypto.randomUUID(),[{kind:'rituais',id,identity,before:previous ?? null,fields:{
        id,...identity,dimension,rating,reflection:data.reflection.trim().slice(0,2000),evidence:data.evidence.trim().slice(0,2000),habit:data.habit,
      }}]);
      await ctx.saved('Percepção guardada.');
    });
  return card('Como tenho me sentido',el('p','Uma pausa para registrar sua própria percepção. Você pode voltar aqui quando fizer sentido.','muted'),
    ...(next ? [el('p','Próxima reflexão sugerida: ' + localDay(next),'muted')] : []),pace,ratingForm,list(records,'Quando quiser, guarde a primeira percepção.',row => {
      const item = entry(row.dimension);
      const previous = assessmentComparison(records,row);
      item.append(el('p',localDay(row.effective) + ' · Minha percepção: ' + row.rating + '/10'),
        ...(previous ? [el('p','Em ' + localDay(previous.effective) + ' você registrou ' + previous.rating + '/10.','muted')] : []),
        ...(row.reflection ? [el('p',row.reflection)] : []),...(row.evidence ? [el('p',row.evidence)] : []),
        ...(active.has(row.habit) ? [el('small','Hábito associado: ' + active.get(row.habit))] : []));
      return item;
    },'entries life-compact-timeline'));
}
