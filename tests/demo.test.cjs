const vm=require('vm'),assert=require('assert');
const appScripts = require('./load-app.cjs')(process.argv[2]);
function boot(initial){
 const store=new Map(initial?[['agenteval_ac_four_v1',JSON.stringify(initial)]]:[]);
 const el=()=>({innerHTML:'',textContent:'',value:'',style:{},dataset:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},setAttribute(){},removeAttribute(){},querySelectorAll(){return []},focus(){},appendChild(){},remove(){}});
 const nodes=new Map(); const context={crypto:require('node:crypto').webcrypto,console,Date,Math,JSON,Number,String,Object,Array,Set,Blob,URL,confirm:()=>true,setTimeout:()=>0,clearTimeout(){},sessionStorage:{getItem:()=>'1'},window:{addEventListener(){}},document:{body:el(),addEventListener(){},getElementById(id){if(!nodes.has(id))nodes.set(id,el());return nodes.get(id)},querySelector(){return el()},querySelectorAll(){return []},createElement:el},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 vm.createContext(context);appScripts.run(context);return {run:s=>vm.runInContext(s,context),store,nodes};
}
const test=require('node:test');
const plain=value=>JSON.parse(JSON.stringify(value));
const realIds=['REAL-browsecomp-20261211_150428','REAL-researchrubrics-20261211_152611'];
test('real imports preserve native scores and full trajectories without invented human results',()=>{
 const app=boot();
 realIds.forEach((id,i)=>{
  const run=plain(app.run(`wbRun('${id}')`)),t=run.tasks[0];
  assert.equal(run.source,'real');assert.equal(run.tasks.length,1);
  assert.equal(run.score,i?0.5116279069767442:1);
  assert.equal(t.steps.length,i?17:32);assert(t.prompt);assert(t.finalAnswer);
  assert.equal(app.run(`wbMachineValid(wbRun('${id}').tasks[0])`),true);
  assert.equal(app.run(`wbExecutionAnomaly(wbRun('${id}').tasks[0])`),false);
  assert.equal(app.run(`wbBatchProgress(wbActiveBatch(wbRun('${id}'))).valid`),0);
  assert.ok(!Object.hasOwn(run,'final'));
  assert(Object.keys(run.original.sourceFiles).length>=12);
  for(const call of [`wbOpenRun('${id}')`,`wbTaskTab('logs')`,`wbOpenResult('${id}')`,`wbOpenTask('${id}',wbRun('${id}').tasks[0].taskKey)`])app.run(call);
 });
 const scalar=app.run(`wbRun('${realIds[1]}').tasks[0]`);
 assert.equal(scalar.correct,null);assert(!scalar.groundTruth);
 assert.equal(app.run(`wbTaskMachine(wbRun('${realIds[1]}').tasks[0])`),'51.16');
});
test('real imports cannot be advanced by simulated execution',()=>{
 const app=boot();for(const id of realIds){
  const before=app.run(`JSON.stringify(wbRun('${id}'))`);
  app.run(`wbComplete('${id}');wbAdvanceRun(runById('${id}'))`);
  assert.equal(app.run(`JSON.stringify(wbRun('${id}'))`),before);
 }
});
test('real import and schema-two upgrade are idempotent and preserve local work',()=>{
 const app=boot();
 app.run(`wbRun('${realIds[0]}').original.name='local edit';wbImportReal(state);wbImportReal(state)`);
 const reloaded=boot(plain(app.run('state')));
 assert.equal(reloaded.run('state.runs.length'),5);
 assert.equal(reloaded.run(`wbRun('${realIds[0]}').name`),'local edit');
 assert.equal(reloaded.run('state.humanBatches.length'),5);
});

test('历史中断记录保留原始日志和进度，未执行完的题目不参与计分',()=>{
 const app=boot();
 const saved=plain(app.run('state'));
 const record={id:'legacy-run',source:'demo',name:'旧记录',bench:'browsecomp',status:'已取消',progress:{done:1,total:2},
   tasks:[{taskId:'1',taskKey:'a',state:'completed',correct:false},{taskId:'2',taskKey:'b',state:'cancelled'}],
   events:[{text:'用户取消运行'}]};
 saved.runs.push(record);
 const {run,nodes}=boot(saved);
 run("const old=wbRun('legacy-run');view.wbStatus='执行失败';navTo('runs')");
 assert.equal(run("wbList('runs').rows.find(r=>r.id===old.id).status"),'执行失败');
 assert.equal(run("wbHasReport(old)"),false);
 assert.equal(run("wbCanDeleteRun(old.original)"),true);
 assert.equal(run("wbTaskProgress(old).done"),1);
 assert.equal(run("old.tasks.map(t=>wbSampleGroup(t).label).join()"),'已完成,未记录');
 assert.deepEqual(plain(run("old.original.events")),record.events);
 assert.equal(run("old.original.status"),record.status);
 run("wbOpenRun(old.id)");
 assert.doesNotMatch(nodes.get('pageBody').innerHTML,/已取消|停止任务|取消任务/);
 assert.match(nodes.get('pageHeader').innerHTML,/查看日志/);
});
