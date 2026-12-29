const fs=require('fs'),vm=require('vm'),assert=require('assert');
const appScripts = require('./load-app.cjs')(process.argv[2]);
function boot(initial){
 const store=new Map(initial?[['agenteval_ac_four_v1',JSON.stringify(initial)]]:[]);
 const el=()=>({innerHTML:'',textContent:'',value:'',style:{},dataset:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},setAttribute(){},removeAttribute(){},querySelectorAll(){return []},focus(){},appendChild(){},append(){},insertAdjacentHTML(){},querySelector(){return null},remove(){}});
 const nodes=new Map(); const context={Uint8Array,TextEncoder,TextDecoder,DecompressionStream,File,atob,crypto:require('node:crypto').webcrypto,AbortController,fetch:async()=>({ok:true,json:async()=>({choices:[{message:{role:"assistant"}}]})}),console,Date,Math,JSON,Number,String,Object,Array,Set,Blob,URL,confirm:()=>true,setTimeout:()=>0,clearTimeout(){},sessionStorage:{getItem:()=>'1'},window:{addEventListener(){}},document:{body:el(),addEventListener(){},getElementById(id){if(!nodes.has(id))nodes.set(id,el());return nodes.get(id)},querySelector(){return el()},querySelectorAll(){return []},createElement:el,createDocumentFragment:el},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 context.crypto=require('node:crypto').webcrypto;vm.createContext(context);appScripts.run(context);return {run:s=>vm.runInContext(s,context),store,nodes};
}
const {test}=require('node:test');
test('区分模型服务 ID 和资源 ID，检查旧记录和裁判快照',async()=>{
 const {run,nodes}=boot();run('openRegisterModelSheet()');
 const put=(id,value)=>run(`document.getElementById('${id}').value=${JSON.stringify(value)}`);
 put('rgName','团队服务');put('rgId','team/chat');put('rgEndpoint','https://example.test/v1?token=example');
 assert(!run('checkResourceDraft(true)'));put('rgEndpoint','https://example.test/v1');put('rgKey','TEAM_KEY');
 nodes.get('sheetFoot').querySelector=()=>({});
 run(`const n=state.models.length;submitRegisterModel()`);assert(run('state.models.length===n'));
 await run('testModelConnection()');assert(run('checkResourceDraft(true)'));
 put('rgKey','new-key');assert(!run('checkResourceDraft(true)'));
 await run('testModelConnection()');
 run(`submitRegisterModel();state.agentImages.unshift({id:'team',kind:'native',name:'团队智能体',model:state.models[0].id,harness:'codex'});openRunWizard();wbSelectBench('browsecomp');wiz.judgeId=wiz.model`);
 const snap=run('wbSnapshot()');assert.equal(snap.modelConfig.id,'team/chat');assert.notEqual(snap.model,snap.modelConfig.id);
 assert.equal(snap.benchmarkParams.judge_model.id,'team/chat');assert(!JSON.stringify(snap).includes('TEAM_KEY'));
 run(`state.models.push({custom:true,id:'legacy',name:'legacy',protocol:'openai-chat'});wiz.model=wiz.judgeId='legacy';renderRunWizard()`);
 assert(run('wbFormIssues().wbFieldImage&&wbFormIssues().wbFieldJudge'));assert(!nodes.get('pageBody').innerHTML.includes('value="legacy"'));
});
test('待接入框架不可从多评测集任务提交',()=>{
 const {run}=boot();
 run(`const before=state.runs.length;openRunWizardForBench('browsecomp');wiz.name='测试';wbConfigureBench(1);wiz.harness='demo_agent';wbConfigureBench(0);submitRunWizard()`);
 assert(run(`!harnessById('demo_agent')&&state.runs.length===before&&wbFormIssues().wbFieldImage`));
 assert(!run(`demoHarness('openai_chat')`));
});
test('模型四项必填，补全旧配置后使用固定协议',async()=>{
 const {run,nodes}=boot();run(`state.models.push({id:'legacy',name:'旧模型',custom:true,protocol:'anthropic'});openRegisterModelSheet('legacy')`);
 const html=nodes.get('sheetBody').innerHTML;
 assert(!html.includes('rgProto'));assert.match(html,/API 地址.*（OpenAI 协议）/);assert.match(html,/API Key[\s\S]*model-key-row[\s\S]*连通性测试/);
 const fields={rgName:'旧模型',rgId:'provider/demo',rgEndpoint:'https://example.test/v1',rgKey:'DEMO_KEY'};
 for(const [id,value] of Object.entries(fields))nodes.get(id).value=value;
 for(const [id,value] of Object.entries(fields)){
   nodes.get(id).value=' ';assert(!run('checkResourceDraft(true)'));nodes.get(id).value=value;
 }
 nodes.get('sheetFoot').querySelector=()=>({});await run('testModelConnection()');
 run('submitRegisterModel()');assert(run(`demoModel(modelById('legacy'))&&modelById('legacy').protocol==='openai-chat'`));
});
test('模型列表包含两个模拟示例，旧图片标签兼容模态筛选',()=>{
 const {run,nodes}=boot();assert.equal(run(`wbList('models').rows.map(modelModality).join('/')`),'文本/文本，图像');
 assert.deepEqual(Array.from(run(`wbList('models').columns.map(c=>c.label)`)),['模型名称','模型 ID','模态','连通状态','测试时间','操作']);
 run(`state.models=state.models.filter(m=>!m.simulated)`);
 run(`state.models.push({custom:true,id:'v',name:'视觉服务',capabilities:['工具调用','图片输入']},{custom:true,id:'t',name:'文本服务'});view.modelModality='文本，图像';openRegisterModelSheet('v')`);
 assert.equal(run(`wbList('models').rows.map(m=>m.id).join()`),'v');
 assert.match(nodes.get('sheetBody').innerHTML,/模态[\s\S]*checked disabled>文本[\s\S]*type="checkbox" id="rgImage" checked/);
 assert.doesNotMatch(nodes.get('sheetBody').innerHTML,/工具调用|结构化输出|可选/);
 assert.equal(run(`view.modelModality='文本';wbList('models').rows.map(m=>m.id).join()`),'t');
});

