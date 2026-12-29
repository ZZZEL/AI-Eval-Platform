const vm=require('vm'),assert=require('assert');
const appScripts = require('./load-app.cjs')(process.argv[2]);
function boot(initial){
 const store=new Map(initial?[['agenteval_ac_four_v1',JSON.stringify(initial)]]:[]);
 const el=()=>({innerHTML:'',textContent:'',value:'',style:{},dataset:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},setAttribute(){},removeAttribute(){},querySelectorAll(){return []},focus(){},appendChild(){},remove(){}});
 const nodes=new Map(); const context={crypto:require('node:crypto').webcrypto,console,Date,Math,JSON,Number,String,Object,Array,Set,Blob,URL,confirm:()=>true,setTimeout:()=>0,clearTimeout(){},sessionStorage:{getItem:()=>'1'},window:{addEventListener(){}},document:{body:el(),addEventListener(){},getElementById(id){if(!nodes.has(id))nodes.set(id,el());return nodes.get(id)},querySelector(){return el()},querySelectorAll(){return []},createElement:el},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 vm.createContext(context);appScripts.run(context);return {run:s=>vm.runInContext(s,context),store,nodes};
}
// Keep a zero, a partial score and a missing submission distinct on a weighted question.
{
 const {run}=boot();
 run(`const tour=wbRun('SIM-THREE-BENCH-24'),b=wbActiveBatch(tour);
 const task=tour.tasks.find(t=>t.benchmarkId==='researchrubrics');
 const scores=()=>wbGradeScores(task,b);
 const review={averageCount:2,ratings:{items:{value:1},budget:{value:0.5},plan:{value:0}}};`);
 assert.match(run('scores()'),/评分维度.*裁判评分.*专家评分.*总分.*100[.]00.*—.*费用规划.*5 \/ 5.*风险管理.*1 \/ 1/s);
 run('b.reviews[task.taskKey]=review');
 assert.match(run('scores()'),/专家评分 · 均分.*58[.]33.*3[.]5 \/ 5.*0 \/ 1/s);
 assert.match(run('wbGradeScores({...task,state:"failed"},b)'),/专家评分.*执行失败.*58[.]33.*3[.]5 \/ 5.*0 \/ 1/s);
 run('delete b.reviews[task.taskKey]');
 assert.doesNotMatch(run('scores()'),/58[.]33|3[.]5 \/ 5/);
}
// New single- and multi-benchmark runs must persist the same dimensions as the sample bank.
for(const multi of [false,true]){
 const {run}=boot();
 run(`openRunWizardForBench('deepresearch_bench');wiz.name='新建多维评分';
   if(${multi})wbConfigureBench(1,'researchrubrics');
   submitRunWizard();wbComplete(view.runId);
   const item=wbRun(view.runId),ledger=wbActiveBatch(item),scopes=wbBenchScopes(item);`);
 assert.equal(run('scopes.length'),multi?2:1);
 assert(run('scopes.every(s=>s.valid.length===8&&s.score.main===wbJudgeScore(wbMean(s.tasks.map(t=>t.machineMetrics.score))).main)'));
 assert(run('item.tasks.every(t=>wbAlignedRubrics(wbRubric(ledger,t.taskKey),t.humanRubric))'));
 assert.match(run('wbGradeScores(item.tasks[0],ledger)'),/总分.*全面性.*洞察力.*指令遵循.*可读性/s);
 if(multi)assert.match(run('wbGradeScores(scopes[1].tasks[0],ledger)'),/总分.*费用规划.*风险管理/s);
}
// Model and benchmark entry points share one dialog and preserve the caller's draft.
{
 const {run,nodes}=boot();
 for(const [kind,id] of [['Model','state.models[0].id'],['Bench','BENCHMARKS[0][0]']]){
  for(const create of [true,false]){
   run(create?`openRegister${kind}Sheet()`:kind==='Model'?`openRegisterModelSheet('demo-text')`:kind==='Bench'?`openRegisterBenchSheet(${id})`:`open${kind}Sheet(${id})`);
   assert.match(nodes.get('sheetBody').innerHTML,/class="wb-resource-dialog"/);
   const footer=nodes.get('sheetFoot').innerHTML;
   if(create||kind==='Model')assert.match(footer,new RegExp(`取消.*submitRegister${kind}.*保存`));
   else if(kind==='Bench')assert.equal(footer,'');
   else assert.match(footer,/基于此模型添加|发起运行|新建评测/);
   run('UI.closeSheet()');
  }
 }
 run(`state.models=[];openRunWizardForBench('gdpval_ac');wiz.name='保留草稿';openRegisterModelSheet()`);
 run(`document.getElementById('rgName').value='新模型';document.getElementById('rgId').value='demo-1';document.getElementById('rgEndpoint').value='https://example.test';document.getElementById('rgKey').value='MODEL_KEY';document.getElementById('resourceDraft').verified=currentConnection();submitRegisterModel()`);
 assert.equal(run('view.module'),'create');
 assert.equal(run('wiz.judgeId'),run('state.models[0].id'));assert(run('agentById(wiz.imageId).builtin'));
 assert.equal(run('wiz.name'),'保留草稿');
 assert.equal(run('wbSnapshot().environment'),'docker');
 assert.equal(run('wiz.bench'),'gdpval_ac');
}
const app=boot();
assert.equal(app.run('view.module'),'runs');
assert.doesNotMatch(app.nodes.get('navDrawer').innerHTML+app.nodes.get('topBreadcrumb').innerHTML,/工作台|overview/);
const ids=app.run('state.runs.map(r=>r.id)');
assert.equal(ids.length,5);
for(const id of ids){
 for(const action of [`wbOpenRun('${id}')`,`wbTaskTab('results')`,`wbTaskTab('logs')`,`wbOpenResult('${id}')`,`wbOpenTask('${id}',wbRun('${id}').tasks[0].taskKey)`])app.run(action);
}
for(const [id,value,steps] of [['REAL-browsecomp-20261211_150428',1,32],['REAL-researchrubrics-20261211_152611',0.5116279069767442,17]]){
 assert.equal(app.run(`wbRun('${id}').score`),value);
 assert.equal(app.run(`wbRun('${id}').tasks[0].steps.length`),steps);
 assert.equal(app.run(`wbMachineValid(wbRun('${id}').tasks[0])`),true);
 const before=app.run(`JSON.stringify(wbRun('${id}'))`);
 app.run(`wbComplete('${id}');wbAdvanceRun(runById('${id}'))`);
 assert.equal(app.run(`JSON.stringify(wbRun('${id}'))`),before);
}
app.run("navTo('runs')");assert(![...app.nodes.values()].map(n=>n.innerHTML).join('').includes('aria-label="运行来源"'));
app.run("navTo('results')");assert(![...app.nodes.values()].map(n=>n.innerHTML).join('').includes('aria-label="结果来源"'));
console.log('PASS: four real runs, all evidence routes, native metrics, immutable imported results, source filters removed');

