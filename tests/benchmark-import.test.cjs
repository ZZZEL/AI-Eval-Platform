const vm=require('vm'),assert=require('assert');
const appScripts = require('./load-app.cjs')(process.argv[2]);
function boot(initial){
 const store=new Map(initial?[['agenteval_ac_four_v1',JSON.stringify(initial)]]:[]);
 const el=()=>({innerHTML:'',textContent:'',value:'',style:{},dataset:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},setAttribute(){},removeAttribute(){},querySelectorAll(){return []},focus(){},appendChild(){},remove(){}});
 const nodes=new Map(); const context={TextDecoder,Uint8Array,DecompressionStream,File,atob,crypto:require('node:crypto').webcrypto,console,Date,Math,JSON,Number,String,Object,Array,Set,Blob,URL,confirm:()=>true,setTimeout:()=>0,clearTimeout(){},sessionStorage:{getItem:()=>'1'},window:{addEventListener(){}},document:{body:el(),addEventListener(){},getElementById(id){if(!nodes.has(id))nodes.set(id,el());return nodes.get(id)},querySelector(){return el()},querySelectorAll(){return []},createElement:el},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 context.crypto=require('node:crypto').webcrypto;vm.createContext(context);appScripts.run(context);return {run:s=>vm.runInContext(s,context),store,nodes};
}
const {test}=require('node:test');
const template=(run,name='new.zip',key='benchQuestionsZip')=>new File([Buffer.from(run(key),'base64')],name);
test('自定义题目导入、跨集创建、分数及删除后历史快照',async()=>{
 const {run,nodes}=boot();
 const inspect=run('inspectBenchFiles');
 const file=text=>({name:'qa.jsonl',size:text.length,text:async()=>text});
 const sample=JSON.stringify({id:'one',question:'Q',answer:'A'});
 for(const text of ['', '{','{}',sample+'\n'+sample])await assert.rejects(inspect('qa',[file(text)]));
 const dir=['task.toml','instruction.md','environment/Dockerfile','tests/test.sh'].map(name=>({path:'suite/a/'+name,size:10,text:async()=>'目录指令'}));
 await assert.rejects(inspect('harbor',dir.slice(0,3)),/test.sh/);
 assert.equal((await inspect('harbor',dir)).count,1);
 run(`openRegisterBenchSheet();document.getElementById('cbName').value='题目';submitRegisterBench()`);
 assert.equal(run('state.customBenchmarks.length'),0);
 assert.match(nodes.get('sheetBody').innerHTML,/id="cbDrop".*?<svg.*?>选择文件<.*?<small>[^<]*ZIP[^<]*20 MiB[^<]*<\/small>/s);
 const input=nodes.get('cbFile');input.files=[template(run)];await run(`checkBenchFile(document.getElementById('cbFile'))`);
 run('submitRegisterBench()');assert.equal(run('state.customBenchmarks.length'),0);
 assert.match(nodes.get('cbReadout').innerHTML,/题目数量.*1 题/);
 run(`document.getElementById('cbDim').value='工具调用';submitRegisterBench()`);
 assert.equal(run('state.customBenchmarks[0][2]'),'工具调用');assert.equal(run('state.customBenchmarks[0][8].count'),1);
 run(`const customId=state.customBenchmarks[0][0];BENCHMARKS.push(['legacy','旧配置','','','','','',true]);const before=state.runs.length;openRunWizard("native");wiz.name='测试'`);
 assert(run(`wbList('benchmarks').rows.some(b=>b[0]==='legacy')`));
 for(const id of ['legacy','harbor']){
   run(`wiz.bench=${JSON.stringify(id)};selectBenchmarkDefaults(wiz.bench)`);
   assert.ok(run('wbFormIssues().wbFieldBench'));assert.equal(run('wbScopeIds(wiz.bench).length'),0);
   run('submitRunWizard()');assert.ok(run('state.runs.length===before'));
 }
 run(`openRunWizardForBench('browsecomp');wiz.name='多评测集';wbConfigureBench(1,customId)`);
 assert.equal((nodes.get('pageBody').innerHTML.match(/id="wbFieldJudge/g)||[]).length,1);
 await run('submitRunWizard()');
 assert.ok(run('state.runs.length===before+1'));
 run(`const created=state.runs[0];removeCustomBench(customId);wbComplete(created.id)`);
 assert(run(`!availableTaskBenches().some(b=>b[0]===customId)&&created.tasks.length===9&&created.status==='已完成'`));
 assert(run(`created.tasks.some(t=>t.taskId==='q1'&&t.prompt.includes('1+1')&&t.groundTruth==='2')`));
 assert.equal(run('wbBenchScopes(wbRun(created.id))[1].name'),'题目');
});
test('只接受单个 ZIP，拖入交互模板后保留任务 ID，移除后清空',async()=>{
 const {run,nodes}=boot();run('openRegisterBenchSheet()');
 const html=nodes.get('sheetBody').innerHTML;
 assert.match(html,/accept=".zip"/);assert.doesNotMatch(html,/webkitdirectory|选择文件夹|先解压/);
 const check=run('checkBenchFile'),zip=template(run,'suite.zip','benchFolderZip');
 for(const files of [[new File(['{}'],'q.jsonl')],[zip,zip],[new File(['bad'],'bad.zip')]]){
   await check({files});assert(!nodes.get('cbSource').checkedData);assert.match(nodes.get('cbHint').textContent,/ZIP/);
 }
 await check(null,{items:[{webkitGetAsEntry:()=>({isDirectory:true})}]});
 assert.match(nodes.get('cbHint').textContent,/ZIP/);
 await check(null,{files:[zip]});
 assert.equal(nodes.get('cbFilename').textContent,'suite.zip');assert(nodes.get('cbDrop').hidden);
 assert.equal(nodes.get('cbSource').checkedData.samples[0].id,'task-001');
 assert.match(nodes.get('cbReadout').innerHTML,/题目数量.*1 题/);
 run('clearBenchInput()');assert.equal(nodes.get('cbSource').checkedData,null);
 assert(!run(`wbList('benchmarks').rows.some(b=>b[0]==='harbor')`));
});
test('列表操作与任务准入一致，修改名称保留题目摘要',()=>{
 const {run,nodes}=boot();
 assert(run(`WB_CATALOG_BENCH.every(b=>availableTaskBenches().includes(b))`));
 run(`navTo('benchmarks');wbUpdateList('benchSearch','workspacebench')`);
 assert.match(nodes.get('pageBody').innerHTML,/内置.*详情/s);assert.doesNotMatch(nodes.get('pageBody').innerHTML,/状态|协议不兼容|新建评测/);
 run(`BENCHMARKS.push(['local-qa','旧名称',DIMS[0],'静态','确定性匹配','text','',true,{format:'JSONL',source:'a.jsonl',count:3}]);openRegisterBenchSheet('local-qa')`);
 nodes.get('cbSource').dataset.edit='local-qa';run(`clearBenchInput();document.getElementById('cbName').value='改名';submitRegisterBench()`);
 assert.equal(run(`benchById('local-qa')[1]`),'改名');assert.equal(run(`benchCount(benchById('local-qa'))`),3);
 run(`removeCustomBench('local-qa');removeCustomBench('browsecomp')`);assert(run(`!benchById('local-qa')&&!!benchById('browsecomp')`));
});

test('内置裁判类型与官方默认配置一致',()=>{
 const {run}=boot();
 assert(run(`OFFICIAL_CATALOG.benchmarks.every(b=>!!b.requirements?.judgeModel===(benchJudgeType(benchById(b.id))!=='无需'))`));
 for(const [id,type] of Object.entries({browsecomp:'LLM',taubench:'LLM',pinchbench:'LLM',researchrubrics:'LLM',bfcl:'无需',workspacebench:'Agentic',aa_briefcase_lite_ac:'Agentic',vision2web:'LLM + Agentic'}))assert.equal(run(`benchJudgeType(benchById('${id}'))`),type);
});
test('内置评测集只读且保留禁用的编辑删除按钮，自定义项可维护',()=>{
 const {run,nodes}=boot();
 run(`BENCHMARKS.push(['private-demo','历史自定义','工具调用','静态','LLM','text','',true,{count:5}]);navTo('benchmarks')`);
 const html=nodes.get('pageBody').innerHTML+nodes.get('pageHeader').innerHTML;
 assert.match(html,/来源.*内置.*详情/s);
 assert.match(html,/历史自定义/);assert.match(html,/添加评测集/);
 const ops=run("wbList('benchmarks').columns.at(-1).value");
 assert(ops(run("benchById('browsecomp')")).slice(1).every(o=>o.disabled));
 assert(ops(run("benchById('private-demo')")).every(o=>!o.disabled));
 assert.match(html,/disabled onclick="removeCustomBench[^>]+>删除/);
 assert.equal(run(`benchSource(benchById('private-demo'))`),'自定义');
 assert(run(`availableTaskBenches().some(b=>b[0]==='browsecomp')`));
 run(`wbUpdateList('benchSource','自定义')`);assert.equal(run("wbList('benchmarks').rows.length"),1);
 run(`wbUpdateList('benchSource','内置')`);assert(run("wbList('benchmarks').rows.every(b=>!b[7])"));
 run(`wbUpdateList('benchSearch','browsecomp');wbBenchDetails('browsecomp')`);
 assert.match(nodes.get('sheetBody').innerHTML,/评测集 ID.*browsecomp.*内置.*网页与研究.*LLM/s);
 assert.doesNotMatch(nodes.get('sheetBody').innerHTML,/<input|<select|保存/);
 assert.equal(run('typeof removeBuiltinBench'),'undefined');
});

test('内置评测集的旧编辑入口只读，历史配置仍可用于任务',()=>{
 const {run,nodes,store}=boot();
 run(`state.benchOverrides={browsecomp:{name:'研究集',dimension:'工具调用'}};save()`);
 const next=boot(JSON.parse(store.get(run('STORE_KEY'))));
 next.run(`openRegisterBenchSheet('browsecomp')`);
 assert.equal(next.nodes.get('sheetTitle').textContent,'研究集');
 assert.equal(next.nodes.get('sheetFoot').innerHTML,'');
 assert(next.run(`availableTaskBenches().some(b=>b[0]==='browsecomp'&&b[1]==='研究集'&&b[2]==='工具调用')`));
});
test('同一表单切换文件、取消更换、恢复原文件与只读数据',async()=>{
 const {run,nodes}=boot();
 run(`BENCHMARKS.push(['qa-test','问答',DIMS[0],'静态','无需','text','',true,{source:'old.jsonl',format:'JSONL',count:3}]);openRegisterBenchSheet('qa-test')`);
 const file=nodes.get('cbFilename'),drop=nodes.get('cbDrop');assert.equal(file.textContent,'old.jsonl');assert(drop.hidden);
 run('chooseBenchReplacement()');assert(!drop.hidden);assert(nodes.get('cbReadout').hidden);
 run('clearBenchInput()');assert.equal(file.textContent,'old.jsonl');assert(drop.hidden);
 run('chooseBenchReplacement()');await run('checkBenchFile')({files:[template(run)]});
 assert.equal(file.textContent,'new.zip');assert(!nodes.get('cbClear').hidden);
 run('clearBenchInput()');assert.equal(file.textContent,'old.jsonl');assert.match(nodes.get('cbReadout').innerHTML,/3 题/);
 run(`openRegisterBenchSheet('browsecomp')`);assert.match(nodes.get('sheetBody').innerHTML,/browsecomp/);assert.doesNotMatch(nodes.get('sheetBody').innerHTML,/cbDrop/);
 run('openRegisterBenchSheet()');assert(!drop.hidden&&!nodes.get('cbFile').disabled);
});
test('手动选择的模态和裁判模型不受文件更换影响，内置集默认裁判带到任务',async()=>{
 const {run,nodes}=boot();run(`openRegisterBenchSheet();document.getElementById('cbName').value='问答';document.getElementById('cbDim').value=DIMS[0];document.getElementById('cbVision').checked=true;document.getElementById('cbJudgeType').value='fixed';syncBenchJudge();document.getElementById('cbJudge').value='demo-vision'`);
 await run('checkBenchFile')({files:[template(run)]});
 assert.doesNotMatch(nodes.get('cbReadout').innerHTML,/模态|裁判/);run('submitRegisterBench();openRegisterBenchSheet(state.customBenchmarks[0][0])');
 assert.equal(nodes.get('cbJudge').value,'demo-vision');assert(nodes.get('cbVision').checked);assert(!nodes.get('cbJudgeRow').hidden);
 run(`state.benchOverrides={browsecomp:{judgeId:'demo-text'}};openRunWizardForBench('browsecomp')`);
 assert.equal(run('wbJudgeResource().model.id'),'demo-text');
});

test('更改裁判类型同步移除隐藏字段，任务快照不再包含裁判配置',async()=>{
 const {run,nodes,store}=boot();
 run(`openRegisterBenchSheet();document.getElementById('cbName').value='自建测试';document.getElementById('cbDim').value=DIMS[0]`);
 assert(nodes.get('cbJudgeRow').hidden&&nodes.get('cbJudge').disabled);
 await run('checkBenchFile')({files:[template(run)]});
 run(`document.getElementById('cbJudgeType').value='fixed';syncBenchJudge();document.getElementById('cbJudge').value='demo-text';submitRegisterBench()`);
 const reloaded=boot(JSON.parse(store.get(run('STORE_KEY'))));
 reloaded.run(`const id=state.customBenchmarks[0][0];openRunWizardForBench(id)`);
 assert.equal(reloaded.run('wbJudgeResource().model.id'),'demo-text');
 reloaded.run(`navTo('benchmarks');openRegisterBenchSheet(id);document.getElementById('cbName').value='自建测试';document.getElementById('cbJudgeType').value='none';syncBenchJudge();submitRegisterBench();openRunWizardForBench(id)`);
 assert(reloaded.nodes.get('cbJudgeRow').hidden);
 assert.doesNotMatch(reloaded.nodes.get('pageBody').innerHTML,/wbFieldJudge/);
 assert(reloaded.run(`!wbJudgeResource()&&!wbSnapshot().benchmarkParams.judge_model&&!benchById(id)[8].judgeId`));
});

test('自定义裁判支持固定、任务自选和无需三种模式，配置与任务快照一致',async()=>{
 const {run,nodes,store}=boot();
 run(`openRegisterBenchSheet();document.getElementById('cbName').value='三种裁判';document.getElementById('cbDim').value=DIMS[0]`);
 assert.match(nodes.get('sheetBody').innerHTML,/无需裁判.*固定模型.*按任务选择/);
 await run('checkBenchFile')({files:[template(run)]});
 run(`document.getElementById('cbJudgeType').value='fixed';syncBenchJudge();document.getElementById('cbJudge').value='demo-text';submitRegisterBench();
   const id=state.customBenchmarks[0][0];openRunWizardForBench(id);wbChangeJudge(0,'demo-vision');wiz.judgeId='demo-vision'`);
 assert.match(nodes.get('pageBody').innerHTML,/指定裁判.*Sage Text/);
 assert.doesNotMatch(nodes.get('pageBody').innerHTML,/<select id="wbFieldJudge/);
 assert(run(`wbJudgeResource().fixed&&wbJudgeResource().model.id==='demo-text'`));
 run(`const snap=wbSnapshot();navTo('benchmarks');openRegisterBenchSheet(id);document.getElementById('cbName').value='三种裁判';
   document.getElementById('cbJudgeType').value='selectable';syncBenchJudge();submitRegisterBench()`);
 assert(nodes.get('cbJudgeRow').hidden&&nodes.get('cbJudge').disabled);
 assert(run(`!benchById(id)[8].judgeId&&snap.benchmarkConfig[8].judgeId==='demo-text'&&!!snap.benchmarkParams.judge_model`));
 const next=boot(JSON.parse(store.get(run('STORE_KEY'))));
 next.run(`const id=state.customBenchmarks[0][0];openRunWizardForBench(id)`);
 assert.match(next.nodes.get('pageBody').innerHTML,/<select id="wbFieldJudge".*请选择裁判模型/);
 assert.equal(next.run('wbFormIssues().wbFieldJudge'),'请选择裁判模型');
 next.run("wbChangeJudge(0,'demo-vision')");
 assert(next.run(`!wbFormIssues().wbFieldJudge&&wbJudgeResource().model.id==='demo-vision'&&!!wbSnapshot().benchmarkParams.judge_model`));
 next.run(`navTo('benchmarks');openRegisterBenchSheet(id)`);
 assert.equal(next.nodes.get('cbJudgeType').value,'selectable');
});