test('镜像表单校验和不同智能体的评测集草稿隔离',async()=>{
 const {run,nodes}=boot();
 const put=(id,value)=>run(`document.getElementById('${id}').value=${JSON.stringify(value)}`);
 const page=()=>nodes.get('pageBody').innerHTML;
 run(`openRunWizard('native');wiz.name='自研送测';const prior=wiz.bench,native=wiz.imageId;wbChooseAgent('image-research');renderRunWizard()`);
 assert.match(page(),/基础信息.*>评测对象<.*<select id="wbFieldImage".*评测集配置/s);assert.doesNotMatch(page(),/>被测对象</);assert.doesNotMatch(page(),/wbFieldModel|wbFieldHarness|host_process/);
 run(`navTo('images');openImagePage(null,'image')`);put('aiName','业务助手');run(`aiEl('aiModel').value='demo-vision';aiEl('aiVision').checked=true;setTimeout=fn=>fn()`);
 for(const ref of ['','http://bad/image','user:password@host/team/a:v1','a@sha256:bad','test/a?token=secret','test/a:\n']){
   put('aiRef',ref);assert(!run('checkAgentImage()'));
 }
 put('aiRef','registry.example.org:5000/work/agent@sha256:'+'a'.repeat(64));assert(!run('checkAgentImage()'));await run('trialAgentImage()');
 run(`saveAgentImage();openRunWizard();wiz.name='自研送测';const savedId=wiz.imageId;wbChooseAgent(native);wbChooseAgent(savedId);wbSelectBench('hle');wiz.judgeId='demo-vision';wbChooseAgent(native);renderRunWizard()`);
 assert(run('wiz.bench===prior&&wiz.name==="自研送测"'));assert.doesNotMatch(page(),/wbFieldHarness/);
 run(`wbChooseAgent(savedId)`);assert(run(`wbSnapshot().environment==='docker'&&wiz.bench==='hle'&&wiz.judgeId==='demo-vision'&&wbValidate().length===0`));
 assert(run(`wbSnapshot().agentImage.name==='业务助手'&&wbSnapshot().environmentConfig.id==='docker'&&!wbSnapshot().environmentConfig.authSource`));
});
test('镜像评测绑定模型并沿用镜像内的框架，按评测集校验，保存后保留历史快照',()=>{
 const {run,store}=boot();
 run(`openRunWizard();wiz.name='编程评测';wiz.bench='hle'`);
 assert(run('wbFormIssues().wbFieldBench'));run(`wbSelectBench('swebench_verified');wiz.env='host_process'`);
 assert.equal(run('wbSnapshot().environment'),'docker');run(`wbConfigureBench(1);wbSelectBench('terminal_bench_2');submitRunWizard()`);
 assert(run(`state.runs[0].env==='docker'&&state.runs[0].snapshot.benchmarks.every(c=>c.environmentConfig.id==='docker'&&c.modelConfig.id==='sage-text'&&!c.harnessConfig&&c.model===c.agentImage.model&&c.agent.model===c.model&&!c.harness&&c.agentImage.protocol==='workspace-json-v1'&&c.taskWorkspace.benchmark===c.benchmark)`));
 assert.equal(run('state.runs[0].tasks.length'),16);
 run(`const before=wbRunTarget(wbRun(state.runs[0].id));state.agentImages[0].name='新版本';deleteAgentImage(wiz.imageId)`);
 assert(run(`wbRunTarget(wbRun(state.runs[0].id))===before`));
 const restored=boot(JSON.parse(store.get(run('STORE_KEY'))));assert(restored.run(`state.agentImages.length===5&&state.agentImages.every(a=>a.builtin)&&state.runs[0].snapshot.agentImage.ref.includes('policy-research:1.0')&&!wbTaskInfo(wbRun(state.runs[0].id)).includes('policy-research:1.0')`));
 restored.run(`openRunWizard()`);assert(restored.run('agentById(wiz.imageId).builtin&&!wbFormIssues().wbFieldImage'));
});

test('智能体弹窗隐藏技术配置，取消后返回资源列表',()=>{
 const {run,nodes}=boot();
 run(`navTo('images');const original=JSON.stringify(state.agentImages);openImagePage(null,'image')`);
 assert.equal(run('view.module'),'images');
 assert.equal(nodes.get('sheetTitle').textContent,'添加智能体');assert.doesNotMatch(nodes.get('sheetBody').innerHTML,/接入说明|启动命令|调用协议|aiCommandInput|workspace-json-v1/);
 assert.match(nodes.get('sheetBody').innerHTML+nodes.get('sheetFoot').innerHTML,/aiLayout[\s\S]*aiInspector[\s\S]*aiFooter/);
 assert.doesNotMatch(nodes.get('pageBody').innerHTML,/交互协议|\/input\/task.json|docker image save -o/);
 run(`aiEl('aiRef').value='demo/assistant:v1'`);
 assert.equal(run('imageFormData().ref'),'demo/assistant:v1');
 assert.doesNotMatch(nodes.get('sheetBody').innerHTML,/\/input\/task.json/);
 run(`leaveImagePage(null,true)`);
 assert(run(`view.module==='images'&&!imageDraft&&JSON.stringify(state.agentImages)===original`));
});

test('任务只提供引用，文件预览仅在编辑弹窗内',()=>{
 const {run,nodes}=boot();
 run(`openRunWizard()`);
 assert.doesNotMatch(nodes.get('pageBody').innerHTML,/查看文件/);
 run(`agentImage(wiz.imageId).package={filename:'test.tar',key:'test'};renderRunWizard()`);
 assert.doesNotMatch(nodes.get('pageBody').innerHTML,/查看文件|添加智能体|前往试运行|wb-image-ref/);

 run(`navTo('images')`);
 const table=nodes.get('pageBody').innerHTML;
 assert.doesNotMatch(table,/查看文件|registry.example.com/);
 assert.match(table,/自定义.*编辑.*测试.*删除/s);
});

