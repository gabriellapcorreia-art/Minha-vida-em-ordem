import {performance} from 'node:perf_hooks';
import {setTimeout as wait} from 'node:timers/promises';
const root = new URL('../',import.meta.url);
const {createStore} = await import(new URL('src/store.js',root));
const {createPlanner} = await import(new URL('src/planner/store.js',root));
const elapsed = [];
let auth = 0;
let workspace = 0;
let legacy = 0;
for (let sample = 0; sample < 12; sample++) {
  let queued = Promise.resolve();
  const db = { auth:{ getUser() {
    auth++;
    const current = queued.then(async () => {
      await wait(75);
      return {data:{user:{id:'ficticia'}}};
    });
    queued = current.catch(() => {});
    return current;
  }}, from() {
    return {select(){return this;},eq(){return this;},order(){return this;},async range(){
      legacy++;
      await wait(75);
      return {data:[]};
    }};
  }};
  const store = createStore(db,'ficticia');
  const planner = createPlanner(null,store.verifySession,undefined,{async read(){
    workspace++;
    await wait(75);
    return {revision:0,records:{}};
  }});
  const start = performance.now();
  await Promise.all([
    ...['agenda','habitos','habitos_registros'].map(name=>store.list(name)),
    ...['checklists','checklistItems','checklistMarks','rituais'].map(name=>planner.list(name)),
  ]);
  elapsed.push(performance.now() - start);
}
elapsed.sort((a,b)=>a-b);
console.log(JSON.stringify({samples:12,requestDelayMs:75,p50Ms:Math.round((elapsed[5]+elapsed[6])/2),
  p95Ms:Math.round(elapsed[11]),authPerSample:auth/12,workspacePerSample:workspace/12,legacyPerSample:legacy/12}));