for(const [status,count,expected] of [
 ['已完成',1,['详情','结果','删除']],['已完成',0,['详情','删除']],
 ['待执行',0,['详情']],['运行中',1,['详情']],['执行失败',1,['详情','删除']]
]){
 const row=app.run(`UI.cell(wbRunColumns().at(-1).value({id:'demo',source:'demo',status:'${status}',tasks:Array(${count})}),'actions')`);
 assert.deepEqual(Array.from(row.matchAll(/<button [^>]*>(.*?)<[/]button>/g),m=>m[1]),expected);
}
// Exercise the shared component contract through actual list and detail routes.
function checkRows(markup, expected = []) {
 const table=markup.match(/<table class="m3-table"[\s\S]*?<\/table>/)?.[0];
 assert(table,'expected the shared data table');
 const headers=Array.from(table.split('</thead>')[0].matchAll(/<th [^>]*>(.*?)<\/th>/g),m=>m[1].replace(/<[^>]*>/g,''));
 if(table.includes('aria-label="专家进度"')){
   assert.deepStrictEqual(headers,['编号','姓名','题目','进度','状态','更新时间','操作']);
   assert.doesNotMatch(table,/wbOpenBatchResult|评分状态|评分覆盖|评审结果/);
 }else if(headers[0]==='任务名称'&&headers.includes('执行状态'))assert.deepStrictEqual(headers,['任务名称','被测对象','评测集',...(headers.includes('已分发')?['题目','已分发']:[]),'进度','执行状态','发起时间','完成时间','操作']);
 for(const label of expected)assert(headers.includes(label),`missing column ${label}`);
 const rows=Array.from(table.matchAll(/<tr>([\s\S]*?)<\/tr>/g),m=>m[1]).slice(1);
 assert(rows.length);
 for(const row of rows){
  assert.equal((row.match(/<td /g)||[]).length,headers.length);
  assert(!/<(?:div|br|p|details|section)\b/.test(row),'stacked content in table row');
  for(const button of row.matchAll(/<button [^>]*class="([^"]*)"/g))assert.match(button[1],/^(m3-btn m3-btn-link|m3-cell)$/);
  if(headers.includes('操作'))assert.match(row,/<td class="col-actions"><span class="m3-actions"><button /);
 }
 return rows.length;
}
for(const [id,headers] of Object.entries({
 runs:['任务名称','被测对象','评测集','题目','已分发','进度','执行状态','发起时间','完成时间'],
 results:['任务名称','被测对象','评测集','题目','裁判评分','专家评分','更新时间'],reviews:['编号','姓名','题目','进度','状态','更新时间','操作'],
 models:['模型名称','模型 ID','模态','连通状态','测试时间'],images:['智能体名称','接入方式','模态','连通状态','测试时间'],benchmarks:['来源','能力维度','模态','题目','裁判类型']
})){
 if(id==='models')app.run(`state.models.push({id:'list-test',name:'列表测试',custom:true,modelId:'test'})`);
 if(id==='reviews')app.run(`{const r=wbResultRuns()[0];wbDispatches=[{id:'JOB1',runId:r.id,keys:[r.tasks[0].taskKey],reviews:{}}]}`);
 app.run(`navTo('${id}')`);
 const resourceLabel={benchmarks:'评测集',models:'模型'}[id];
 if(resourceLabel){
  assert.equal(app.run(`wbList('${id}').label`),resourceLabel);
  assert(app.nodes.get('navDrawer').innerHTML.includes(`title="${resourceLabel}"`));
  assert(app.nodes.get('topBreadcrumb').innerHTML.includes(`>${resourceLabel}</strong>`));
 }
 const count=checkRows(app.nodes.get('pageBody').innerHTML,[...headers,'操作']);
 assert.equal(count,app.run(`wbList('${id}').rows.length`));
 const header=app.nodes.get('pageHeader').innerHTML;
 assert.equal((header.match(/class="m3-list-toolbar"/g)||[]).length,1);
 assert.equal((header.match(/type="search"/g)||[]).length,1);
 assert.equal((header.match(/<select /g)||[]).length,['runs','models','results'].includes(id)?1:['reviews','benchmarks','images'].includes(id)?2:0);
 if(id==='runs')assert.match(header,/aria-label="执行状态"/);
 assert.equal((header.match(/m3-btn-filled/g)||[]).length,id==='results'||id==='reviews'?0:1);
 assert.doesNotMatch(header,/role="status"|共 \d|wb-run-count|wb-toolbar-meta/);
 assert.doesNotMatch(header,/重置/);
 if(['models','images','benchmarks'].includes(id))assert.doesNotMatch(app.nodes.get('pageBody').innerHTML,/openModelSheet|<td class="col-text"><button/);
 else assert.match(app.nodes.get('pageBody').innerHTML,/<td class="col-(?:text|name)"><button [^>]+m3-btn-link/);
 app.run(`wbUpdateList(wbList('${id}').search[0],'__no_matches__')`);
 assert.equal(app.nodes.get('pageHeader').innerHTML,header);
 assert.doesNotMatch(app.nodes.get('pageBody').innerHTML,/<tbody>/);
 app.run(`wbUpdateList(wbList('${id}').search[0],'')`);
 assert.equal(checkRows(app.nodes.get('pageBody').innerHTML),count);
 if(id==='reviews')app.run('wbDispatches=[]');
 if(id==='models')app.run(`state.models.pop()`);
}
{
 const {run,nodes}=boot();
 const check=()=>assert.doesNotMatch(nodes.get('pageBody').innerHTML,/判定结果|通过率|题目判定分布|评分通过|未通过|通过阈值|>通过</);
 for(const [id,bench] of run(`wbResultRuns().flatMap(r=>wbBenchScopes(r).map(s=>[r.id,s.id]))`)){
  run(`wbOpenResult('${id}','machine','${bench}')`);check();
  run(`wbResultView('sample')`);check();
  run(`wbOpenTask('${id}',wbBenchScopes(wbRun('${id}')).find(s=>s.id==='${bench}').tasks[0].taskKey)`);check();run('wbTaskClose()');
 }
}
{
 const {run,nodes}=boot(),page=()=>nodes.get('pageBody').innerHTML;
 run(`wbOpenResult('SIM-THREE-BENCH-24')`);
 assert.doesNotMatch(page(),/有效题目|题平均|wb-bench-foot|逐题得分|题目评分明细|得分分布|专家评审进度|已评 \d|原始得分|失分 \d+ 项/);
 run(`wbResultView('sample')`);
 assert.equal((page().match(/>详情</g)||[]).length,24);
 assert.deepEqual([...page().split('</thead>')[0].matchAll(/<th [^>]*>(.*?)<\/th>/g)].map(m=>m[1]),['题目 ID','题目内容','总分','操作']);
 assert.equal((page().match(/class="wb-set-row"/g)||[]).length,3);
 run(`view.analysis.collapsed=['browsecomp'];renderApp()`);
 assert.equal((page().match(/>详情</g)||[]).length,16);
 run(`wbResetSamples()`);
 assert.match(page(),/裁判 · 100\.00.*裁判 · 0\.00/s);
 assert.doesNotMatch(page(),/>正确<|>错误<|未评审|已评审/);
 run(`wbDrillSamples('browsecomp');wbOpenTask(view.runId,wbRun(view.runId).tasks[1].taskKey)`);
 assert.doesNotMatch(nodes.get('pageHeader').innerHTML,/上一题|下一题|wbStepSample/);
 assert.match(page(),/wb-grade-header.*评分详情.*wb-business-pager.*上一题.*2 [/] 8.*下一题.*wb-grade-info/s);
 assert.match(page(),/裁判评分.*<strong>错误/s);
 run(`wbTaskClose();wbResetSamples()`);assert.equal((page().match(/>详情</g)||[]).length,8);
 run(`wbChooseScope('browsecomp')`);assert.match(page(),/裁判 · 100\.00.*专家 · —/s);assert.doesNotMatch(page(),/wb-set-row|>答案正确性</);assert.doesNotMatch(page(),/专家评分与备注|>来源</);
 run(`wbChooseScope('deepresearch_bench')`);assert.doesNotMatch(page(),/答案正确性/);assert.match(page(),/洞察力/);
 assert.doesNotMatch(page(),/全部维度|全部分数|分组汇总/);
 assert.match(page(),/选择评测集.*全面性.*洞察力.*指令遵循.*可读性/s);
 assert.doesNotMatch(page(),/aria-sort|wb-run-sort|wbScoreOption\(&#39;ascending/);
 run(`wbScoreOption('query','deepresearch_bench-sample-002')`);
 assert.equal((nodes.get('wbScoreRows').innerHTML.match(/>详情</g)||[]).length,1);
 run(`wbResetSamples()`);
 run(`const graded=wbRun(view.runId).tasks.find(t=>t.taskId==='deepresearch_bench-sample-001');wbOpenTask(view.runId,graded.taskKey)`);
 assert.match(page(),/评分明细.*评分维度.*裁判评分.*专家评分.*总分.*87[.]50.*<strong>—<\/strong>.*全面性.*90[.]00.*洞察力.*80[.]00.*指令遵循.*95[.]00.*可读性.*85[.]00/s);
 assert.equal((page().match(/<td>—<\/td>/g)||[]).length,4);
 assert.match(page(),/真实回答[\s\S]*未提供参考答案[\s\S]*用户提问[\s\S]*助手回答[\s\S]*<h4>社区图书馆使用情况<\/h4>[\s\S]*<strong>可能原因<\/strong>[\s\S]*Sage-A1\.5/);
 assert.doesNotMatch(page(),/四项等权平均/);assertScoreOnly(nodes);
 assert.doesNotMatch(page(),/评分依据|裁判评语|wb-result-evidence|评分题目/);
 for(const d of run('graded.humanRubric.dimensions'))if(d.criterion)assert(!page().includes(d.criterion));
 assert.doesNotMatch(page(),/<details|wb-grade-review|wb-grade-manual|## 社区|\*\*可能原因/);
 run('wbStepSample(1)');assert.match(page(),/城市绿道[\s\S]*50\.00/);assert.doesNotMatch(page(),/社区图书馆/);
 assert.match(run(`wbSampleGrading({...graded,state:'failed'},wbRun(view.runId))`),/执行失败/);
 assert.doesNotMatch(run(`wbSampleGrading({...graded,state:'failed'},wbRun(view.runId))`),/87\.50|裁判评语/);
 assert.match(run(`wbSampleGrading({...graded,finalAnswer:'<button>示例</button>'},wbRun(view.runId))`),/&lt;button&gt;示例&lt;\/button&gt;/);
}
{
 const {run,nodes}=boot(),page=()=>nodes.get('pageBody').innerHTML;
 run(`navTo('results');wbUpdateList('resultSearch','sim-three-bench')`);
 assert.equal(run(`wbList('results').rows.length`),1);
 assert.deepEqual(Array.from(run(`wbList('results').filters.map(f=>f.key)`)),['resultBench']);
 run(`wbOpenResult('SIM-THREE-BENCH-24');wbDrillSamples('browsecomp');wbOpenTask(view.runId,wbRun(view.runId).tasks[0].taskKey)`);
 assert.match(page(),/wb-answer-switch[\s\S]*真实回答[\s\S]*参考答案[\s\S]*wb-golden[\s\S]*武汉/);
 assert.equal(run(`wbGoldenAnswer({groundTruth:'评分要求：与原文一致'})`),null);
 assert.equal(run(`wbGoldenAnswer(wbRuns().find(r=>r.benchmark==='gdpval_ac').tasks[0])`),null);
 assert.equal(run(`wbGoldenAnswer({goldenAnswer:'原文',machineItems:{}})`),'原文');
 assert.equal(run(`wbGoldenAnswer(wbRuns().find(r=>r.source==='real'&&r.benchmark==='browsecomp').tasks[0])`),'1988-96');
}
const reports=boot();
reports.run("navTo('results')");
assert.doesNotMatch(reports.nodes.get('pageBody').innerHTML,/结果状态|评测集版本/);
reports.run("state.runs[0].snapshot={...state.runs[0].snapshot,benchmarkVersion:'v1'};renderApp()");
assert.doesNotMatch(reports.nodes.get('pageBody').innerHTML,/评测集版本|评分指标|结果状态/);
assert.equal(reports.run('typeof wbCompareToolbar'),'undefined');
const reportTable=reports.nodes.get('pageBody').innerHTML;
assert.doesNotMatch(reportTable,/checkbox|wbStartCompare|>对比<\/button>/);
const reportActions=Array.from(reportTable.matchAll(/<td class="col-actions">(.*?)<\/td>/g),m=>m[1]);
assert.equal(reportActions.length,ids.length);
for(const actions of reportActions){
 assert.match(actions,/wbOpenResult\(.*?>详情<\/button>/);
 assert.doesNotMatch(actions,/wbDeleteRun|删除/);
 assert.equal((actions.match(/<button/g)||[]).length,1);
}
assert.doesNotMatch(reportTable,/导出|wbExport/);
assert.doesNotMatch(reportTable,/wbPreviewReport|role="tooltip"|wbReportPreview|wb-run-sort|aria-sort|wb-evaluation/);
assert.match(reportTable,/>3<.*>24<.*>已完成<.*>—</s);
assert.match(reportTable,/>1</);assert.doesNotMatch(reportTable,/wb-bench-line|49\.69|62\.50/);
for(const [count,total,key] of [[0,0,null],[0,8,'pending'],[7,8,'pending'],[8,8,'complete']]){
 assert.equal(reports.run(`wbCoverageKey(${count},${total})`),key);
 assert.equal(reports.run(`wbCoverageKey(${count},${total},true)`),count>0&&count<total?'partial':key);
}
assert.equal(reports.run(`wbRunStatus({status:'执行失败'}).tone`),'error');
assert.equal(reports.run(`wbExecutionAnomaly({state:'completed',correct:false})`),false);
assert.equal((reportTable.match(/class="wb-score-empty"/g)||[]).length,0);
assert.doesNotMatch(reportTable,/集已评分|已提交|机器评价|专家评价|<small>/);
assert.equal(reports.run('wbJudgeScore(0).main'),'0.00');
assert.equal(reports.run('wbJudgeScore(null).main'),'—');
assert.equal(reports.run('wbJudgeScore(NaN).main'),'—');
{
 const detail=boot();
 detail.run(`wbOpenResult('REAL-deepresearch_bench-20261211_200514')`);
 assert(detail.nodes.get('pageHeader').innerHTML.includes(detail.run("wbRun(view.runId).name")));
 const page=()=>detail.nodes.get('pageBody').innerHTML;
 const overview=()=>page().split('class="m3-tabs"')[0];
 const cards=overview();
 for(const label of ['Sage-A1.5','DeepResearch Bench','<dt>题目</dt><dd title="1">1</dd>','更新时间'])assert(cards.includes(label),label);
 assert.doesNotMatch(cards,/运行框架|专家已评|专家评审进度|运行环境|执行进度/);
 assert.match(page(),/裁判评分[\s\S]*49\.69/);
 assert.doesNotMatch(page(),/wb-scope-layout|评测集评分概览|题目得分分布/);
 assert.doesNotMatch(cards,/运行信息|平台记录 ID|运行 ID|部分评测|评分依据|题目结果|原始指标|历史参考|<details|<table/);
 assert.doesNotMatch(page(),/wb-result-files|导入证据|运行参数、日志与评分文件|复制运行 ID|复制平台记录 ID|完成于 |params.json|metrics.json|run.log/);
 assert.equal((page().match(/class="wb-dual-bars"/g)||[]).length,4);
 assert.equal((page().match(/class="m3-bar"/g)||[]).length,8);
 assert.equal((page().match(/<span class="m3-bar" aria-hidden="true"><\/span>/g)||[]).length,4);
 assert.match(page(),/维度得分/);assert.doesNotMatch(page(),/题目评分明细|查看评分/);
 assert.match(page(),/结果视图/);assert.match(page(),/wbDrillSamples/);
 const initial=detail.run('wbReportList().rows.find(r=>r.id===view.runId)');
 const date=(v,seconds=false)=>detail.run(`wbDate(${JSON.stringify(v)},${seconds})`);
 assert(cards.includes(date(initial.updated)));
 assert.doesNotMatch(cards,/开始时间|执行耗时|任务 ID/);
 for(const value of ['50.07','46.87','52.58','52.01'])assert(page().includes(value));
 detail.run(`wbDrillSamples(view.analysis.bench)`);
 assert.match(page(),/role="tab" aria-selected="true"[^>]*>题目</);
 assert.match(page(),/详情/);assert.match(page(),/46\.87/);assert.doesNotMatch(page(),/维度得分|原始指标/);
 assert.doesNotMatch(page(),/专家评分与备注/);assert.match(page(),/洞察力[\s\S]*裁判 · 46\.87[\s\S]*专家 · —/);
 assert.equal(overview(),cards);
 assert.match(page(),/题目评分明细/);
 // A new review changes the result timestamp, not the original execution window.
 const later='2026-12-13T09:12:00+08:00';
 detail.run(`const resultBatch=wbBatches(wbRun(view.runId))[0];resultBatch.id='test-batch';resultBatch.createdAt='${later}';renderApp()`);
 assert.equal(overview(),cards.replaceAll(date(initial.updated),date(later)));
 detail.run("state.humanBatches=[];wbResultView('bench')");
 assert.doesNotMatch(page(),/已评 \d|专家评审进度|得分分布/);assert.doesNotMatch(page(),/评分与备注/);
}
assert.doesNotMatch(reports.nodes.get('pageHeader').innerHTML,/结果对比/);
reports.run(`wbUpdateList('resultBench','browsecomp');wbUpdateList('resultReview','')`);
assert.equal(reports.run(`wbList('results').rows.length`),2);
reports.run(`UI.closeSheet();wbOpenResult('${ids[0]}','human')`);
assert.doesNotMatch(reports.nodes.get('pageHeader').innerHTML,/结果对比|wbStartCompare/);
assert.equal(reports.run('view.reportFocus'),'human');
assert.equal(reports.run('view.runId'),ids[0]);
app.run("navTo('runs')");
const taskTable=app.nodes.get('pageBody').innerHTML;
assert.equal((taskTable.match(/<th /g)||[]).length,10);
assert.match(taskTable,/clamp\([^)]*100cqi/);
for(const module of ['runs','results','reviews','directory','benchmarks','images','models']){
 const min=app.run(`(()=>{const {columns,flexMin=180}=wbList('${module}');return columns.reduce((px,c)=>px+(c.minWidth||c.width||flexMin),0)})()`);
 assert(min<=797,`${module} should fit the desktop table at 1024px, got ${min}px`);
}
assert.doesNotMatch(taskTable,/wb-run-sort|aria-sort|wbPreviewReport|role="tooltip"|wbRunPreview|wb-evaluation/);
assert.match(taskTable,/>3<.*>24</s);
assert.equal((taskTable.match(/aria-valuenow="100"/g)||[]).length,5);
assert(!taskTable.includes('运行框架'));
assert.equal(app.run(`wbRunColumns()[0].maxWidth`),336);
assert.equal(app.run(`wbRunColumns().at(-2).value({original:{}})`),'—');
assert(app.run(`wbRuns().every(r=>wbRunColumns().at(-2).value(r)===wbDate(r.original.completedAt))`));
assert.equal(app.run(`wbRunColumns(true)[2].value({benchmark:['a','b','b','c']}).items.join()`),'a,b,c');
assert.match(app.run(`UI.cell(wbRunColumns(true)[2].value({id:'long',benchmark:['a','b','c','d']}))`),/展开其余 1 个/);
app.run(`wbToggleBenches('long')`);
assert.match(app.run(`UI.cell(wbRunColumns(true)[2].value({id:'long',benchmark:['a','b','c','d']}))`),/>d<.*收起/);
for(const [done,total,pct] of [[0,0,0],[0,8,0],[2,5,40],[999,1000,99],[5,5,100]]){
 const progress=app.run(`UI.cell({type:'progress',done:${done},total:${total}})`);
 assert(progress.includes(`aria-valuenow="${pct}"`)&&progress.includes(`>${pct}%<`));
}
function checkRunControls(){
 const header=app.nodes.get('pageHeader').innerHTML;
 assert.deepEqual(header.match(/<(?:input|select|button)\b/g),['<input','<select','<button']);
 assert.match(header,/type="search"/);
 assert.match(header,/aria-label="执行状态"/);
 assert.match(header,/新建评测/);
 const options=[...header.split('</select>')[0].matchAll(/<option value="([^"]*)"[^>]*>([^<]+)<\/option>/g)];
 assert.deepEqual(options.map(m=>m[2]),['全部状态','待执行','执行中','已完成','执行失败']);
 for(const [,status,label] of options.slice(1))assert.equal(app.run(`wbRunStatus({status:'${status}'}).label`),label);
}
checkRunControls();
assert.equal(app.run(`wbRunStatusOptions([{status:'已中断'},{status:'已中断'}]).filter(([v])=>v==='已中断').length`),0);
app.run(`view.wbSearch='browsecomp';view.wbStatus='已完成';renderApp()`);
checkRunControls();
assert.equal(app.run(`wbList('runs').rows.length`),2);
app.run(`view.wbStatus='运行中'`);
assert.equal(app.run(`wbList('runs').rows.length`),0);
app.run(`view.wbSearch=view.wbStatus=''`);
assert.equal(app.run(`wbList('runs').rows.length`),5);
app.run(`wbShowActivity('active')`);
assert.match(app.nodes.get('wbActivity').innerHTML,/暂无执行中的任务/);
assert.doesNotMatch(app.nodes.get('wbActivity').innerHTML,/undefined/);
app.run(`wbShowActivity('invalid')`);
assert.match(app.nodes.get('wbActivity').innerHTML,/含无效机评的任务/);
assert.equal(app.run('view.wbStatus'),'');
assert.deepEqual(app.run(`wbList('runs').rows.map(r=>r.id)`),app.run(`wbRuns().map(r=>r.id)`));
app.run(`view.wbSearch='  researchrubrics ';navTo('runs')`);
assert.equal(checkRows(app.nodes.get('pageBody').innerHTML),2);
assert.doesNotMatch(app.nodes.get('pageHeader').innerHTML,/1 \/ 4<|重置/);
app.run(`view.wbSearch='__zero_matches__';renderApp()`);
assert.match(app.nodes.get('pageBody').innerHTML,/没有匹配的评测任务/);
app.run(`wbOpenRun('REAL-browsecomp-20261211_150428','results')`);
checkRows(app.nodes.get('pageBody').innerHTML,['题目 ID','状态','操作']);
app.run(`openRunWizard("native")`);
const wizard=app.nodes.get('pageBody').innerHTML;
const footer=wizard.match(/<footer class="wb-create-footer">([\s\S]*?)<\/footer>/)?.[1];
assert(footer);
assert.deepEqual(Array.from(footer.matchAll(/<button [^>]*>(.*?)<\/button>/g),m=>m[1]),['取消','创建任务']);
assert.doesNotMatch(wizard,/准备创建任务|wb-create-footer m3-card|wb-create-fields/);
const groups=wizard.split(/<h3 class="m3-card-title">/).slice(1);
assert.deepEqual(groups.map(group=>group.split('</h3>')[0]),['基础信息','评测对象','评测集配置']);
assert.deepEqual(groups.map(group=>Array.from(group.matchAll(/<label class="m3-label" for="([^" ]+)"/g),m=>m[1])),[
 ['wbFieldName','wbFieldDescription'],[],[]
]);
assert.match(groups[0],/任务名称<\/label><input id="wbFieldName"[^>]* required/);
assert.doesNotMatch(groups[0],/自动命名|任务名称（可选）/);
assert.match(groups[0],/<textarea id="wbFieldDescription"/);
assert.match(groups[1],/<select id="wbFieldImage" aria-label="评测对象"/);
assert.doesNotMatch(groups[1],/被测对象|m3-field|<label/);
assert.match(groups[2],/id="wbFieldBench".*popovertarget="wbBenchPopup"/);
assert.match(groups[2],/评测集多选[^]*type="checkbox"[^]*id="wbBenchRows"/);
assert.doesNotMatch(groups[1],/· Docker 镜像|· 模型组合|· 镜像|· 组合/);
assert.doesNotMatch(groups[2],/裁判类型|wb-scoring-meta/);
assert.match(groups[2],/id="wbFieldJudge"[^>]*>[^<]*[\s\S]*?<option value="gpt-5\.5" selected>/);
assert.doesNotMatch(wizard,/wbFieldEnv|运行环境|主机进程|云沙箱/);
assert.doesNotMatch(wizard,/wbFieldScope|wbFieldSampleIds|评测范围|部分评测|指定题目/);
assert.match(wizard,/id="wbBenchCount" role="status">已选 1 个<\/span>.*id="wbFieldBench"/s);
assert.match(wizard,/id="wbBenchSummary"><span class="m3-chip chip-primary" title="[^"]+">[^<]+<\/span>/);
assert.doesNotMatch(wizard,/个评测集 · 共/);
assert.doesNotMatch(wizard,/接入模型|demo-v1|自动配置|镜像来源|容器平台|运行名称|wb-create-number/);
const fields=Array.from(wizard.matchAll(/<label class="m3-label" for="([^"]+)"/g),m=>m[1]);
assert.doesNotMatch(wizard,/高级执行参数|JSON|wbFieldModelParams|wbFieldBenchParams|wbFieldParams/);
assert.doesNotMatch(wizard,/wbFieldConcurrency|wbFieldRetries|wbFieldTimeout|并发数|失败重试次数|运行超时/);
assert.equal(fields.length,new Set(fields).size);
for(const id of fields)assert.equal(wizard.split(`id="${id}"`).length,2);
const hostile=app.run(`UI.table({label:'test',columns:[UI.col('名称',r=>UI.link(r,'noop()'))],rows:['<br><b>长名称</b>']})`);
assert(hostile.includes('&lt;br&gt;')&&!hostile.includes('<br>'));
console.log('PASS shared UI: single-line cells, separate fields, text actions, filter totals, escaped names and unique form controls');

// Exercise the production seed directly, without loading the synthetic fixtures.
const real=boot();
const storeKey=real.run('STORE_KEY');
assert.notEqual(storeKey,'agenteval_ac_v1');
assert.equal(real.run('wbRuns().filter(wbHasReport).length'),5);
for(const [bench,count] of Object.entries({browsecomp:1,deepresearch_bench:5,researchrubrics:21,gdpval_ac:55})){
 const run=real.run(`wbRuns().find(r=>r.source==='real'&&r.benchmark==='${bench}')`);
 assert.equal(run.source,'real');assert.equal(run.tasks.length,1);
 const t=run.tasks[0],rubric=t.humanRubric;
 assert.equal(rubric.dimensions.length,count);
 assert.equal(new Set(rubric.dimensions.map(d=>d.id)).size,count);
 const [b]=real.run(`wbBatches(wbRun('${run.id}'))`);
 assert.equal(Object.keys(b.reviews).length,0);
 real.run(`wbExpertMode=true;wbExpert={id:'job',name:'专家',runId:'${run.id}',keys:[${JSON.stringify(t.taskKey)}]};wbInboxRows=[{job:wbExpert,key:wbExpert.keys[0]}];wbShowBusiness(wbExpert.runId,wbExpert.keys[0])`);
 const page=real.run('renderBusinessWorkspace()');
 const dialogue=page.split('<aside class="wb-expert-rail"')[0];
 assert(dialogue.includes(real.run(`wbConversation(wbRun('${run.id}').tasks[0],wbRun('${run.id}').tasks[0].humanRubric)`)));
 assert.equal((dialogue.match(/class="wb-call"/g)||[]).length,{browsecomp:31,deepresearch_bench:49,researchrubrics:16,gdpval_ac:14}[bench]);
 assert.doesNotMatch(dialogue,/未记录返回内容|wb-trace-text|machineMetrics/);
 const thoughtAt=dialogue.indexOf('wb-chat-reasoning');
 if(['deepresearch_bench','researchrubrics'].includes(bench)){
   assert(thoughtAt>0&&thoughtAt<dialogue.indexOf('wb-chat-answer'));
   assert.equal(dialogue.slice(0,thoughtAt).split('class="wb-call"').length-1,bench==='deepresearch_bench'?41:16);
   assert.equal(dialogue.split('wb-chat-reasoning').length-1,1);
 }else assert.equal(thoughtAt,-1);
 assert(dialogue.indexOf('wb-chat-question')<dialogue.indexOf('wb-chat-tools')&&dialogue.indexOf('wb-chat-tools')<dialogue.indexOf('wb-chat-answer'));
 if(bench==='gdpval_ac'){
   assert.match(dialogue,/写入文件[\s\S]*交付文件/);
   for(const kind of ['read','write','edit','exec'])assert(dialogue.includes(`data-tool="${kind}"`));
   assert.match(dialogue,/修改前[\s\S]*拟替换为/);
   assert.match(dialogue,/4 次失败/);
   assert.equal((dialogue.match(/退出码 128/g)||[]).length,2);
 }
 else {
   assert.match(dialogue,/wb-search-hits[\s\S]*target="_blank" rel="noopener noreferrer"/);
   const [hits,visits,failed,empty]={browsecomp:[91,15,4,1],deepresearch_bench:[190,30,0,0],researchrubrics:[79,8,0,0]}[bench];
   assert.equal(dialogue.split('class="wb-hit-source"').length-1,hits);
   assert.equal(dialogue.split('class="wb-visit-error"').length-1,failed);
   assert.equal(dialogue.split('>无搜索结果<').length-1,empty);
   for(const title of ['工具摘要','网页证据'])assert.equal(dialogue.split('>'+title+'</h4>').length-1,visits);
   assert.equal(dialogue.includes('回答已引用'),bench==='deepresearch_bench');
   assert.ok(dialogue.includes('有访问记录'));
 }
 assert.equal(page.split('data-score-component="standard"').length-1,count);
 const controls=page.split('<section class="wb-business-form"')[1];
 assert.equal(real.nodes.get('pageHeader').innerHTML,'');
 const header=real.nodes.get('topBreadcrumb').innerHTML;
 assert.match(header,/wb-login-brand.*专家评审/s);assert.doesNotMatch(header,/查看结果/);
 assert.doesNotMatch(controls,/参考答案|标准答案/);
 if(bench==='browsecomp'){
   assert(!controls.includes(t.groundTruth));
   assert(controls.includes('任职起止年份'));
   assert(page.includes('1988')&&page.includes('1996'));
 }
 assert.doesNotMatch(controls,/<textarea|wb-review-comment|businessComment|备注/);
 assert.match(controls,/wb-business-scroll.*wb-rating-field.*wb-review-footer.*wbReviewReady.*wb-business-pager.*wbQuestionPager.*上一题.*当前题号.*下一题/s);
 assert.match(page,/wbQuestionPager.*当前题号.*value="1".*wbPageTotal/s);assert.doesNotMatch(controls,/待评审|wbReviewBadge|wbSubmitReviews|提交评审/);
 assert.doesNotMatch(controls,/补充说明|id="note-|无法判断|待补材料|wbRatedTotal|wb-rating-guide|已处理/);
 assert.doesNotMatch(controls,/专家评分|wb-reader-tag/);
 assert.doesNotMatch(page,/核对并提交|wb-reading-source/);
 assert.equal(page.split('onclick="wbMyTasks()"').length-1,1);
 assert.doesNotMatch(header,/wbSubmitReviews|wbQuestionPager/);
 assert.equal(page.split('id="wbSubmitReviews"').length-1,1);
 assert.equal(page.split('id="wbNextQuestion"').length-1,1);
 if(bench==='deepresearch_bench'){
   assert.doesNotMatch(controls,/data-anchors|wb-score-trend/);
   assert.equal(controls.split('data-scorer="number"').length-1,5);
   assert.match(controls,/总分/);assert.match(controls,/type="number"[^>]*min="0"[^>]*max="100"[^>]*step="1"/);
   assert.doesNotMatch(controls,/placeholder="0–100"|>[/] 100 分</);
   for(const dim of rubric.dimensions)assert(controls.includes(dim.criterion));
 }
 if(bench==='gdpval_ac')assert.match(controls,/满足 · 2 分/);
 if(bench==='researchrubrics')assert.match(controls,/出现 · -[0-9]+ 分/);
 assert(!/判分依据|rubric_item_id|<input [^>]+checked/.test(page));
 const grading=real.run(`wbSampleGrading(wbRun('${run.id}').tasks[0],wbRun('${run.id}'))`);
 assert.doesNotMatch(grading,/评分依据|判分依据|原文证据|只看失分项|wb-grade-review/);
 if(bench==='gdpval_ac'){
  assert(page.includes('mTBI_SOAP_note.md')&&page.includes('mTBI_SOAP_note.pdf.md'));
  assert.match(grading,/评分明细.*裁判评分.*专家评分.*总分.*65[.]15.*主观病史.*客观检查/s);
  assert.equal(real.run(`wbCriteriaGroups(wbCurrentBatch().rubrics[view.businessCase.key]).length`),6);
 }
 if(bench==='researchrubrics'){
  assert.equal(rubric.dimensions.filter(d=>d.weight<0).length,4);
 }
 const before=real.store.get(storeKey);
 real.run(`wbRubricSet('${rubric.dimensions[0].id}',1)`);
 assert.equal(real.store.get(storeKey),before);
 real.run(`{const b=wbCurrentBatch(),key=view.businessCase.key;
  for(const d of b.rubrics[key].dimensions)wbRubricSet(d.id,d.type==='scale'?4:d.weight<0?0:1);
  if(!wbBusinessDirty()||!wbInboxRows[0].edit?.ready)throw Error('本次评分未就绪');
  b.reviews[key]={...view.businessForm,updatedAt:'2026-12-22T12:00:00Z'};wbExpertMode=false;wbExpert=null;view.businessCase=view.businessForm=null;
  save();}`);
 assert.equal(real.run(`wbReportList().rows.find(r=>r.id==='${run.id}').reviewed`),1);
}
assert(!real.store.get(storeKey).includes('sourceFiles'));
const resumed=boot(JSON.parse(real.store.get(storeKey)));
resumed.run('wbImportReal(state);wbImportReal(state)');
assert.equal(resumed.run('state.runs.length'),5);
assert.equal(resumed.run('state.humanBatches.length'),5);
assert(resumed.run('state.humanBatches.filter(b=>b.runId.startsWith("REAL-")).every(b=>wbBatchProgress(b).valid===1)'));
const blank=boot({...JSON.parse(resumed.store.get(storeKey)),wbEmpty:true,runs:[],humanBatches:[],models:[],agentImages:[]});
assert.equal(blank.run('wbRuns().length'),0);
assert.equal(blank.run('state.humanBatches.length'),0);
console.log('PASS four real samples, matched scoring forms, independent results, reload and legacy empty data');

// Both old task entry points share the same overview. The report keeps its own tabs.
const merged=boot(),body=()=>merged.nodes.get('pageBody').innerHTML;
for(const run of merged.run('wbRuns().filter(r=>r.source==="real")')){
 merged.run(`wbOpenRun('${run.id}')`);
 const overview=body();
 assert.equal((overview.match(/role="tab"/g)||[]).length,2);
 const summary=overview.split('id="wbTaskPanel"')[0];
 assert(summary.indexOf('任务信息')<summary.indexOf('role="tablist"'));
 assert.deepEqual(Array.from(summary.matchAll(/<h3 class="m3-card-title">([^<]+)</g),m=>m[1]),['任务信息','执行概况']);
 for(const label of ['题目明细','执行日志','复制任务 ID','发起时间','完成时间','执行耗时','100%','被测对象'])assert(summary.includes(label),label);
 assert.doesNotMatch(summary,/题目数量|异常题目|并发数|平台记录 ID|评测集版本|运行框架版本|评分版本|原始数值|评分指标|未记录/);
 assert.doesNotMatch(overview,/<details|wbTaskSheet|查看配置|评分详情|逐项评分|判分依据|原文证据|未设置|\[REDACTED\]/);
 assert.doesNotMatch(overview,/任务配置|评测范围|导入题目|有效机评|复测所选|复测筛选|重试异常任务/);
 const [info,execution]=summary.split('>执行概况</h3>');
 assert.match(info,/复制任务 ID[\s\S]*wbCopyId/);
 assert.doesNotMatch(info,/<dt>运行 ID|裁判类型/);
 assert.doesNotMatch(info,/评分方式|裁判模型/);
 assert.match(info,/裁判<\/dt>[^]*Sage-A1\.5/);
 assert.match(overview,/class="wb-set-row"[\s\S]*共 1 题<[/]span><span>裁判：Sage-A1\.5</);
 assert.doesNotMatch(overview,/class="wb-set-toggle"/);
 assert.doesNotMatch(overview,/机器评分|机器得分|机器结果|机器评价|机评|自动评分/);
 assert(info.includes('>'+run.original.sourceFiles['run_info.json'].run_id+'<'));
 assert.match(execution,/执行进度<\/span><strong>100%<\/strong>/);assert.doesNotMatch(execution,/1 \/ 1 题/);
 assert.doesNotMatch(execution,/运行 ID/);
 assert.doesNotMatch(info,/运行环境|运行框架/);
 const header=merged.nodes.get('pageHeader').innerHTML;
 assert.doesNotMatch(header,/运行 ID/);
 assert.match(header,/查看结果/);assert.doesNotMatch(header,/专家评审|wbBeginHuman/);
 assert.match(overview,/id="wbSampleActions"><button [^>]*disabled[^>]*>分发<\/button>/);
 assert.doesNotMatch(overview.split('id="wbTaskRows"')[1],/wbBeginHuman|查看评审|>分发</);
 assert.doesNotMatch(header,/复制配置|复测|重试异常|openRunWizard/);
 assert(header.replace(/<[^>]+>/g,'').includes(run.name));
 assert.ok(Number.isFinite(run.machineMetric.value));
 checkRows(overview,['题目 ID','状态','操作']);
 assert.doesNotMatch(overview,/判定结果|未通过|维度得分|>得分<\/th>/);
 merged.run(`wbOpenTask('${run.id}',wbRun('${run.id}').tasks[0].taskKey)`);
 assert.match(body(),/执行信息/);assert.match(body(),/aria-current="step"/);
 assert.match(merged.nodes.get('pageHeader').innerHTML,/>题目详情</);
 assert.match(merged.nodes.get('topBreadcrumb').innerHTML,/>题目详情</);
 assert.doesNotMatch(merged.nodes.get('pageHeader').innerHTML,/题目轨迹|轨迹 ·/);
 assert.doesNotMatch(body(),/判分依据|维度得分/);
 assert.match(merged.nodes.get('pageHeader').innerHTML,/返回评测任务详情/);
 merged.run('wbPickStep(1);wbSwitchSample()');
 assert.match(body(),/裁判评分/);assert.doesNotMatch(body(),/评分依据|原文证据|判分依据/);
 merged.run('wbSwitchSample()');assert.match(body(),/aria-live="polite">2 \//);
 merged.run('wbTaskClose()');assert.equal(body(),overview);
 merged.run("wbTaskTab('logs')");assert(!body().includes('wbSampleActions'));assert.match(body(),/任务信息.*执行概况.*role="tablist".*执行日志/s);
 for(const tab of ['overview']){
  merged.run(`wbTaskTab('${tab}')`);assert.equal(body(),overview);
 }
}
merged.run("wbOpenRun('REAL-deepresearch_bench-20261211_200514');wbFilterSamples('complete')");
assert.equal(merged.run('wbVisibleTasks(wbRun(view.runId)).length'),1);
assert.doesNotMatch(body(),/0\.4969|未通过/);assert.match(body(),/已完成/);assert.doesNotMatch(body(),/裁判评分状态|>已评分</);
merged.run("wbSelectSample(wbRun(view.runId).tasks[0].taskKey,true);wbTaskTab('logs');wbTaskTab('overview')");
assert.match(body(),/aria-label="题目状态"/);
assert.doesNotMatch(body(),/m3-filter-chip|评审所选 \(/);
assert.doesNotMatch(merged.run('wbSampleActions(wbRun(view.runId))'),/disabled/);
merged.run("wbFilterSamples('failed')");assert.match(body(),/暂无匹配题目/);
assert.equal(merged.run('view.sampleSelected.length'),1);
merged.run("wbOpenResult('REAL-researchrubrics-20261211_152611')");
assert.equal(merged.run("wbScoreTasks(wbRun(view.runId),wbActiveScope(wbBenchScopes(wbRun(view.runId)))).length"),1);
assert.match(body(),/51\.16/);assert.doesNotMatch(body(),/22 \/ 43|原始得分|失分 \d+ 项/);
console.log('PASS task overview, filters, selection, logs and legacy routes');

// Progress, execution failures and scoring verdicts are independent.
{
 const test=boot().run;
 test(`const sampleRun={...wbRuns()[0],status:'运行中',created:new Date(Date.now()-60000).toISOString(),
   original:{progress:{done:2,total:5},benchmarks:[{id:'alpha',harness:'one',machineMetric:{value:0.32109}},{id:'beta',harness:'two',score:0},{id:'gamma',harness:'two'}]},
   tasks:[{state:'normal',correct:false},{state:'timeout'},{state:'running'}]}`);
 const exec=test('wbExecutionSummary(sampleRun)');
 assert.match(exec,/40%/);assert.match(exec,/执行中/);assert.match(exec,/1 分/);assert.equal(exec.match(/role="progressbar"/g).length,1);assert.doesNotMatch(exec,/评分进度|已完成但未评分|执行异常/);
 assert.doesNotMatch(exec,/2 \/ 5 题/);
 assert.doesNotMatch(exec,/异常题目|并发数|运行 ID/);
 assert.equal(test(`wbVisibleTasks(sampleRun,'failed')[0].state`),'timeout');
 const info=test('wbTaskInfo(sampleRun)');
 assert.match(info,/alpha、beta、gamma/);assert.doesNotMatch(info,/one、two/);
 assert.equal(test("wbTaskScoreState({state:'normal',scoreError:'timeout'})"),'评分失败');
 assert.equal(test("wbTaskScoreState({state:'normal'})"),'待评分');
 assert.equal(test("wbTaskScoreState({state:'timeout'})"),'—');
 assert.doesNotMatch(exec,/0\.4969|通过阈值/);
 const single=test(`wbTaskInfo({...sampleRun,original:{},benchmark:'alpha',snapshot:{benchmarkVersion:'v1',modelConfig:{api_key:'private-test-value'},execution:{retries:0}}})`);
 assert.match(single,/>alpha</);assert.doesNotMatch(single,/private-test-value|api_key|模型配置|重试次数/);

}

// A new evaluation cannot be launched from the previous task or inherit its selection.
{
 const {run,nodes}=boot();
 assert.equal(run('typeof wbClone'), 'undefined');
 assert.equal(run('typeof wbChangeSummary'), 'undefined');
 for(const id of run('wbRuns().map(r=>r.id)')){
  const before=run(`JSON.stringify(wbRun('${id}').snapshot)`);
  run(`wbOpenRun('${id}');wbTaskTab('logs')`);
  assert.doesNotMatch(nodes.get('pageHeader').innerHTML,/复制配置|复测|openRunWizard/);
  run(`navTo('runs');openRunWizardForBench(wbRun('${id}').benchmark)`);
  if(run('wbFormIssues().wbFieldImage')){assert(run('!availableTaskBenches().some(b=>b[0]===wiz.bench)'));continue;}
  const snap=JSON.parse(run('JSON.stringify(wbSnapshot())'));
  assert.equal(snap.scopeMode,'all');assert.equal(snap.sampleIds.length,8);
  assert.equal(run('wiz.name'),'');assert(!('sample_ids' in snap.benchmarkParams));
  assert(!('sourceRunId' in snap));assert.doesNotMatch(nodes.get('pageBody').innerHTML,/来源任务|来源环境/);
  assert.equal(run(`JSON.stringify(wbRun('${id}').snapshot)`),before);
 }
}

// Task creation shows the compatible resources, not provider defaults.
{
 const envApp=boot(),run=envApp.run;
 run('openRunWizard("native")');
 assert.doesNotMatch(envApp.nodes.get('navDrawer').innerHTML,/运行环境|environments|运行框架|harnesses/);
 assert.equal(run("wbList('environments')"),null);
 run("wiz.bench='browsecomp';selectBenchmarkDefaults(wiz.bench)");
 assert.equal(run('wbSnapshot().environment'),'docker');
 assert.equal(run('wbSnapshot().environmentConfig.id'),'docker');
 assert(run('wbWizardConfigs().every(c=>!("env" in c))'));
 assert.doesNotMatch(envApp.nodes.get('pageBody').innerHTML,/运行环境|wbFieldEnv|主机进程|云沙箱/);
 assert.equal(run('wbSnapshot().environmentConfig.params.cwd'),undefined);
 run("wiz.bench='gdpval_ac';selectBenchmarkDefaults(wiz.bench)");
 assert.equal(run('wbSnapshot().environment'),'docker');
 run('renderRunWizard()');
 const form=envApp.nodes.get('pageBody').innerHTML;
 assert.doesNotMatch(form,/自定义镜像|认证方式|工作目录/);
 assert.doesNotMatch(form,/preset-none-|preset-openclaw|评测集内置执行器/);
 assert.match(form,/<option value="preset-codex" selected>/);
 assert.doesNotMatch(form,/value="modal"|运行环境/);
 assert.equal(run('wbSnapshot().environmentConfig.params.platform'),undefined);
 run("wiz.env='modal';wiz.name='简洁表单测试';wiz.description='  对比 <A> 与 B  ';renderRunWizard()");
 assert.match(envApp.nodes.get('pageBody').innerHTML,/对比 &lt;A&gt; 与 B/);
 assert.match(envApp.nodes.get('pageBody').innerHTML,/评测对象.*wbFieldImage/s);
 assert.doesNotMatch(envApp.nodes.get('pageBody').innerHTML,/wbFieldModel|wbFieldHarness|镜像地址|容器平台|认证方式|工作目录/);
 run('submitRunWizard()');
 assert.equal(run('state.runs[0].env'),'docker');
 assert.equal(run('state.runs[0].snapshot.environmentConfig.authSource'),undefined);
 assert.equal(run('state.runs[0].snapshot.environmentConfig.id'),'docker');
 const info=run('wbTaskInfo(wbRun(state.runs[0].id))');
 for(const text of ['GDPVal-AC','Codex','复制任务 ID',run('state.runs[0].id')])assert(info.includes(text),text);
 assert.doesNotMatch(info,/题目数量|8 题/);
 assert.equal(run('state.runs[0].description'),'对比 <A> 与 B');
 assert.match(info,/任务描述[\s\S]*对比 &lt;A&gt; 与 B/);
 assert.doesNotMatch(info,/<A>/);
 assert.match(run('wbExecutionSummary(wbRun(state.runs[0].id))'),/<strong>0%<\/strong>/);
 run("openRunWizardForBench('gdpval_ac')");
 assert.equal(run('wiz.description'),'');
 assert.equal(run('wbSnapshot().environmentConfig.setup.image'),undefined);
 run("wiz.harness='none'");
 assert(run('wbFormIssues().wbFieldImage'));
 assert.equal(run("wiz.harness='pi';wbSnapshot().environment"),'docker');
 assert(run("wiz.bench='researchrubrics';selectBenchmarkDefaults(wiz.bench);!wbFormIssues().wbFieldImage"));
 console.log('PASS fixed Docker snapshots, historical environment labels and task detail');
}

// Execution settings are derived from the current pair, not editable wizard state.
{
 const {run}=boot();
 run('openRunWizard("native")');
 const snapshot=()=>JSON.parse(run('JSON.stringify(wbSnapshot().execution)'));
 run("wiz.bench='terminal_bench_2';selectBenchmarkDefaults(wiz.bench);wiz.harness='pi'");
 assert.deepEqual(snapshot(),{concurrency:4,retries:3,timeoutSeconds:14400});
 run("wiz.harness='codex'");
 assert.deepEqual(snapshot(),{concurrency:16,retries:3,timeoutSeconds:14400});
 run("wiz.bench='widesearch';selectBenchmarkDefaults(wiz.bench)");
 assert.deepEqual(snapshot(),{concurrency:1,retries:3,timeoutSeconds:21600});
 run("wiz.bench='automationbench';selectBenchmarkDefaults(wiz.bench)");
 assert.deepEqual(snapshot(),{concurrency:4,retries:0,timeoutSeconds:3600});
 const before=run('state.runs.length');
 for(const name of ['', ' 　 ']){
  run(`wiz.name=${JSON.stringify(name)};submitRunWizard()`);
  assert.equal(run('wbFormIssues().wbFieldName'),'请输入任务名称');
  assert.equal(run('state.runs.length'),before);
  assert.equal(run('view.module'),'create');
 }
 run("wiz.name='  自动化评测  ';submitRunWizard()");
 assert.equal(run('state.runs[0].name'),'自动化评测');
 assert.deepEqual(JSON.parse(run('JSON.stringify(state.runs[0].exec)')),{concurrency:4,attempts:0,timeout:3600});
}

// New evaluations use resource presets without exposing JSON editors.
{
 const {run,nodes}=boot();
 const snapshot=()=>JSON.parse(run('JSON.stringify(wbSnapshot())'));
 const page=()=>nodes.get('pageBody').innerHTML;
 run("openRunWizardForBench('deepresearch_bench')");
 const deep=snapshot();
 assert.equal(deep.modelConfig.params.max_tokens,32768);
 assert.equal(deep.harnessParams.max_tool_response_length,16384);
 assert.equal(deep.benchmarkParams.fact_judge_model.id,'gpt-5.5');
 assert.equal(run('wbSnapshot().benchmarkParams.fact_judge_model.id'),'gpt-5.5');
 assert.doesNotMatch(JSON.stringify(deep.benchmarkParams),/\$\{|api_key/);
 run("openRunWizardForBench('widesearch');wiz.name='搜索评测';submitRunWizard()");
 assert.equal(run('state.runs[0].snapshot.benchmarkParams.prompt_policy'),'research-v1');
 assert.doesNotMatch(page(),/任务配置|research-v1/);
 run("wbTaskTab('logs')");
 assert.doesNotMatch(page(),/本次运行参数|research-v1/);
 assert.doesNotMatch(page(),/api_key|<textarea/);
 run("openRunWizardForBench('widesearch')");
 assert.doesNotMatch(page(),/高级执行参数|JSON|wbFieldParams/);
 assert.equal(snapshot().harnessParams.max_turns,500);
 run("wiz.model='Sage-A1.5'");
 assert.deepEqual(snapshot().modelConfig.params,{});
 run("openRunWizardForBench('terminal_bench_4');wiz.harness='claude_code'");
 assert.equal(snapshot().benchmarkParams.sample_ids,undefined);
 assert.equal(snapshot().harnessParams.setup_capsule_tag,'node24-v1');
 run("wiz.harness='terminus2'");
 assert.equal(snapshot().harnessParams.setup_capsule_tag,undefined);
 run("openRunWizardForBench('taubench');wiz.judgeId='Sage-A1.5';renderRunWizard()");
 assert.match(page(),/id="wbFieldJudge"[\s\S]*?<option value="Sage-A1.5" selected>/);
 assert.equal(snapshot().benchmarkParams.judge_model.id,'Sage-A1.5');
 run("wiz.name='裁判测试';submitRunWizard()");
 assert.equal(run('state.runs[0].snapshot.benchmarkParams.judge_model.id'),'Sage-A1.5');
 const blankDescription=/<dt>任务描述<[/]dt><dd[^>]*>—<[/]dd>/;
 assert.match(page(),blankDescription);
 for(const description of [undefined,'   ']){
   const task={...run('wbRun(view.runId)'),description,original:{description}};
   assert.match(run('wbTaskInfo')(task,[]),blankDescription);
 }
 run("state.models=state.models.filter(m=>m.id!=='gpt-5.5');openRunWizardForBench('taubench')");
 assert.match(page(),/id="wbFieldJudge"/);
 assert.match(run('wbValidate().join()'),/请选择裁判模型/);
 run("wiz.name='补选测试';wiz.judgeId='Sage-A1.5'");
 assert.equal(run('wbValidate().length'),0);
 assert.equal(snapshot().benchmarkParams.judge_model.id,'Sage-A1.5');
 run("openRunWizardForBench('automationbench')");
 assert.doesNotMatch(page(),/wbFieldJudge|裁判模型/);
 assert.doesNotMatch(page(),/<input id="wbFieldJudge"/);
 assert.match(page(),/aria-label="移除 AutomationBench"[^>]*><svg/);
 assert.doesNotMatch(page(),/>移除<|wbJudgeWarning/);
 assert.equal(run('wbFormIssues().wbFieldJudge'),undefined);
 assert.equal(snapshot().benchmarkParams.judge_model,undefined);
 run("state.models=[];openRunWizardForBench('taubench')");
 assert.match(page(),/id="wbFieldJudge"[^>]*disabled><option value="" disabled selected>暂无可用模型/);
 assert.match(run('wbValidate().join()'),/请选择裁判模型/);
 assert.equal(run("typeof openRunWizardForHarness"),'undefined');
 run("openRunWizard()");
 assert.equal(run('wbSnapshot().environment'),'docker');
 console.log('PASS resource presets, judge fallback, sample scope, read-only details and fresh model settings');
}

// A sample is a page in the current task/report. Human review is an independent workspace.
{
 const {run,nodes}=boot(),page=()=>nodes.get('pageBody').innerHTML;
 run(`const deepRun=wbRuns().find(r=>r.benchmark==='deepresearch_bench'),sample=deepRun.tasks[0];
   wbOpenRun(deepRun.id);wbFilterSamples('complete');wbSelectSample(sample.taskKey,true);
   document.getElementById('pageCanvas').scrollTop=170;
   wbOpenTask(deepRun.id,sample.taskKey);wbPickStep(49);wbPickStep(50);`);
 assert.equal(run('view.samplePage.index'),49);
 const context=page(),steps=page().split('class="wb-trace-side"')[1];
 assert.match(context,/wb-trace-info[\s\S]*步骤<\/dt><dd>50<\/dd>[\s\S]*开始时间<\/dt><dd>2026-12-11 17:35:04[\s\S]*完成时间<\/dt><dd>2026-12-11 18:02:35[\s\S]*耗时<\/dt><dd>27 分 31 秒/);
 assert.doesNotMatch(steps.split('</section>')[0],/m3-chip|已完成/);
 assert.doesNotMatch(page(),/模型最终输出|wb-step-time|轨迹时间跨度/);
 assert(run(`wbRuns().flatMap(r=>r.tasks).every(t=>wbStepDetail(t,t.steps.length-1).split(wbBlock(t.finalAnswer)).length===2)`));
 assert.match(steps,/id="wbTraceNav"[\s\S]*id="wbStepDetail"[\s\S]*wb-business-pager[\s\S]*aria-label="上一步"[^>]*disabled/);
 assert.match(nodes.get('wbStepDetail').innerHTML,/aria-label="下一步"[^>]*disabled/);
 assert.doesNotMatch(steps,/class="m3-card"/);
 assert.match(context,/执行轨迹.*评审材料.*参考答案/s);assert.doesNotMatch(context,/wb-sample-io|题目输入/);
 run("wbTraceTab('output')");assert(page().includes(run('wbConversation(sample,sample.humanRubric)')));assert.doesNotMatch(page(),/id="wbTraceNav"/);
 run("wbTraceTab('golden')");assert.match(page(),/参考答案.*wb-chat-answer/s);
 const missingAnswer=run("wbTrajectory({prompt:'test',groundTruth:'评分要求：核对依据'},0)");
 assert.match(missingAnswer,/未提供参考答案/);assert.doesNotMatch(missingAnswer,/m3-empty|◈/);
 run("wbTraceTab('trace')");assert.equal(run('view.samplePage.index'),49);
 assert.doesNotMatch(nodes.get('pageHeader').innerHTML,/wbBeginHuman|查看评审|查看评分/);
 assert.match(nodes.get('pageHeader').innerHTML,/>查看结果</);
 run('wbSwitchSample()');assertReadOnlyReport(nodes);run('wbSwitchSample()');
 assert(!nodes.get('sheetBody')?.innerHTML);
 run(`wbActiveBatch(deepRun).reviews[sample.taskKey]={ratings:Object.fromEntries(sample.humanRubric.dimensions.map(d=>[d.id,{value:d.overall?77:80}]))}`);
 assert.equal(run('view.module'),'runs');assert.match(page(),/aria-live="polite">50 \/ 50/);
 run('wbSwitchSample()');assertReadOnlyReport(nodes);
 const taskGrading=page();
 assert.match(taskGrading,/裁判评分.*专家评分.*总分.*49[.]69.*77[.]00.*50[.]07.*80[.]00.*46[.]87.*80[.]00.*52[.]58.*80[.]00.*52[.]01.*80[.]00/s);
 assert.match(taskGrading,/wb-chat-tools/);assert.doesNotMatch(taskGrading,/评分依据|专家评审标准/);
 run('wbSwitchSample();wbTaskClose()');assert.equal(nodes.get('pageCanvas').scrollTop,170);
 assert.equal(run('view.sampleSelected[0]===sample.taskKey'),true);
 assert.doesNotMatch(run("wbRenderList(wbList('results'))"),/77\.00|wbReportPreview/);
 run('wbOpenResult(deepRun.id)');assert.equal(run('view.scoreFilter'),undefined);
 assertReadOnlyReport(nodes);assert.match(page(),/查看题目/);
 assert.match(page(),/评分维度[\s\S]*裁判评分[\s\S]*专家评分[\s\S]*得分对比/);
 assert.equal((page().match(/class="wb-dual-bars"/g)||[]).length,4);
 assert.match(page(),/wb-dual-bars[\s\S]*width:50\.07\d*%[\s\S]*width:80%/);
 assert.doesNotMatch(page(),/有效题目|题平均|wb-bench-foot|逐题得分|题目评分明细/);run(`wbResultView('sample')`);const matrix=page();
 assert.match(matrix,/题目评分明细[\s\S]*洞察力[\s\S]*46\.87[\s\S]*80\.00/);assert.match(page(),/role="tab" aria-selected="true"[^>]*>题目</);
 run('wbOpenTask(deepRun.id,sample.taskKey)');assertScoreOnly(nodes);
 assert.equal(page(),taskGrading);assert.match(page(),/wb-answer-switch.*49[.]69.*77[.]00/s);
 assert.doesNotMatch(page(),/四项等权平均/);run('wbTaskClose()');
 assert.match(page(),/专家 · 77[.]00/s);assert.match(page(),/49\.69/);
 run(`wbResultView('sample');wbOpenTask(deepRun.id,sample.taskKey)`);
 assert.equal(run('view.samplePage.kind'),'score');assert.doesNotMatch(page(),/评分题目|原始得分与加权均值/);
 assertScoreOnly(nodes);run('wbSwitchSample()');assert.equal(run('view.samplePage.kind'),'score');assertScoreOnly(nodes);
 run('wbTaskClose()');assert.doesNotMatch(page(),/aria-label="裁判评分"|有失分项|wbFilterSamples/);
 run('wbSourceTask()');assert.equal(run('wbSampleFilter()'),'complete');assert.equal(run('view.module'),'runs');
 run(`navTo('results');wbOpenResult(deepRun.id,'human');wbDrillSamples(deepRun.benchmark);wbSourceTask();wbBackToResult()`);
 assert.equal(run('view.reportFocus'),'human');assert.match(page(),/题目评分明细/);
 assertReadOnlyReport(nodes);assert.match(page(),/专家 · 77\.00/s);assert.doesNotMatch(page(),/>评审状态</);assert.doesNotMatch(page(),/评分与备注/);
 run('wbOpenTask(deepRun.id,sample.taskKey)');assertReadOnlyReport(nodes);assert.match(page(),/裁判评分/);assert.doesNotMatch(page(),/专家评分明细|wb-grade-review|暂无备注/);
 run(`view.samplePage.kind='trace';renderApp()`);assertScoreOnly(nodes);run('wbTaskClose()');assert.equal(run('view.analysis.review'),undefined);
 run('wbReturnReport()');assert.equal(run('view.runId'),null);
 assert.match(run(`wbTrajectory({state:'timeout',steps:[],issues:['<tag>']},0)`),/暂无可用轨迹/);
 assert.doesNotMatch(run(`wbTrajectory({state:'timeout',steps:[],issues:['<tag>']},0)`),/<tag>|时间跨度|NaN/);
 assert.equal(run(`wbTraceTime([{started_at:'2026-01-01 00:00:01',finished_at:'2026-01-01 00:00:00'}])`),'');
 assert.equal(run(`wbSampleScore({state:'timeout',correct:false})`),'—');
 assert.equal(run(`wbVisibleTasks({tasks:[{state:'timeout',correct:false}]},'complete').length`),0);
 assert.doesNotMatch(run(`wbSampleGrading({...sample,machineMetrics:{score:0}},deepRun)`).split('<aside class="m3-card wb-grade-header"')[1],/NaN|undefined|最低|最高/);
 console.log('PASS nested task, trajectory, grading, review submission, report return and missing evidence');
}

function assertScoreOnly(nodes){
 assertReadOnlyReport(nodes);
 const html=nodes.get('pageHeader').innerHTML+nodes.get('pageBody').innerHTML;
 assert.match(html,/返回评测结果详情/);assert.doesNotMatch(html,/评分依据|判定依据|裁判评语|wb-result-evidence/);
 assert.match(html,/wb-grade-info.*被测对象.*裁判 <b>[^<]+<\/b>.*题目 ID/s);
 assert.doesNotMatch(html,/题目详情|题目轨迹|wbSwitchSample|wbTraceNav|wbPickStep/);
}
function assertReadOnlyReport(nodes){
 const html=nodes.get('pageHeader').innerHTML+nodes.get('pageBody').innerHTML;
 assert.doesNotMatch(html,/wbBeginHuman|wbAssignSamples|wbSelectSample|wbSampleActions|wbReviewScope\(|wbOpenDispatchPage|wbAssignedReview|评审此评测集|评审所选|加入待评|取消指定/);
}

// A multi-benchmark task keeps a single shared review ledger, but all analysis is scoped.
{
 const {run,nodes,store}=boot(),page=()=>nodes.get('pageBody').innerHTML;
 run(`openRunWizardForBench('taubench');wiz.name='多评测集';wbConfigureBench(1);const otherId=wiz.bench;
  wbConfigureBench(2);wbRemoveBench();wbConfigureBench(0);submitRunWizard();const createdId=view.runId;wbComplete(createdId);const joint=wbRun(createdId);`);
 assert.equal(run('joint.tasks.length'),16);
 assert.equal(run('new Set(joint.tasks.map(t=>t.taskKey)).size'),16);
 assert.equal(run('joint.score'),null);
 assert.match(page(),/题目执行明细/);assert.doesNotMatch(page(),/维度得分|判定结果|裁判评分(?!状态)|查看评分/);
 run(`wbTaskTab('logs')`);assert.equal((page().match(/<pre /g)||[]).length,1);
 run(`wbOpenResult(createdId);const groups=wbBenchScopes(joint);`);
 assert.equal((page().match(/class="m3-card wb-bench-card"/g)||[]).length,2);assert.doesNotMatch(page(),/wb-scope-list|评测集评分概览/);assert.match(page(),/<dt>题目<[/]dt><dd title="16">16<[/]dd>/);
 assert.equal((page().match(/>查看题目</g)||[]).length,2);assert.doesNotMatch(page(),/查看分析|当前分析/);assert.doesNotMatch(page(),/运行环境|轨迹步数|执行进度/);
 assert.equal(run('groups.length'),2);assert.equal(run('groups.every(s=>s.valid.length===8&&s.total===8)'),true);
 run(`wbDrillSamples(otherId)`);assertReadOnlyReport(nodes);
 run('wbOpenResult(createdId);wbChooseScope(otherId);');
 assertReadOnlyReport(nodes);assert.doesNotMatch(page(),/已评 \d|专家评审进度|得分分布/);
 assert.match(page(),/wb-bench-card[\s\S]*专家评分/);assert.doesNotMatch(page(),/评审覆盖率|核心指标/);assert.doesNotMatch(page(),/题目评分明细/);
 run(`wbDrillSamples(otherId);wbOpenTask(createdId,groups[1].tasks[0].taskKey)`);
 assert.match(page(),/专家评分.*<strong>—/s);assertReadOnlyReport(nodes);
 assert.match(page(),/wb-golden/);assert.doesNotMatch(page(),/判定依据/);assert.doesNotMatch(page(),/未记录原始输入|模拟评分|未记录评分标准|RACE 相对评分|四项等权平均/);
 run(`wbTaskClose();wbScoreOption('query','sample-002');wbOpenTask(createdId,groups[1].tasks[1].taskKey)`);
 assert.equal(run('view.samplePage.keys.length'),1);
 run(`wbSwitchSample();wbTaskClose();wbSourceTask();wbBackToResult()`);
 assert(run(`view.analysis.bench===otherId&&view.analysis.query==='sample-002'`));
 run(`wbResultView('bench')`);
 assert.doesNotMatch(page(),/wb-score-tools/);
 run(`wbResultView('sample');wbChooseScope('')`);
 assert.match(page(),/class="wb-result-tabs".*?role="tablist".*?class="wb-score-tools".*?id="reportPanel"/s);
 assert.equal((page().match(/class="m3-list-toolbar"/g)||[]).length,1);
 assert.doesNotMatch(page(),/class="m3-card-hd"|>题目评分明细<|class="wb-sample-count"/);
 assert.match(page(),/搜索题目 ID 或内容.*选择评测集.*wbScoreRows/s);
 assert.doesNotMatch(page(),/wbScoreCount|>重置<|显示 \d+ \/ \d+ 道题/);
 assert.equal((page().match(/>详情</g)||[]).length,2);assert.doesNotMatch(page(),/wbScoreOption\(&#39;ascending/);
 run(`wbOpenTask(createdId,groups[0].tasks[1].taskKey);wbStepSample(1)`);
 assert.equal(run('view.samplePage.taskKey===groups[1].tasks[1].taskKey'),true);assertScoreOnly(nodes);
 run(`wbTaskClose();wbChooseScope(otherId);wbResetSamples();wbOpenTask(createdId,groups[1].tasks[0].taskKey);wbStepSample(1)`);
 assert(run('view.samplePage.taskKey===groups[1].tasks[1].taskKey'));run('wbTaskClose()');
 const saved=boot(JSON.parse(store.get(run('STORE_KEY'))));
 assert.equal(saved.run(`wbBenchScopes(wbRun('${run('createdId')}')).length`),2);
 assert.equal(run('wbBenchScopes(joint)[1].tasks.length'),8);
 run(`wbActiveBatch(joint).reviews[groups[0].tasks[0].taskKey]={decision:'acceptable'};navTo('results');
  wbUpdateList('resultSearch','多评测集');wbUpdateList('resultReview','partial')`);
 assert.equal(run(`wbList('results').rows[0].lines[0].human.valid`),1);
 assert.match(page(),/>部分完成</);
 run(`wbUpdateList('resultBench',otherId)`);assert.match(page(),/暂无匹配的评测结果/);
 run(`wbUpdateList('resultReview','')`);assert.equal(run(`wbList('results').rows[0].lines.length`),1);
 run(`const list=wbList('results');const jump=list.columns.find(c=>c.label==='任务名称').value(list.rows[0]).action;`);
 assert.equal(run(`list.columns.find(c=>c.label==='专家评分').value(list.rows[0])`),'—');
 run(run('jump'));assert(run(`view.analysis.bench===otherId`));
 run(`navTo('reviews');view.reviewSearch=joint.name;view.reviewBench=otherId;
   const queueBatch=wbActiveBatch(joint),secondKey=groups[1].tasks[1].taskKey;
   renderApp()`);
 assert.equal(run("wbList('reviews').rows.length"),0);
 run(`wbDispatches=[{id:'JOB1',runId:createdId,profileId:wbRoster[0].id,keys:[secondKey],reviews:{}}];renderApp()`);
 assert.equal(run(`wbList('reviews').rows[0].total`),1);
 assert.doesNotMatch(page(),/wbReviewPreview|评测集数量|样本数量|wb-review-count|关联任务/);
 assert.match(page(),/m3-bar.*wb-percent">0%</s);
 assert.match(page(),/专家.*题目.*进度.*>1<.*aria-valuetext="题目进度 0 [/] 1".*wb-percent">0%/s);
 assert.doesNotMatch(page(),/未发起|追加|查看报告/);
 assert.match(page(),/>查看题目</);
 run(`view.reviewBench='';renderApp()`);
 assert.equal(run("wbList('reviews').rows[0].total"),1);
 assert.match(page(),/未完成/);assert.match(page(),/<th [^>]*>编号<\/th>/);
 run(`view.reviewBench=groups[0].id;
   for(const t of groups[0].tasks)queueBatch.reviews[t.taskKey]=queueBatch.reviews[groups[0].tasks[0].taskKey];
   renderApp()`);
 assert.equal(run(`wbList('reviews').rows.length`),0);
 assert.match(page(),/暂无匹配专家/);
 run(`wbReviewTab('questions')`);assert.doesNotMatch(page(),/wbOpenReviewQuestion|wbOpenBatchResult|>详情</);
 run(`navTo('runs');view.wbSearch=joint.name;renderApp()`);
 assert.doesNotMatch(page(),/wbPreviewReport|role="tooltip"|wbRunPreview|wb-evaluation/);
 assert.match(page(),/wbOpenRun\([^>]*>详情<.*?wbOpenResult\([^>]*>结果</s);
 assert.doesNotMatch(page(),/wbOpenDispatchPage/);
 assert.match(page(),/>2<.*>16</s);
 assert.doesNotMatch(page(),/<th>执行失败|<th>已完成/);
 assert.equal(run('typeof wbRetryRun'),'undefined');
 assert.equal(run('typeof wbCanRetry'),'undefined');
 run('wbOpenRun(createdId)');
 assert.equal((page().match(/class="wb-set-row"/g)||[]).length,2);
 assert.doesNotMatch(page(),/>评测集<\/th>|轨迹步数|轨迹时间跨度|>专家评审<\/th>|评审所选/);
 run("wbToggleTaskSet(groups[1].id);wbToggleTaskPage(true)");
 assert.equal(run('view.sampleSelected.length'),8);
 run("wbFilterSamples('waiting')");
 assert.equal(run('view.sampleSelected.length'),8);
 assert.match(page(),/暂无匹配题目.*显示全部题目/s);
 console.log('PASS multi-benchmark setup, scoped selection, review, return, and reload');
}
{
 const {run,nodes}=boot();
 run(`const d=wbRuns().find(r=>r.benchmark==='deepresearch_bench'),g=wbRuns().find(r=>r.benchmark==='gdpval_ac');
  const mixed={...d.original,id:'mixed',name:'复合结果',benchmarks:[d,g].map(x=>({id:x.benchmark,machineMetric:x.machineMetric})),
    tasks:[d,g].map(x=>({...x.tasks[0],taskId:'1',taskKey:x.benchmark+'/1',benchmarkId:x.benchmark}))};
  mixed.benchmarks.push({id:'empty',total:2});state.runs.unshift(mixed);wbOpenResult('mixed')`);
 const page=()=>nodes.get('pageBody').innerHTML;
 assert.match(page(),/洞察力/);assert.match(page(),/46\.87/);
 run(`wbChooseScope('gdpval_ac')`);assert.match(page(),/65\.15/);assert.doesNotMatch(page(),/43 \/ 66|原始得分|失分 \d+ 项/);
 run(`wbDrillSamples('gdpval_ac')`);assert.match(page(),/结构与身份/);assert.doesNotMatch(page(),/洞察力|分组汇总|全部维度|全部分数/);
 run(`wbOpenTask('mixed','gdpval_ac/1')`);assert.match(page(),/mTBI_SOAP_note/);assert.doesNotMatch(page(),/SOAP 分节标题/);run('wbTaskClose()');
 run(`wbResultView('bench');wbChooseScope('empty')`);assert(!run(`'dimension' in view.analysis||'band' in view.analysis`));
 assert.match(page(),/未返回题目明细/);assert.doesNotMatch(page(),/评审此评测集|查看评分/);
 run(`wbResultView('sample')`);assert.match(page(),/暂无题目明细/);
 run(`wbChooseScope('');wbOpenTask('mixed','deepresearch_bench/1');wbStepSample(1)`);
 assert.equal(run('view.samplePage.taskKey'),'gdpval_ac/1');
 console.log('PASS heterogeneous score types and missing benchmark records');
}

// A review launch chooses an existing run and a temporary scope, never a new ledger.
{
 const {run,nodes,store}=boot();
 run(`navTo('reviews');wbOpenDispatchPage();const tour=wbRun('SIM-THREE-BENCH-24');`);
 assert.equal(run('wbPlan'),null);
 run('wbOpenRun(tour.id);wbSelectSample(tour.tasks[0].taskKey,true);wbOpenDispatchPage()');
 assert.match(nodes.get('pageHeader').innerHTML,/分发题目/);
 assert.match(nodes.get('pageBody').innerHTML,/所选题目.*>专家<.*wb-picker-count.*>0 人<.*选择专家.*确认分发/s);
 assert.doesNotMatch(nodes.get('pageBody').innerHTML,/>已分发<[/]th>/);
 assert.doesNotMatch(nodes.get('pageBody').innerHTML,/随机抽题|每人题量|wbReviewSource|分发方式|全员同题/);
 assert.equal(run('wbPlan.keys.length'),1);
 assert(run(`wbBenchScopes(tour).length===3&&wbBenchScopes(tour).every(s=>s.valid.length===8&&s.tasks.every((t,i)=>t.taskId===wbScopeIds(s.id)[i]&&t.prompt&&t.finalAnswer&&t.humanRubric))`));
 assert.equal(run('view.module'),'reviewEditor');assert.match(nodes.get('pageBody').innerHTML,/wbDispatchFooter/);
 run('wbLeaveDispatch()');assert.equal(run('view.module'),'runs');
 run(`navTo('reviews')`);
 run(`const k=tour.tasks[8].taskKey,b=wbActiveBatch(tour);
   b.reviews[k]={ratings:Object.fromEntries(b.rubrics[k].dimensions.map(d=>[d.id,{value:5}])),updatedAt:new Date().toISOString()};save()`);
 assert.doesNotMatch(run('JSON.stringify(wbActiveBatch(tour))'),/旧评价|"history"/);
 const saved=JSON.parse(store.get(storeKey)),record=saved.humanBatches.find(x=>x.runId==='SIM-THREE-BENCH-24').reviews[run('k')];
 record.comment='最新评价';Object.values(record.ratings)[0].note='分项说明旧值';
 record.history=[{comment:'旧评价'}];saved.archivedReviewSets=[{comment:'旧评价'}];
 const upgraded=boot(saved);
 assert.doesNotMatch(upgraded.store.get(storeKey),/旧评价|archivedReviewSets|"history"/);
 assert.doesNotMatch(upgraded.store.get(storeKey),/最新评价|分项说明旧值/);
 const kept=JSON.parse(upgraded.store.get(storeKey)).humanBatches.find(x=>x.runId==='SIM-THREE-BENCH-24').reviews[run('k')];
 assert.deepEqual(Object.values(kept.ratings)[0],{value:5});assert.equal(kept.updatedAt,record.updatedAt);
 assert.equal(upgraded.run(`wbBatches(wbRun('SIM-THREE-BENCH-24')).length`),1);
}

// The task table stays grouped across page boundaries and scopes batch selection to the current page.
{
 const {run,nodes}=boot(),body=()=>nodes.get('pageBody').innerHTML;
 run(`wbOpenRun('SIM-THREE-BENCH-24')`);
 assert.equal(run('wbSampleStatusOptions(wbBenchScopes(wbRun(view.runId))).map(x=>x[1]).join()'),'全部状态,待执行,执行中,已完成,失败');
 const toolbar=body().split('wb-task-tools')[1].split('id="wbTaskPanel"')[0];
 assert.doesNotMatch(toolbar,/type="search"|搜索题目|全部评测集|aria-label="评测集"/);
 assert.equal((toolbar.match(/<select /g)||[]).length,1);
 assert.match(toolbar,/aria-label="题目状态".*wbSampleActions/s);
 const taskCard=body().split('>任务信息</h3>')[1].split('</dl>')[0];
 assert.deepEqual(Array.from(taskCard.matchAll(/<dt>([^<]+)<\/dt>/g),m=>m[1]),['被测对象','评测集','裁判','任务描述']);
 assert.equal((body().match(/共 8 题<[/]span><span>裁判：GPT-5\.5/g)||[]).length,3);assert.doesNotMatch(body(),/裁判模型 —|评分方式/);
 assert.match(body(),/class="wb-result-tabs".*role="tablist".*wb-task-tools.*wbSampleActions.*id="wbTaskPanel"/s);
 assert.equal(run("wbScopeMeta({judgeType:'无需',total:8})"),'<span class="wb-scope-meta"><span>共 8 题</span></span>');
 assert.equal(run("wbScopeMeta({total:3})"),'<span class="wb-scope-meta"><span>共 3 题</span></span>');
 assert.match(run("wbScopeMeta({total:3,entry:{judgeModel:'<test>'}},1)"),/共 3 题（匹配 1 题）.*裁判：&lt;test&gt;/);
 assert.match(taskCard,/ID：<span>RUN-20261214-090000[\s\S]*BrowseComp、DeepResearch Bench、ResearchRubrics[\s\S]*任务描述/);
 assert.doesNotMatch(body(),/24 \/ 24 题/);
 assert.deepEqual(Array.from(body().split('id="wbTaskRows"')[1].split('</thead>')[0].matchAll(/<th [^>]*>([^<]*)<\/th>/g),m=>m[1]),['题目 ID','题目内容','状态','操作']);
 assert.equal((body().match(/class="wb-set-row"/g)||[]).length,3);
 assert.equal((body().match(/>详情<\/button>/g)||[]).length,24);
 assert.match(body(),/<\/button><strong>BrowseComp<\/strong>/);
 assert.doesNotMatch(body(),/已执行 8\/8|已评分 8\/8|只看此评测集|下一页/);
 const rows=()=>nodes.get('wbTaskRows').innerHTML;
 assert.doesNotMatch(body(),/wb-set-status/);
 run(`wbToggleTaskSet('browsecomp');wbToggleTaskSet('deepresearch_bench')`);
 assert.equal((rows().match(/class="wb-set-status"[^>]*><span class="m3-chip chip-success">已完成/g)||[]).length,2);
 for(const [states,runStatus,label] of [
   [['pending','pending'],'运行中','待执行'],[['completed','pending'],'运行中','执行中'],
   [['completed','failed'],'已完成','执行失败'],[['completed','completed'],'执行失败','已完成']
 ]){
   const tasks=states.map(state=>({state,status:state,...state==='completed'?{correct:false}:{}}));
   assert.equal(run(`wbSetStatus({tasks:${JSON.stringify(tasks)},total:2},'${runStatus}').label`),label);
 }
 assert.equal((rows().match(/>详情<\/button>/g)||[]).length,8);
 assert.match(rows(),/researchrubrics-sample-008/);
 run('wbToggleTaskPage(true)');assert.equal(run('view.sampleSelected.length'),8);
 run(`wbOpenTask(view.runId,view.sampleSelected[0])`);assert.equal(run('view.samplePage.keys.length'),8);
 run(`wbTaskClose();wbToggleTaskSet('researchrubrics')`);
 assert.equal(run('view.sampleSelected.length'),8);assert.match(rows(),/disabled aria-label="全选可见的可评题目"/);
 assert.equal((rows().match(/class="wb-set-row"/g)||[]).length,3);
 run(`wbToggleTaskSet('researchrubrics');wbToggleTaskSet('browsecomp');wbToggleTaskSet('deepresearch_bench')`);
 run(`const big=wbRun(view.runId).original.tasks;for(let i=0;i<13;i++)big.push({...big[0],taskKey:'extra'+i,taskId:'extra'+i,prompt:'extra'});
 wbSetGroupPage('browsecomp',2)`);
 assert.match(rows(),/wb-table-pager.*wb-business-pager.*上一页.*2 [/] 2.*下一页.*disabled/s);
 assert.match(rows(),/extra12/);assert.equal((rows().match(/>详情<\/button>/g)||[]).length,17);
 run(`wbToggleTaskSet('deepresearch_bench')`);assert.match(rows(),/extra12/);
 run(`wbFilterSamples('complete')`);assert.equal(run('wbTaskSamples(wbRun(view.runId)).length'),36);
 assert.equal(run('view.collapsedSets.length'),0);
 assert.equal(run('Object.keys(view.taskPages).length'),0);
 run(`wbTaskTab('logs')`);
 assert.match(body(),/加载三个[\s\S]*全部题目已完成评分/);
 run(`wbOpenRun('REAL-deepresearch_bench-20261211_200514','logs')`);
 assert.equal((body().match(/<pre /g)||[]).length,1);
 assert.match(body(),/wb-log-time">20:05:14<.*wb-log-INFO">INFO<.*wb-log-module">runtime.runner</);
 assert.match(body().replace(/<[^>]+>/g,''),/20:05:14 INFO/);
 assert.match(run(`wbLogLine('12:00:01 ERROR worker.test  <bad>')`),/wb-log-ERROR.*&lt;bad&gt;/);
 assert.match(run(`wbLogLine('    traceback')`),/>    traceback</);
 assert.doesNotMatch(body(),/<details|<select|type="search"|完整导入日志|progress\.jsonl|run_started|来源：/);
 assert.match(run(`renderTaskLogs({original:{}})`),/暂无执行日志/);
 assert.match(run(`renderTaskLogs({original:{sourceFiles:{'progress.jsonl':'{"event":"run_started"}'}}})`),/run_started/);
 assert.match(run(`renderTaskLogs({original:{sourceFiles:{'run.log':'<test>'}}})`),/&lt;test&gt;/);
}

// Review scope, resume, read-only and editable modes.
{
 const {run,nodes}=boot();
 run(`navTo('reviews');const tour=wbRun('SIM-THREE-BENCH-24');wbUpdateList('reviewBench','deepresearch_bench');wbOpenDispatchPage()`);
 assert.equal(run('wbPlan'),null);assert.equal(run('view.module'),'reviews');
 run(`wbUpdateList('reviewStatus','pending')`);
 assert.equal(run("wbList('reviews').rows.length"),0);
 run(`wbUpdateList('reviewSearch','测试');wbUpdateList('reviewSearch','')`);
 assert.equal(run('view.reviewStatus'),'pending');
 run(`wbUpdateList('reviewStatus','')`);assert.equal(run('view.reviewBench'),'deepresearch_bench');
 run(`wbUpdateList('reviewSearch',tour.name);wbUpdateList('reviewBench','')`);
 assert(run('view.reviewSearch===tour.name'));run(`wbUpdateList('reviewSearch','')`);
 assert.doesNotMatch(run(`wbEvidenceLink('javascript:alert(1)','链接')`),/href/);
 assert.doesNotMatch(run(`wbAnswerText('<img src=x> [内容](javascript:x)')`),/<img|href/);
}
{
 const {run,nodes}=boot();
 run(`wbOpenRun('SIM-THREE-BENCH-24');const reviewKeys=wbRun(view.runId).tasks.map(t=>t.taskKey)`);
 const markup=nodes.get('pageBody').innerHTML;
 assert.match(markup,/id="wbSampleActions"[\s\S]*id="wbTaskRows"/);
 assert.doesNotMatch(markup.split('id="wbTaskRows"')[1],/wbBeginHuman|查看评审|评审所选/);
 const controls=()=>nodes.get('wbSampleActions').innerHTML;
 run(`wbSelectSample(reviewKeys[0],true);wbSelectSample(reviewKeys[1],true)`);
 assert.match(controls(),/>分发（2）</);assert.doesNotMatch(controls(),/已选 2 题|取消选择/);
 run(`wbSelectSample(reviewKeys[1],false)`);assert.match(controls(),/>分发（1）</);
 run(`wbToggleTaskSet('browsecomp')`);assert.match(controls(),/>分发（1）</);
 run(`wbToggleTaskPage(true)`);assert.match(controls(),/>分发（17）</);
 run(`wbFilterSamples('complete')`);assert.match(nodes.get('pageBody').innerHTML,/>分发（17）</);
}

// A sample's state drives the trace, task progress, score eligibility and report availability.
{
 const start=`openRunWizardForBench('browsecomp');wiz.name='联动测试';submitRunWizard();
  const liveId=view.runId,sim=runById(liveId),live=()=>wbRun(liveId),first=sim.tasks[0]`;
 const {run}=boot();run(start);
 assert.equal(run(`sim.tasks.length`),8);
 assert.equal(run(`wbVisibleTasks(live(),'waiting').length`),8);
 assert.doesNotMatch(run(`wbTaskRows(live())`),/>详情</);
 for(const [step,label] of ['执行中','执行中','已完成'].entries()){
  run(`wbAdvanceRun(sim)`);
  assert.equal(run('first.steps.length'),step+1);
  assert.equal(run('wbSampleGroup(first).label'),label);
  assert.match(run('wbTaskRows(live())'),new RegExp('>'+label+'<'));
  const info=run('wbTrajectory(first,0)').split('class="wb-trace-info"')[1].split('</section>')[0];
  assert.doesNotMatch(info,/m3-chip|执行中|已完成/);
  assert.equal(info.includes('完成时间</dt><dd>—'),step<2);
  assert.equal(run('wbMachineValid(first)'),step===2);
  assert.equal(run('wbTaskProgress(live()).done'),step===2?2:0);
  assert.equal(run('wbHasReport(live())'),false);
 }
 assert.equal(run(`wbSampleStatusOptions(wbBenchScopes(live())).map(x=>x[1]).join()`),'全部状态,待执行,执行中,已完成,失败');
 assert.equal(run(`['complete','running','waiting'].map(key=>wbVisibleTasks(live(),key).length).join()`),'2,4,2');
 assert.match(run('wbExecutionSummary(live())'),/25%/);
 run('wbComplete(liveId)');
 assert.equal(run('wbTaskProgress(live()).done'),8);
 assert.equal(run('wbBenchScopes(live())[0].valid.length'),8);
 assert(run('wbHasReport(live())&&wbActiveBatch(live())'));
 assert.equal(run('wbBenchScopes(live())[0].score.value'),run('100*sim.tasks.filter(t=>t.correct).length/8'));
 const active=boot();active.run(start);
 assert.equal(active.run('typeof wbCancel'),'undefined');
 assert.doesNotMatch(active.nodes.get('pageHeader').innerHTML,/停止任务|取消任务/);
 for(const status of ['待执行','运行中']){
   active.run(`sim.status='${status}';wbOpenRun(liveId)`);
   assert.doesNotMatch(active.nodes.get('pageHeader').innerHTML,/停止任务|取消任务/);
   assert.equal(active.run('wbCanDeleteRun(sim)'),false);
   assert.throws(()=>active.run("wbLocalDispatch('removeRun',{runId:liveId,versions:[]})"),/请确认任务状态/);
 }
 run(`const mixed={tasks:[{state:'normal',correct:false},{state:'normal',machineMetrics:{score:0}},
   {state:'timeout',correct:true},{state:'normal',scoreError:'异常',machineMetrics:{score:1}},{state:'running'}],original:{progress:{total:6,done:6}}}`);
 assert.equal(run(`mixed.tasks.map(t=>wbSampleState(t).key).join()`),'complete,complete,executionError,scoreError,running');
 assert.equal(run(`mixed.tasks.map(wbSampleScore).join()`),'0.00,0.00,—,—,—');
 assert.equal(run(`wbTaskProgress(mixed).done`),5);
 console.log('PASS staged simulation, trace, zero scores, failures, partial progress, active run protection and report creation');
}

{
 const {run,nodes}=boot(),page=()=>nodes.get('pageBody').innerHTML;
 run("wbOpenResult('SIM-THREE-BENCH-24')");
 const names='BrowseComp、DeepResearch Bench、ResearchRubrics';
 assert.ok(page().includes('title="'+names+'">'+names+'</dd>'));
 assert.match(page(),/<dt>题目<[/]dt><dd title="24">24<[/]dd>/);
 assert.equal((page().match(/<span>共 8 题<[/]span><span>裁判：GPT-5\.5<[/]span>/g)||[]).length,3);
 assert.doesNotMatch(page(),/demo-v1|题目总数|8 道题/);
 run("wbResultView('sample')");
 assert.match(page(),/搜索题目 ID 或内容.*选择评测集/s);
 assert.doesNotMatch(page(),/aria-label="裁判评分"|有失分项|wbFilterSamples/);
 assert.equal((page().match(/>详情</g)||[]).length,24);
 run("wbChooseScope('deepresearch_bench')");
 assert.doesNotMatch(page(),/aria-label="裁判评分"|有失分项|wbFilterSamples/);
 assert.equal((page().match(/>详情</g)||[]).length,8);
}