test('镜像文件试运行通过后才能保存，预览与重命名不影响试运行结果',async()=>{
 const {run,nodes}=boot();run(`openImagePage(null,'image');aiEl('aiName').value='测试';setTimeout=fn=>fn();`);
 const page=nodes.get('sheetBody').innerHTML+nodes.get('sheetFoot').innerHTML;
 assert.doesNotMatch(page,/aiEntry|启动入口|aiSteps|上一步|下一步|aiHash|aiCmd|镜像配置|id="aiInspector" class="m3-card"/);
 assert.match(page,/aiSummary.*ai-file-icon.*<svg.*aiFileLabel.*aiFileInfo.*aiView[^>]*aria-label="预览镜像文件"[^>]*><svg.*aiRemove[^>]*aria-label="移除镜像文件"[^>]*><svg/s);
 assert.doesNotMatch(page,/>预览<|aiReturn|返回编辑|接入说明|调用协议|aiCommandInput/);
 assert.match(page,/class="ai-rail"[\s\S]*aiViewerTitle[\s\S]*aiFileCount[\s\S]*aiTree/);
 assert.doesNotMatch(page,/aiSearch|aiCopy|aiReplace/);
 assert.match(page,/aiFooter[\s\S]*>取消<[^]*aiTest[^>]*>测试<[^]*>保存</);
 assert(!run('checkAgentImage()'));
 const bytes=fs.readFileSync(require('path').join(__dirname,'../examples/image-agent/agent-review-example.tar'));
 await run('chooseImageFile')(new File([bytes],'镜像模板.tar'));
 assert.equal(nodes.get('aiFileLabel').textContent,'镜像模板.tar');
 assert.equal(nodes.get('aiFileInfo').textContent,'TAR · '+Number((bytes.length/1048576).toFixed(2))+' MiB');
 assert.equal(nodes.get('aiPath').textContent,'/app/run.sh');
 assert.equal(run('imageFormData().package.command'),'/bin/sh /app/run.sh');
 assert.equal(run('imageFormData().protocol'),'workspace-json-v1');
 assert(!run("'command' in imageFormData()"));
 run(`aiEl('sheetBody').scrollTop=38;showImageFiles(true)`);
 assert(nodes.get('aiSetup').hidden&&!nodes.get('aiInspector').hidden&&nodes.get('sheetClose').hidden);
 assert.equal(nodes.get('sheetFoot').style.display,'none');
 assert.equal(nodes.get('sheetTitle').textContent,'镜像文件');
 assert.match(nodes.get('sheetBack').innerHTML,/返回编辑.*showImageFiles\(false\).*<svg/);
 run(`wbDismissSheet()`);
 assert(!nodes.get('aiSetup').hidden&&nodes.get('aiInspector').hidden&&!nodes.get('sheetClose').hidden);
 assert.equal(nodes.get('sheetFoot').style.display,'flex');
 assert.equal(nodes.get('sheetBack').innerHTML,'');
 assert.equal(nodes.get('sheetBody').scrollTop,38);
 assert.equal(nodes.get('aiName').value,'测试');
 assert(!run('checkAgentImage()'));await run('trialAgentImage()');
 run('showImageFiles(true);showImageFiles(false)');
 assert(run(`aiEl('aiName').value='改名';imageTrialPassed(checkAgentImage())`));
 assert(!run(`aiEl('aiModel').value='demo-vision';aiEl('aiVision').checked=true;checkAgentImage()`));
 run(`removeImageFile();aiEl('aiRef').value='registry.test/team/app:1'`);
 assert(!run('checkAgentImage()'));
 await run('trialAgentImage()');assert(!run('checkAgentImage().package'));
 assert(run(`checkAgentImage().protocol==='workspace-json-v1'&&!('command' in checkAgentImage())`));
 assert(!run(`aiEl('aiRef').value='registry.test/team/app:2';checkAgentImage()`));
});
test('镜像文件和镜像地址上下分区，校验成功后才替换已填地址',async()=>{
 const {run,nodes}=boot();run(`openImagePage(null,'image');aiEl('aiName').value='业务助手';aiEl('aiRef').value='demo/agent:v1';setTimeout=fn=>fn()`);
 const page=nodes.get('sheetBody').innerHTML+nodes.get('sheetFoot').innerHTML;
 assert.doesNotMatch(page,/aiaddress|aipackage|镜像来源/);
 assert.match(page,/<fieldset class="ai-source">\s*<legend class="m3-label">镜像<\/legend>[\s\S]*镜像文件[\s\S]*aiExamples.*载入模板包.*下载模板包[\s\S]*aiDrop[\s\S]*aiUpload[\s\S]*aiAddress[\s\S]*>或<[\s\S]*>镜像地址<[\s\S]*id="aiRef"[\s\S]*?<\/fieldset>/);
 await run('trialAgentImage()');assert(!nodes.get('aiSave').disabled);
 await run(`inspectAgentArchive=async()=>{throw Error('文件无效')};chooseImageFile({})`);
 assert.equal(run('imageFormData().ref'),'demo/agent:v1');assert(!nodes.get('aiSave').disabled);
 await run(`const parsed={metadata:{filename:'ok.tar',ref:'demo/upload:v2',configId:'a'.repeat(64)}};inspectAgentArchive=async()=>parsed;imageDraft.displayed=parsed;chooseImageFile({})`);
 assert.equal(run('imageFormData().ref'),'demo/upload:v2');assert.equal(nodes.get('aiRef').value,'');
 assert(nodes.get('aiAddress').hidden&&nodes.get('aiDrop').hidden&&nodes.get('aiExamples').hidden&&nodes.get('aiSave').disabled);
 run(`removeImageFile()`);assert(!nodes.get('aiAddress').hidden&&!nodes.get('aiDrop').hidden&&!nodes.get('aiExamples').hidden&&nodes.get('aiTest').disabled);
});
test('移除镜像清空预览和测试结果，重新上传同一文件仍需测试',async()=>{
 const {run,nodes}=boot();
 run(`openImagePage(null,'image');aiEl('aiName').value='保留名称';aiEl('aiModel').value='demo-vision';aiEl('aiVision').checked=true;setTimeout=fn=>fn();
   const archive={metadata:{filename:'ok.tar',ref:'demo:v1',configId:'b'.repeat(64)}};
   imageDraft.displayed=imageDraft.archive=archive;imageDraft.restored=true;imageDraft.rows=[{path:'old'}];`);
 await run('trialAgentImage()');assert(!nodes.get('aiSave').disabled);
 assert.match(nodes.get('aiTrialStatus').textContent,/^测试：通过/);
 run('removeImageFile()');
 assert(run(`!imageDraft.archive&&!imageDraft.displayed&&!imageDraft.rows.length&&!imageDraft.restored&&!imageDraft.trial`));
 assert(run(`aiEl('aiName').value==='保留名称'&&aiEl('aiVision').checked&&aiEl('aiSummary').hidden&&!aiEl('aiDrop').hidden`));
 assert(nodes.get('aiTest').disabled&&nodes.get('aiSave').disabled);
 assert.equal(nodes.get('aiTrialStatus').textContent,'测试：未就绪');
 run(`imageDraft.archive=archive;checkAgentImage()`);
 assert(!nodes.get('aiTest').disabled&&nodes.get('aiSave').disabled);
 await run('trialAgentImage()');assert(!nodes.get('aiSave').disabled);
});
test('指定新增评测集、拒绝重复、空名称定位和移除时保留其他配置',()=>{
 const {run,nodes}=boot();run(`openRunWizard();wbConfigureBench(1,'swebench_verified');wbConfigureBench(2,'swebench_verified');submitRunWizard()`);
 assert.equal(run('wiz.configs.length'),2);assert.equal(run('wiz.configIndex'),1);
 assert.match(nodes.get('pageBody').innerHTML,/aria-invalid="true"/);
 assert.match(nodes.get('pageBody').innerHTML,/已选 2 个<\/span>/);
 assert.equal((nodes.get('pageBody').innerHTML.match(/class="m3-chip chip-primary"/g)||[]).length,2);
 run(`wbRemoveBench(0)`);
 assert(run(`wiz.configIndex===0&&wbSnapshot().environment==='docker'&&wiz.bench==='swebench_verified'`));
});

test('模型和运行框架跨评测集共用，裁判、执行环境与评测集绑定',()=>{
 const {run}=boot();run(`openRunWizardForBench('browsecomp');wiz.name='框架共享';const initial=wiz.imageId`);
 assert(run('demoHarness(wiz.harness)&&!wbFormIssues().wbFieldBench'));
 run(`wbSelectBench('browsecomp');wiz.judgeId='Sage-A1.5';wbConfigureBench(1,'deepresearch_bench');wiz.judgeId='gpt-5.5';wbConfigureBench(0)`);
 assert(run(`wiz.judgeId==='Sage-A1.5'&&wiz.configs.every(c=>!('harness' in c))`));
 run(`wbChooseAgent(agentPresets().find(a=>a.harness==='pi').id);const n=state.runs.length`);
 assert(run(`wiz.bench==='browsecomp'&&!wbFormIssues().wbFieldBench&&wiz.configs.length===2`));
 run(`wbSelectBench('deepresearch_bench');submitRunWizard()`);assert(run(`state.runs.length===n&&wbFormIssues().wbFieldBench`));
 run(`wbChooseAgent(initial);submitRunWizard();const snap=state.runs[0].snapshot`);
 assert(run(`snap.harness==='codex'&&snap.benchmarks.length===2&&snap.benchmarks.every(c=>c.harness===snap.harness&&c.model===snap.model&&c.environment==='docker'&&c.environmentConfig.id==='docker')`));
 assert(run(`snap.benchmarks[0].benchmarkParams.judge_model.id==='Sage-A1.5'&&snap.benchmarks[1].benchmarkParams.fact_judge_model.id==='gpt-5.5'`));
});

