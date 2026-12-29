import { normalize } from '../domain.js';

const original = 'planejamento-mestre-2027';
const supplement = 'integracao-operacional-2027-consolidada';
const revision = 'execucao-janeiro-2027-v4';
const windows = [[1,10],[11,17],[18,24],[25,31]];
const day = number => '2027-01-' + String(number).padStart(2,'0');

const existingSteps = [
  [1,'estudos',0],[2,'financeiro',1],[3,'financeiro',2],[4,'financeiro',3],
  [7,'projetos',0],[8,'projetos',1],
];

const newSteps = [
  ['avaliar-estudos','Avaliar a primeira fase e reorganizar os estudos depois do resultado',11,'estudos',1],
  ['consultar-consorcio','Consultar as condições do consórcio',16,'financeiro',1],
  ['organizar-saude-familiar','Organizar as necessidades de saúde da família',56,'filhos',2],
  ['ajustes-app','Identificar ajustes do aplicativo após a primeira semana',96,'projetos',1],
  ['alinhamento-negocio','Alinhar o planejamento estratégico do negócio',22,'projetos',2],
];

function tasksInPhase(tasks,date) {
  return tasks.filter(row=>row.planningWindowStart <= date && date <= row.planningWindowEnd);
}

export function januaryTasks(tasks,route,date) {
  return tasksInPhase(tasks,date).filter(row=>route ? row.operationalRoute === route : !row.planningCondition);
}

export async function prepareJanuaryIntegration(ctx,rituals) {
  const imported = rituals.some(row=>row.kind === 'planejamento-importado' && row.packageKey === supplement && row.complementOf === original);
  if (!imported || rituals.some(row=>row.kind === revision)) return null;
  const pairs = await Promise.all(['projects','tasks','courses','subjects','topics'].map(async kind=>[kind,await ctx.planner.list(kind)]));
  const data = new Map(pairs);
  const changes = [];
  const preview = {linkedSteps:0,newSteps:0,studyItems:0};
  const window = (route,index) => {
    const [start,end] = windows[index];
    return {operationalRoute:route,planningWindowStart:day(start),planningWindowEnd:day(end)};
  };
  const origin = key => data.get('projects').find(row=>row.importPackage === original && row.importYear === 2027 && row.importKey === 'projeto-' + key);
  const add = (kind,fields) => {
    const id = crypto.randomUUID();
    changes.push({kind,id,before:null,fields:{...fields,importPackage:revision,importYear:2027}});
    return id;
  };
  for (const [key,route,phase] of existingSteps) {
    const task = data.get('tasks').find(row=>row.importPackage === supplement && row.importYear === 2027 && row.importKey === 'tarefa-operacional-' + key);
    if (!task || task.operationalRoute || task.planningWindowStart || task.deadline) continue;
    changes.push({kind:'tasks',id:task.id,before:task,fields:window(route,phase)});
    preview.linkedSteps++;
  }
  for (const [key,name,projectKey,route,phase] of newSteps) {
    const project = origin(projectKey);
    if (!project || data.get('tasks').some(row=>row.project === project.id &&
      (row.importKey === key || normalize(row.name ?? '') === normalize(name)))) continue;
    add('tasks',{name,project:project.id,importKey:key,state:'aberta',priority:'normal',...(key === 'avaliar-estudos' ? {planningCondition:'Após o resultado oficial'} : {}),...window(route,phase)});
    preview.newSteps++;
  }
  const exam = origin(11);
  if (exam && !data.get('courses').some(row=>row.project === exam.id || /\boab\b/.test(normalize(row.name ?? '')))) {
    const course = add('courses',{name:'OAB · primeira fase',project:exam.id});
    for (const name of ['Ética','Direito Penal','Processo Penal','Direito Constitucional']) {
      const subject = add('subjects',{name,course});
      add('topics',{name:'Revisão e questões',subject,state:'novo'});
      preview.studyItems++;
    }
  }
  if (!changes.length) return null;
  const identity = {kind:revision};
  changes.push({kind:'rituais',id:crypto.randomUUID(),identity,before:null,fields:identity});
  return {changes,preview,checks:pairs.map(([kind,rows])=>({kind,filter:{},rows}))};
}