test('模拟试运行失败可重试，缺少图像检查或使用旧回执不能保存',async()=>{
 const {run}=boot();run(`openImagePage(null,'image');aiEl('aiName').value='试运行验证';aiEl('aiModel').value='demo-vision';aiEl('aiVision').checked=true;setTimeout=fn=>fn();const n=state.agentImages.length`);
 for(const [tag,reason] of [['missing',/未找到/],['startup-error',/启动失败/],['timeout',/超时/],['bad-result',/有效回答/],['text-only',/仅支持文本/],['exit-error',/异常退出/]]){
  await run(`aiEl('aiRef').value='demo/agent:${tag}';trialAgentImage()`);
  assert.match(run('imageDraft.failure'),reason);assert.match(run(`aiEl('aiTrialStatus').textContent`),reason);await run('saveAgentImage()');assert(run('state.agentImages.length===n'));
 }
 await run(`aiEl('aiRef').value='demo/agent:v1';trialAgentImage()`);
 assert(run('imageTrialPassed(checkAgentImage())'));
 assert(!run(`imageDraft.trial.checks=imageDraft.trial.checks.filter(s=>s!=='vision');checkAgentImage()`));
 await run('trialAgentImage()');assert(run('checkAgentImage()'));
 assert(!run(`aiEl('aiRef').value='demo/agent:v2';checkAgentImage()`));
});
test('评测提交拦截旧记录、镜像变更以及本地包丢失',async()=>{
 const {run}=boot();run(`openRunWizard();wiz.name='校验';const target=agentImage(wiz.imageId),n=state.runs.length;delete target.trial`);
 assert(run('wbFormIssues().wbFieldImage'));await run('submitRunWizard()');assert(run('state.runs.length===n'));
 run(`target.package={key:'lost',configId:'a'.repeat(64)};target.trial=demoImageReceipt(target);target.package.configId='b'.repeat(64)`);
 assert(run('wbFormIssues().wbFieldImage'));run(`target.trial=demoImageReceipt(target);imageCache=async()=>null`);
 assert(!run('wbFormIssues().wbFieldImage'));await run('submitRunWizard()');assert(run(`state.runs.length===n&&view.module==='create'`));
});

test('任务只引用已验证资源，失效镜像需要回到资源管理处理',async()=>{
 const {run,nodes}=boot();
 run(`openRunWizard();const target=agentImage(wiz.imageId);delete target.trial;target.ref='team/agent:missing';setTimeout=fn=>fn();renderRunWizard()`);
 const form=nodes.get('pageBody').innerHTML;
 assert.match(form,/wbFieldImage[^]*<option[^>]*disabled/);assert.doesNotMatch(form,/（不可用）/);assert.match(form,/请在智能体管理中完成镜像测试/);
 assert.doesNotMatch(form,/wbImageTest|wbFieldModel|wbFieldHarness|模型 \+ 运行框架/);
 assert.doesNotMatch(form,/team\/agent|请先测试|添加智能体|前往试运行/);
 await run('wiz.name="旧镜像";const n=state.runs.length;submitRunWizard()');assert(run('state.runs.length===n'));
 run('wbChooseAgent(agentPresets()[0].id)');assert(run('!wbFormIssues().wbFieldImage'));
});
test('框架管理隐藏，预置组合覆盖可用评测集且符合协议与模态',()=>{
 const {run,nodes}=boot();
 run("openRunWizard('native')");
 assert.doesNotMatch(nodes.get('navDrawer').innerHTML,/harnesses|运行框架/);
 assert.doesNotMatch(nodes.get('pageBody').innerHTML,/wbFieldModel|wbFieldHarness/);
 assert.equal(run(`agentHarnesses().map(h=>h[1]).join()`),'Codex,Claude Code,OpenHands,Pi,deepseekharness');
 assert(run(`agentPresets().every(a=>{
   wbChooseAgent(a.id);
   return taskBenchOptions().length===availableTaskBenches().length&&taskBenchOptions().every(([key])=>{wbSelectBench(key);
     return wbEnvironment().environment==='docker'&&!wbFormIssues().wbFieldImage&&!wbFormIssues().wbFieldBench;
   });
 })`));
});

test('配置解析支持 JSON、YAML 和纯 Prompt，拦截非法或不适配的参数',()=>{
 const {run}=boot();
 for(const format of ['json','yaml','prompt']){
   const plan=run(`parseAgentConfig(agentConfigExample('${format}'),'${format}')`);
   assert.match(plan.prompt,/关键事实/);
   if(format!=='prompt')assert.equal(plan.modelParams.temperature,0.2);
 }
 for(const [type,data] of [['json','[1]'],['json','{"api_key":"example"}'],['yaml','model_params: {temperature: 3}'],['yaml','model_params: {max_tokens: 1.2}'],['yaml','prompt: a\nprompt: b'],['prompt','  ']]){
   assert.throws(()=>run(`parseAgentConfig(${JSON.stringify(data)},'${type}')`));
 }
 assert.throws(()=>run(`checkAgentParams(parseAgentConfig('harness_params: {max_turns: 3}','yaml'),'none')`),/不支持/);
});
async function trial(run){
 assert(!run('checkAgentImage()'));
 await run('setTimeout=fn=>fn();trialAgentImage()');
 assert(run('imageTrialPassed(checkAgentImage())'));
}
test('智能体保存、模型引用保护、多评测集覆盖和历史快照独立',async()=>{
 const {run,store,nodes}=boot();
 await run(`navTo('images');openImagePage();
   aiEl('aiName').value='研究专用';aiEl('aiModel').value='demo-text';aiEl('aiHarness').value='codex';
   chooseImageFile(new File(['model_params: {temperature: 0.13}\\nharness_params: {max_turns: 4}\\nprompt: 核对资料'],'agent.yaml'))`);
 assert(!run('checkAgentImage()'));
 await trial(run);await run('saveAgentImage()');
 run(`const a=state.agentImages[0];removeSavedModel(a.model);openRunWizard();wiz.name='研究测试';wbSelectBench('browsecomp');wbConfigureBench(1,'deepresearch_bench')`);
 assert(run(`modelById(a.model)&&wiz.imageId===a.id&&wbValidate().length===0`));
 assert.doesNotMatch(nodes.get('pageBody').innerHTML,/核对资料|temperature|aiHarness|wbFieldModel|wbFieldHarness|接入说明|测试智能体/);
 await run('submitRunWizard()');
 assert(run(`const snap=state.runs[0].snapshot;snap.agent.kind==='config'&&snap.benchmarks.length===2&&snap.benchmarks.every(c=>
    c.agent.id===a.id&&c.modelConfig.params.temperature===0.13&&c.harnessParams.max_turns===4&&c.systemPrompt==='核对资料'&&!c.agent.sourceText)`));
 run(`a.name='改名';a.plan.modelParams.temperature=1;deleteAgentImage(a.id)`);
 const restored=boot(JSON.parse(store.get(run('STORE_KEY'))));
 assert(restored.run(`const r=wbRun(state.runs[0].id);wbRunTarget(r)==='研究专用'&&r.snapshot.benchmarks[0].modelConfig.params.temperature===0.13&&r.snapshot.agent.filename==='agent.yaml'&&!wbTaskInfo(r).includes('agent.yaml')`));
});
test('真实 ZIP 解析、损坏检查、保存及创建时回读文件，快照不保留包体或缓存键',async()=>{
 const {run}=boot();
 const archive=await run(`const data=Uint8Array.from(atob(AGENT_EXAMPLE_ZIP),c=>c.charCodeAt(0));
  const zipFile=new File([data],'test.zip');inspectAgentZip(zipFile)`);
 assert.equal(archive.files.size,4);assert.equal(archive.metadata.counts.Skills,1);assert.equal(archive.metadata.counts['工具'],1);
 assert.equal(archive.config.modelParams.temperature,0.2);
 await assert.rejects(run(`data[57]^=1;inspectAgentZip(new File([data],'bad.zip'))`),/解压|校验/);
 await assert.rejects(run(`inspectAgentZip(new File([data],'bad.tar'))`),/ZIP/);
 await run(`navTo('images');openImagePage();
   aiEl('aiName').value='策略扩展';aiEl('aiModel').value='demo-vision';aiEl('aiHarness').value='codex';
   const cache=new Map();imageCache=async(op,key,file)=>op==='put'?cache.set(key,file):op==='get'?cache.get(key):cache.delete(key);
   chooseImageFile(zipFile)`);
 assert.equal(run("aiEl('aiFileInfo').textContent"),'ZIP · '+run('zipFile.size')+' B');
 await trial(run);await run('saveAgentImage()');
 run(`const z=state.agentImages[0],bytesKey=z.package.key;openRunWizard();wiz.name='资源包测试';const n=state.runs.length;cache.clear()`);
 await run('submitRunWizard()');assert(run('state.runs.length===n'));
 await run('cache.set(bytesKey,zipFile);submitRunWizard()');
 assert(run(`const s=state.runs[0].snapshot;state.runs.length===n+1&&s.agent.package.count===4&&s.modelConfig.params.temperature===0.2&&s.systemPrompt&&!JSON.stringify(s).includes(bytesKey)`));
 run('deleteAgentImage(z.id)');assert(run('!cache.size'));
});
test('原生组合可直接引用，预置和新增组合操作一致',async()=>{
 const {run,nodes}=boot();
 run(`navTo('images');const preset=agentPresets()[0]`);
 const table=run("wbRenderList(wbList('images'))");
 assert.doesNotMatch(table,/基于此创建|>详情</);
 assert.equal((table.match(/>编辑</g)||[]).length,run("allAgents().length"));
 run(`openImagePage();aiEl('aiName').value='自选组合';aiEl('aiModel').value='demo-text';aiEl('aiHarness').value='codex'`);
 const form=nodes.get('sheetBody').innerHTML+nodes.get('sheetFoot').innerHTML;
 assert.match(form,/组合接入.*镜像接入[^]*aiTest/);assert.doesNotMatch(form,/接入说明|aiCommandInput|aiConfigText|aiConfigType|配置接入|资源接入/);
 assert.equal((form.match(/name="aiMode"/g)||[]).length,2);
 assert.equal((form.match(/type="file"/g)||[]).length,1);
 assert.match(form,/扩展文件.*可选[^]*\.json,\.yaml,\.yml,\.txt,\.md,\.prompt,\.zip/);
 await trial(run);await run('saveAgentImage()');run(`openRunWizard();wiz.name='原生测试'`);
 assert(run(`agentById(wiz.imageId).name==='自选组合'&&taskBenchOptions().some(([id])=>id==='hle')&&needsVision(benchById('hle'))`));
 await run('submitRunWizard()');assert(run(`state.runs[0].snapshot.agent.kind==='native'&&wbRunTarget(state.runs[0])==='自选组合'`));
});

test('单一上传区自动识别提示词和结构化配置，匹配模型和框架，保留切换草稿',async()=>{
 const {run,nodes}=boot();
 run(`navTo('images');openImagePage();aiEl('aiName').value='自动配置';aiEl('aiModel').value='demo-text';aiEl('aiHarness').value='codex'`);
 for(const file of ['rules.md','rules.txt','rules.prompt']){
   await run(`chooseImageFile(new File(['请检查资料'],'${file}'))`);
   assert(run(`frameworkAgentData(imageDraft).plan.prompt==='请检查资料'&&frameworkAgentData(imageDraft).filename==='${file}'`));
   assert.equal(nodes.get('aiFileInfo').textContent,file.split('.').pop().toUpperCase()+' · 15 B');
   run('removeImageFile()');assert.equal(run('frameworkAgentData(imageDraft).kind'),'native');
   assert.equal(nodes.get('aiFileInfo').textContent,'');
 }
 await run(`chooseImageFile(new File(['{"model":"demo-vision","harness":"pi","prompt":"新提示"}'],'settings.JSON'))`);
 assert(run(`frameworkAgentData(imageDraft).model==='demo-vision'&&frameworkAgentData(imageDraft).harness==='pi'&&frameworkAgentData(imageDraft).kind==='config'`));
 run(`changeAgentKind('image')`);assert.match(nodes.get('sheetBody').innerHTML,/aiModel.*aiVision/s);assert.doesNotMatch(nodes.get('sheetBody').innerHTML,/aiHarness|扩展文件/);
 run(`changeAgentKind('native')`);assert.equal(run('frameworkAgentData(imageDraft).plan.prompt'),'新提示');
 await trial(run);await run('saveAgentImage()');
 await run(`openImagePage(state.agentImages[0].id)`);
 assert(run(`imageDraft.archive.format==='json'&&imageDraft.archive.metadata.filename==='settings.JSON'`));
});
test('不支持的格式、未匹配的资源、错误参数阻止保存，移除后可测试原生组合',async()=>{
 const {run}=boot();
 run(`openImagePage();aiEl('aiName').value='错误测试';aiEl('aiModel').value='demo-text';aiEl('aiHarness').value='codex'`);
 for(const [name,body] of [['bad.tar','bad'],['bad.json','{'],['settings.yaml','model: missing'],['settings.yml','model_params: {temperature: 10}']]){
   await run(`chooseImageFile(new File([${JSON.stringify(body)}],'${name}'))`);
   assert(run('imageDraft.fileError&&aiEl("aiSave").disabled&&!checkAgentImage()'));
 }
 run('removeImageFile()');assert.equal(run('frameworkAgentData(imageDraft).kind'),'native');
 await run(`loadExampleImage('config')`);assert.equal(run('frameworkAgentData(imageDraft).format'),'yaml');
 run('removeImageFile()');await run(`loadExampleImage('resource')`);
 assert.equal(run('frameworkAgentData(imageDraft).kind'),'resource');
});

test('只有配置的 ZIP 按配置保存，旧版无文件名的 Prompt 可回显',async()=>{
 const {run}=boot();
 await run(`openImagePage();aiEl('aiName').value='压缩配置';aiEl('aiModel').value='demo-text';aiEl('aiHarness').value='codex';
   const raw=Uint8Array.from(atob('UEsDBBQAAAAAAHm9l10ALTiPJwAAACcAAAARAAAAZm9sZGVyL2FnZW50Lmpzb257Im1vZGVsIjoiZGVtby12aXNpb24iLCJwcm9tcHQiOiJyZWFkIn1QSwECFAMUAAAAAAB5vZddAC04jycAAAAnAAAAEQAAAAAAAAAAAAAAgAEAAAAAZm9sZGVyL2FnZW50Lmpzb25QSwUGAAAAAAEAAQA/AAAAVgAAAAAA'),c=>c.charCodeAt(0));chooseImageFile(new File([raw],'agent.zip'))`);
 assert(run(`const a={...frameworkAgentData(imageDraft),id:'old-prompt'};a.kind==='config'&&a.filename==='agent.json'&&!a.package&&a.model==='demo-vision'`));
 await run(`state.agentImages.unshift({...a,sourceText:'原有提示词',format:'prompt',filename:undefined,plan:parseAgentConfig('原有提示词','prompt')});
  openImagePage(a.id)`);
 assert(run(`imageDraft.archive.metadata.filename==='prompt.txt'&&imageDraft.archive.config.prompt==='原有提示词'`));
});

test('删除预置组合后重载仍有效，框架保持可选，历史任务保留名称',async()=>{
 const {run,store,nodes}=boot();
 run(`navTo('images');const a=agentPresets()[0];openImagePage(a.id)`);
 assert.doesNotMatch(nodes.get('sheetBody').innerHTML,/适用|BrowseComp/);
 run(`leaveImagePage();openRunWizard('native');wbChooseAgent(a.id);wiz.name='预置测试';submitRunWizard();navTo('images');deleteAgentImage(a.id)`);
 assert(run(`!agentById(a.id)&&wbRunTarget(wbRun(state.runs[0].id))===a.name`));
 const next=boot(JSON.parse(store.get(run('STORE_KEY'))));
 next.run(`openImagePage()`);
 assert(next.run(`agentPresets().length===4&&demoHarness('codex')`));
 assert.match(next.nodes.get('sheetBody').innerHTML,/Codex.*Claude Code.*OpenHands.*Pi.*deepseekharness/s);
 assert.doesNotMatch(next.nodes.get('sheetBody').innerHTML,/aiCompatible|适用评测集/);
});
test('知识文件按资源保存及复核，删除时清理，模拟快照只保留摘要',async()=>{
 const {run}=boot();
 await run(`openImagePage();aiEl('aiName').value='带资料的组合';aiEl('aiModel').value='demo-text';aiEl('aiHarness').value='deepseekharness';
   const cache=new Map();imageCache=async(op,key,file)=>op==='put'?cache.set(key,file):op==='get'?cache.get(key):cache.delete(key);
   chooseImageFile(new File(['id,content\\n1,独有内容'],'资料.csv'))`);
 assert.equal(run("frameworkAgentData(imageDraft).package.counts['知识文件']"),1);
 assert.equal(run("aiEl('aiFileInfo').textContent"),'CSV · '+Buffer.byteLength('id,content\n1,独有内容')+' B');
 await trial(run);await run('saveAgentImage()');
 await run(`openRunWizard();wiz.name='知识测试';submitRunWizard()`);
 assert(run(`state.runs[0].snapshot.agent.package.filename==='资料.csv'&&!JSON.stringify(state.runs[0]).includes('独有内容')`));
 run(`deleteAgentImage(state.agentImages[0].id)`);assert(!run('cache.size'));
});

test('下拉多选按行保留裁判，清空后不能提交，切换智能体保留草稿',async()=>{
 const {run,nodes}=boot();
 run(`openRunWizardForBench('browsecomp');wiz.name='多选验证';const before=state.runs.length,firstAgent=wiz.imageId;
  wbToggleBench('bfcl',true);wbToggleBench('deepresearch_bench',true);wbToggleBench('bfcl',true);
  wbChangeJudge(0,'demo-vision');wbChangeJudge(2,'demo-text');wbToggleBench('bfcl',false)`);
 assert.equal(run('wiz.configs.length'),2);
 assert.equal(run('wiz.configs.map(c=>c.judgeId).join()'),'demo-vision,demo-text');
 const summary=()=>nodes.get('wbBenchSummary').innerHTML;
 assert.equal(nodes.get('wbBenchCount').textContent,'已选 2 个');
 assert.doesNotMatch(summary(),/已选/);
 assert.match(summary(),/>BrowseComp<.*>DeepResearch Bench</);
 assert.match(nodes.get('wbBenchRows').innerHTML,/class="wb-config-item"[^>]*>\s*<div><button[^>]*aria-label="移除 BrowseComp".*<strong.*>BrowseComp</);
 assert.doesNotMatch(summary(),/BFCL|共 .*题/);
 assert.equal((summary().match(/class="m3-chip chip-primary"/g)||[]).length,2);
 assert.equal((nodes.get('wbBenchRows').innerHTML.match(/<select /g)||[]).length,2);
 assert.equal((nodes.get('wbBenchRows').innerHTML.match(/<\/div>\s*<span class="cb-note">8 题<\/span>\s*<div>/g)||[]).length,2);
 run(`wbChooseAgent(agentPresets().find(a=>a.id!==firstAgent).id);wbToggleBench('browsecomp',false);wbToggleBench('deepresearch_bench',false)`);
 assert.equal(summary(),'请选择评测集（可多选）');assert.equal(nodes.get('wbBenchCount').textContent,'已选 0 个');
 assert(nodes.get('wbSubmitTask').disabled);await run('submitRunWizard()');
 assert(run('!wiz.configs.length&&state.runs.length===before'));
 run(`wbChooseAgent(firstAgent);wbToggleBench('bfcl',true)`);
 assert(!nodes.get('wbSubmitTask').disabled);await run('submitRunWizard()');
 assert(run(`const configs=state.runs[0].snapshot.benchmarks;
    configs.length===3&&configs[0].benchmarkParams.judge_model.id==='sage-vision'&&configs[1].benchmarkParams.fact_judge_model.id==='sage-text'&&!configs[2].benchmarkParams.judge_model`));
});
test('组合测试与名称无关，切换模型、框架或文件需重新测试',async()=>{
 const {run}=boot();
 run(`openImagePage();aiEl('aiName').value='组合';aiEl('aiModel').value='demo-text';aiEl('aiHarness').value='codex';const n=state.agentImages.length`);
 await run('saveAgentImage()');assert(run('state.agentImages.length===n'));
 await trial(run);assert(run(`aiEl('aiName').value='新名称';checkAgentImage()`));
 run(`aiEl('aiModel').value='demo-vision'`);await trial(run);
 run(`aiEl('aiHarness').value='pi'`);await trial(run);
 await run(`chooseImageFile(new File(['提示词一'],'example.md'))`);await trial(run);
 assert(!run(`imageDraft.trial.key.includes('提示词一')`));
 await run(`chooseImageFile(new File(['提示词二'],'example.md'))`);await trial(run);
 run('removeImageFile()');await trial(run);
});

test('模型和智能体共用状态、测试时间、模态过滤，行内重测可恢复并持久化',async()=>{
 const {run,store,nodes}=boot();
 run(`setTimeout=fn=>fn();navTo('images');const img=agentImage('image-research'),builtin=agentPresets()[0];`);
 for(const page of ['images','models']){
   const table=run(`wbRenderList(wbList('${page}'))`);
   assert.match(table,/连通状态.*测试时间.*连接成功.*2026\/12\/10.*probeResource/s);
   assert.doesNotMatch(table,/（模拟）|未测试/);
 }
 run(`view.agentModality='文本';view.agentKind='native'`);
 assert.equal(run(`wbList('images').rows.length`),0);
 run(`view.agentKind='image'`);assert.equal(run(`wbList('images').rows.length`),1);
 run(`img.ref='team/app:missing'`);await run(`probeResource('images',img.id)`);
 assert(run(`img.lastTest.ok===false&&!!agentProblem(img)`));
 assert.match(nodes.get('pageBody').innerHTML,/连接失败/);
 run(`img.ref='team/app:v2'`);await run(`probeResource('images',img.id)`);
 assert(run(`img.lastTest.ok&&imageTrialPassed(img)&&!agentProblem(img)`));
 await run(`probeResource('images',builtin.id)`);
 assert(run(`builtin.lastTest.ok&&imageTrialPassed(builtin)`));
 run(`navTo('models');let calls=0;fetch=async()=>{calls++;throw Error('禁止外发')};const m=modelById('demo-text');`);
 await run(`probeResource('models',m.id)`);
 assert(run('m.lastTest.ok&&calls===0'));
 const next=boot(JSON.parse(store.get(run('STORE_KEY'))));
 assert.equal(next.run('agentPresets()[0].lastTest.at'),run('builtin.lastTest.at'));
 assert.equal(next.run('state.agentImages[0].lastTest.at'),run('img.lastTest.at'));
 assert.equal(next.run("modelById('demo-text').lastTest.at"),run('m.lastTest.at'));
});

test('预置模型凭据仅作展示，修改地址后需输入密钥并重新测试',async()=>{
 const {run,nodes}=boot();
 run(`setTimeout=fn=>fn();let calls=0;fetch=async()=>{calls++;throw Error('禁止外发')};
    navTo('models');openRegisterModelSheet('demo-text');
    const m=modelById('demo-text');aiEl('rgName').value=m.name;aiEl('rgId').value=m.modelId;
    aiEl('rgEndpoint').value=m.endpoint;syncPresetKey(aiEl('resourceDraft'))`);
 assert(nodes.get('rgKey').disabled&&nodes.get('rgKey').placeholder&&!nodes.get('rgKey').value);
 await run('testModelConnection()');
 assert(run(`calls===0&&checkResourceDraft(true)`));
 run(`submitRegisterModel()`);
 assert(run(`modelById(m.id).simulated&&!sessionModelKeys.has(m.id)`));
 run(`openRegisterModelSheet(m.id);aiEl('rgEndpoint').value='https://provider.example/v1';modelInputChanged('rgEndpoint')`);
 assert(run(`!aiEl('rgKey').disabled&&!aiEl('rgKey').value&&!checkResourceDraft(true)`));
});

test('旧预置数据更新不覆盖自定义名称、真实任务或已有时间',()=>{
 const {run}=boot();
 run(`const tour=runById('SIM-THREE-BENCH-24'),first=tour.tasks[0],custom=modelById('demo-vision');
   tour.name='跨评测集综合评测（模拟）';first.steps[2].assistant='模拟裁判核对';delete first.steps[0].started_at;
   modelById('demo-text').name='Sage Text（模拟）';custom.name='我的视觉服务（模拟）';
   const existing=custom.lastTest.at,real=JSON.stringify(state.runs.filter(r=>r.source==='real'));
   wbUpgradeResources(state);wbCompleteTour(tour);const once=JSON.stringify(state);wbUpgradeResources(state);wbCompleteTour(tour)`);
 assert(run(`JSON.stringify(state)===once&&tour.name==='跨评测集综合评测'&&custom.name==='我的视觉服务（模拟）'&&existing===custom.lastTest.at`));
 assert(run(`modelById('demo-text').name==='Sage Text'&&real===JSON.stringify(state.runs.filter(r=>r.source==='real'))`));
 assert(run(`tour.tasks.every(t=>t.steps.every(s=>Date.parse(s.started_at)<Date.parse(s.finished_at)&&!s.assistant.includes('模拟')))`));
});

test('各内置题集都有可读题面和答案且不生成判定依据，自定义内容原样保留',()=>{
 const {run}=boot();
 assert(run(`availableTaskBenches().filter(b=>!b[7]).every(b=>{
   const config={benchmark:b[0],benchmarkConfig:b,sampleIds:wbScopeIds(b[0])};
   const items=config.sampleIds.map(id=>wbSampleMaterial(config,id,true));
   return new Set(items.map(t=>t.prompt)).size===8&&items.every((t,i)=>{
     const failed=wbSampleMaterial(config,config.sampleIds[i],false);
     return t.prompt&&t.finalAnswer&&t.groundTruth&&!Object.hasOwn(t,"reason")&&failed.prompt===t.prompt&&failed.finalAnswer&&failed.finalAnswer!==t.finalAnswer&&!Object.hasOwn(failed,"reason");
   });
 })`));
 assert(run(`const customCase=wbSampleMaterial({benchmarkConfig:{7:true,8:{samples:[{question:'自定义题目'}]}},sampleIds:['q']},'q',true);
  customCase.prompt==='自定义题目'&&!customCase.groundTruth`));
});

test('任务创建后不再依赖上传数组，保留用户题面和参考答案',()=>{
 const {run}=boot();
 run(`const sample={question:'把三和四相加。',answer:'7',id:'q1'};
  const config={benchmark:'local',sampleIds:['q1'],benchmarkConfig:{7:true,8:{samples:[sample]}}};
  const r={id:'x',bench:'local',model:'y',snapshot:config};
  const task=wbDemoSamples(r)[0];delete config.benchmarkConfig[8].samples;
  wbAdvanceSample(r,task);wbAdvanceSample(r,task);wbAdvanceSample(r,task)`);
 assert(run(`task.prompt===sample.question&&task.groundTruth==='7'&&task.steps[0].obs===task.prompt`));
 assert(run(`wbSampleMaterial(config,'q1',true,task).finalAnswer==='7'`));
});

test('旧版预置组合按原 ID 编辑和重测，迁移保留已删除项和历史测试，刷新不产生副本',async()=>{
 const seed=boot(),data=JSON.parse(seed.store.get(seed.run('STORE_KEY')));
 data.agentImages=data.agentImages.filter(a=>!a.builtin);
 delete data.agentExamplesAdded;
 data.removedPresets=['pi'];
 data.presetTests={codex:{ok:true,at:'2026-12-20T09:25:00Z'}};
 const {run,store,nodes}=boot(data);
 run(`navTo('images');const id='preset-codex',before=allAgents().length;
  openRunWizard('native');wbChooseAgent(id);wiz.name='历史评测';submitRunWizard();
  const oldName=agentById(id).name,runId=state.runs[0].id;
  navTo('images');openImagePage(id)`);
 assert.equal(run('imageDraft.previous.lastTest.at'),data.presetTests.codex.at);
 assert.match(nodes.get('sheetBody').innerHTML,/builtin-demo-vision" selected>Sage Vision（内置）/);
 run(`const fill=name=>{aiEl('aiName').value=name;aiEl('aiModel').value=imageDraft.model;aiEl('aiHarness').value=imageDraft.harness};
  fill('重命名后的组合')`);
 assert(run('checkAgentImage().id===id'));
 await run('saveAgentImage()');
 assert(run(`agentById(id).name==='重命名后的组合'&&allAgents().length===before&&wbRunTarget(wbRun(runId))===oldName`));
 run(`openImagePage(id);fill('自定义组合');aiEl('aiHarness').value='pi';aiEl('aiModel').value='demo-text'`);
 await trial(run);await run('saveAgentImage()');
 assert(run(`allAgents().length===before&&agentById(id).harness==='pi'&&agentById(id).model==='demo-text'`));
 const next=boot(JSON.parse(store.get(run('STORE_KEY'))));
 assert(next.run(`const id='preset-codex';allAgents().filter(a=>a.id===id).length===1&&!agentById('preset-pi')&&imageTrialPassed(agentById(id))&&agentById(id).name==='自定义组合'`));
 next.run("deleteAgentImage(id)");
 const after=boot(JSON.parse(next.store.get(next.run('STORE_KEY'))));
 assert(after.run("!agentById('preset-codex')&&!agentById('preset-pi')&&agentHarnesses().length===5"));
});

test('旧镜像行内重测改用默认启动配置，取消编辑、保存失败或旧任务均保留原值',async()=>{
 const {run,store}=boot();
 run(`navTo('images');setTimeout=fn=>fn();
   const a=agentImage('image-research'),history={...a,command:'custom start'};
   a.command=history.command;state.runs[0].snapshot={...state.runs[0].snapshot,agentImage:history};save();
   openImagePage(a.id);aiEl('aiName').value=a.name;aiEl('aiRef').value=a.ref;`);
 assert(run("!checkAgentImage()&&agentProblem(a)&&!imageTrialPassed(a)"));
 assert.match(run("wbRenderList(wbList('images'))"),/需重测/);
 run("leaveImagePage(null,true);const write=localStorage.setItem;localStorage.setItem=()=>{throw Error('full')}");
 await run("probeResource('images',a.id)");
 assert(run("a.command===history.command&&needsDefaultLaunch(a)"));
 await run("localStorage.setItem=write;probeResource('images',a.id)");
 assert(run("!a.command&&imageTrialPassed(a)&&!agentProblem(a)&&a.protocol==='workspace-json-v1'"));
 assert.equal(run("state.runs[0].snapshot.agentImage.command"),'custom start');
 const reload=boot(JSON.parse(store.get(run('STORE_KEY'))));
 assert(reload.run("const a=agentImage('image-research');!a.command&&imageTrialPassed(a)"));
});

test('组合接入可只启用文本，切换方式、行内重测和任务均保留实际模态',async()=>{
 const {run,nodes}=boot();
 run(`navTo('images');openImagePage();aiEl('aiName').value='组合模态';aiEl('aiModel').value='demo-vision';checkAgentImage()`);
 assert.match(nodes.get('sheetBody').innerHTML,/aiModel.*aiHarness.*aiVision/s);
 assert(!nodes.get('aiVision').disabled);
 run(`aiEl('aiVision').checked=true;changeAgentKind('image')`);
 assert(run(`imageFormData().model==='demo-vision'&&imageFormData().modality==='text,image'`));
 run(`changeAgentKind('native');aiEl('aiVision').checked=false`);
 await trial(run);await run('saveAgentImage()');
 await run(`const a=state.agentImages[0];probeResource('images',a.id)`);
 assert(run(`imageTrialPassed(a)&&a.modality==='text'&&!a.trial.checks.includes('vision')&&resourceAgentModality(a)==='文本'`));
 run(`openRunWizard();wbChooseAgent(a.id);wbSelectBench('hle')`);
 assert(run(`wbFormIssues().wbFieldBench&&wbSnapshot().agent.modality==='text'`));
 run(`navTo('images');openImagePage(a.id);aiEl('aiName').value=a.name;aiEl('aiVision').checked=true`);
 await trial(run);
 assert(run(`imageDraft.trial.checks.includes('vision')`));
 run(`aiEl('aiModel').value='demo-text';checkAgentImage()`);
 assert(nodes.get('aiVision').disabled&&!nodes.get('aiVision').checked&&nodes.get('aiSave').disabled);
});
test('镜像接入校验模型及其模态，切换模型后重测，保存后阻止移除引用模型',async()=>{
 const {run,nodes}=boot();
 run(`navTo('images');openImagePage(null,'image');aiEl('aiName').value='镜像绑定';aiEl('aiRef').value='team/alpha:1';aiEl('aiModel').value='';checkAgentImage()`);
 assert(nodes.get('aiTest').disabled&&nodes.get('aiSave').disabled);
 run(`aiEl('aiModel').value='demo-text'`);await trial(run);
 assert(run(`imageDraft.trial.checks[0]==='model'`));
 run(`aiEl('aiModel').value='demo-vision'`);await trial(run);await run('saveAgentImage()');
 run(`const a=state.agentImages[0];removeSavedModel(a.model);openRunWizard();wbChooseAgent(a.id)`);
 assert(run(`modelById(a.model)&&a.model==='demo-vision'&&wbSnapshot().modelConfig.id==='sage-vision'&&wbSnapshot().agentImage.model===a.model`));
 assert.equal(run("wbList('images').columns[3].label"),'运行框架');
 assert(!run(`const invalid={...a,model:'demo-text',modality:'text,image'};imageTrialPassed({...invalid,trial:demoImageReceipt(invalid)})`));
 assert(run(`modelById(a.model).modelId='other/model';!imageTrialPassed(a)&&!!agentProblem(a)`));
});
test('旧版镜像仅为平台原始示例补模型，用户镜像需编辑补选并重新测试',async()=>{
 const seed=boot(),data=JSON.parse(seed.store.get(seed.run('STORE_KEY')));
 const sample=data.agentImages.find(a=>a.id==='image-research');
 delete sample.model;
 sample.trial.key=JSON.stringify([sample.protocol,sample.ref,null,sample.modality]);
 sample.trial.checks=sample.trial.checks.filter(step=>step!=='model');
 data.agentImages.push({...sample,id:'user-image',name:'自选镜像'});
 const {run,nodes}=boot(data);
 assert(run(`imageTrialPassed(agentById('image-research'))`));
 run(`navTo('images');const a=agentById('user-image');openImagePage(a.id);aiEl('aiName').value=a.name;aiEl('aiRef').value=a.ref;checkAgentImage()`);
 assert(run(`!a.model&&!!agentProblem(a)&&!aiEl('aiModel').value&&!imageTrialPassed(a)`));
 assert(nodes.get('aiTest').disabled);
 run(`aiEl('aiModel').value='demo-text'`);await trial(run);await run('saveAgentImage()');
 assert(run(`imageTrialPassed(agentById(a.id))`));
});
