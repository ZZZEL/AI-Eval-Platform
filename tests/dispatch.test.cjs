const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const appScripts = require('./load-app.cjs')();
const store=new Map();
function boot(hash='',signedIn=true,tab=new Map(signedIn?[['agenteval_ac_four_v1_admin_demo','1']]:[])){
  const sessionStorage={getItem:k=>tab.get(k),setItem:(k,v)=>tab.set(k,v),removeItem:k=>tab.delete(k)};
  const el=()=>({innerHTML:'',dataset:{},style:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},setAttribute(){},removeAttribute(){},querySelectorAll(){return[]},focus(){},appendChild(){}});
  const nodes={},document={body:el(),getElementById:id=>nodes[id]??=el(),querySelector:el,querySelectorAll:()=>[],createElement:el,addEventListener(){}};
  const ctx=vm.createContext({assert,console,sessionStorage,crypto:require('node:crypto').webcrypto,document,window:{addEventListener(type,listener){this[type]=listener}},location:{hash,href:'http://localhost/index.html'+hash},confirm:()=>true,setTimeout(){},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}});
  appScripts.run(ctx);
  vm.runInContext("function submitReady(){wbConfirmReviews();return document.getElementById('wbConfirmSubmit').onclick?.()}",ctx);
  return code=>vm.runInContext(code,ctx);
}
test('题号输入支持跳转，拒绝空值、小数和超出范围的题号',()=>{
  const expert=boot('#expert');
  expert(`
    wbInboxRows=Array.from({length:4},(_,i)=>({done:i===0}));
    let target=null,notice='';
    wbPickInbox=i=>{target=i};
    UI.snackbar=text=>{notice=text};
    const input={defaultValue:'1',select(){},blur(){}};
    for(const raw of ['','0','-1','1.5','4','1e0','abc']){
      input.value=raw;wbJumpQuestion(input);assert.equal(target,null);assert.equal(input.value,'1');assert.match(notice,/1 至 3/);
    }
    input.value=' 3 ';wbJumpQuestion(input);assert.equal(target,2);
    input.value='1';wbJumpQuestion(input);assert.equal(target,0);
  `);
});
test('多专家独立评审、题目隔离、实时均分、重载和停用',async()=>{
  const admin=boot();
  admin(`const run=wbRun('SIM-THREE-BENCH-24'),key=run.tasks[2].taskKey,b=wbActiveBatch(run);
    const items=['EXPERT01','EXPERT02'].map((id,i)=>({id,profileId:wbRoster[i].id,name:wbRoster[i].name,runId:run.id,keys:[key],reviews:{},version:0}));
    wbDispatches=wbLocalDispatch('create',{items});
    assert.throws(()=>wbLocalDispatch('create',{items}),/已收到/);
    assert.throws(()=>wbLocalDispatch('login',{code:'INVALID'}),/无效/);
    assert.throws(()=>wbLocalDispatch('submit',{code:wbRoster[0].loginCode,id:items[0].id,key:'missing',version:0}),/范围/);`);
  const first=boot('#expert'),second=boot('#expert');
  for(const [expert,code] of [[first,admin('wbRoster[0].loginCode')],[second,admin('wbRoster[1].loginCode')]]){
    await expert(`document.getElementById('expertCode').value='${code}';wbExpertLogin({querySelector:()=>({})})`);
    expert(`assert.equal(wbCurrentBatch(),undefined);assert.match(document.getElementById('pageHeader').innerHTML,/我的评审题目/);`);
    expert(`assert.doesNotMatch(document.getElementById('pageBody').innerHTML,/wbEnterJob|>评审</);
      assert.match(document.getElementById('pageBody').innerHTML,/>操作<.*disabled onclick="">详情</s);
      assert.match(document.getElementById('pageHeader').innerHTML,/当前共<b>1<[/]b>题待评审.*wbStartReview[(][)].*开始评审.*已累计完成.*disabled onclick="wbViewSubmitted[(][)]"><span>查看<[/]span>.*<b>0<[/]b>题.*暂无提交记录/s);`);
    expert(`assert.match(document.getElementById('pageBody').innerHTML,/<td class="col-id"><span class="m3-cell" title=/)`);
    await expert('wbStartReview()');
    expert(`assert.ok(wbCurrentBatch(),document.getElementById('wbLoginMessage').textContent);assert.equal(wbCurrentBatch().sampleKeys.length,1);assert.equal(state.runs[0].tasks.length,1);
      assert.equal(state.runs[0].tasks[0].sourceNumber,3);assert.equal(state.runs[0].tasks[0].groundTruth,undefined);
      const layout=renderBusinessWorkspace();
      assert.match(layout,/wb-reader-bar.*返回首页.*wb-reader-info.*任务名称.*评测集.*题目 ID.*题目信息.*wb-chat-question.*wb-chat-answer.*已完成 .*wbCompletedCount">0<.*题.*>提交<.*wb-business-scroll.*上一题.*当前题号.*下一题/s);
      assert.doesNotMatch(layout.split('wb-reader-info')[1].split('wb-chat-question')[0],/复制|wbCopyId/);
      assert.doesNotMatch(layout,/<textarea|businessComment|wb-review-comment|备注|wb-review-counts|wb-picker-group|查看全部|wbOpenReviewSource|wb-expert-role|wb-expert-meta/);assert.match(layout,/value="1".*wbPageTotal.*[/] 1</s);assert.equal(save(),false)`);
  }
  first(`assert.throws(()=>wbLocalDispatch('submit',{id:wbExpert.id,code:wbLoginCode,key:wbCurrentBatch().sampleKeys[0],version:wbExpert.version}),/完整填写/)`);
  await first(`wbRubricSet('accuracy',1);submitReady()`);
  await admin('wbRefreshDispatch()');admin(`assert.equal(wbHumanRatio(b,key),1);assert.equal(wbPanelRows()[0].submitted.length,1);
    const q=wbReviewQuestions().find(q=>q.run.id===run.id&&q.key===key);
    assert.equal(q.done,1);assert.equal(q.total,2);
    assert.equal(wbReportList().rows.find(r=>r.id===run.id).expertStatus,'partial');
    assert.equal(q.people.length,2);assert.doesNotMatch(renderBusinessQueue(),/评审结果|评分覆盖|评分状态/);`);
  await second(`wbRubricSet('accuracy',0);submitReady()`);
  await admin('wbRefreshDispatch()');
  admin(`assert.equal(wbReportList().rows.find(r=>r.id===run.id).expertStatus,'complete');assert.equal(wbHumanRatio(b,key),0.5);assert.equal(wbSampleHumanResult(b,key),'50.00');
    assert.equal(wbRubricGroups({...b,sampleKeys:[key]})[0].mean,0.5);
    const result=wbSampleGrading(run.tasks[2],run,true);
    assert.match(result,/专家评分 · 均分.*50[.]00/s);assert.doesNotMatch(result,/评分依据|裁判评语/);
    assert.doesNotMatch(result,/专家评分明细|wb-grade-review|人已提交|评审意见|暂无备注|EX-001/);
    navTo('results');
    assert.doesNotMatch(wbSampleGrading(run.tasks[2],run),/wb-grade-review|评审意见|暂无备注/);
    navTo('reviews');wbReviewTab('questions');
    const detail=document.getElementById('pageBody').innerHTML;
    assert.match(detail,/专家编号.*专家姓名.*总分.*答案正确性/s);assert.equal(wbList('reviews').rows.length,2);
    assert.doesNotMatch(detail,/评审意见|备注|wb-vote-note/);
    assert.ok(!('comment' in b.reviews[key]));
    assert.ok(items.every(item=>detail.includes(item.profileId)));
    assert.equal(wbHumanTotal({total:run.tasks.length,tasks:run.tasks},b),'50.00');
    const d=wbDispatches.find(d=>d.profileId==='EX-001'),code=wbProfile(d.profileId).loginCode;
    assert.throws(()=>wbLocalDispatch('submit',{code,id:d.id,key,version:0}),/已变更/);
    wbLocalDispatch('toggle',{id:d.id,disabled:true});assert.equal(wbLocalDispatch('login',{code}).jobs.length,0);
    assert.throws(()=>wbLocalDispatch('open',{code,id:d.id}),/停用/);`);
  const reload=boot();await reload('wbRefreshDispatch()');
  reload(`const row=wbPanelRows()[0];assert.equal(row.submitted.length,2);assert.equal(wbHumanRatio(row.batch,row.key),0.5)`);
  await second("wbEnterJob(wbInboxRows[0].job.id,wbInboxRows[0].key)");
  await second(`wbRubricSet('accuracy',1);assert.equal(view.businessForm,null);assert.equal(wbSubmissionRows().length,0)`);await reload('wbRefreshDispatch()');
  reload(`assert.equal(row.batch.reviews[row.key].averageCount,2);assert.equal(wbHumanRatio(row.batch,row.key),0.5)`);
});

test('评分更新与移除只重算有效提交，最后一份消失时清空均分，保留零分和其他题目',async()=>{
  store.clear();const app=boot();
  app(`
    const r=wbRun('SIM-THREE-BENCH-24'),b=wbActiveBatch(r),[key,other]=b.sampleKeys;
    const local={ratings:{accuracy:{value:1}}};b.reviews[other]=local;
    const make=(id,value)=>({id,runId:r.id,keys:[key],reviews:{[key]:{ratings:{accuracy:{value}}}}});
    const a=make('A',0),c=make('B',1),machine=JSON.stringify(r.tasks);
    wbDispatches=[a,c];wbReconcile();assert.equal(wbSampleHumanResult(b,key),'50.00');
    wbDispatches=[a];wbReconcile();assert.equal(wbSampleHumanResult(b,key),'0.00');
    assert.equal(b.reviews[key].averageCount,1);
    a.reviews={};wbReconcile();assert.equal(wbSampleHumanResult(b,key),'—');
    assert.equal(wbQuestionAllocation(r)[0].state,'pending');
    wbDispatches=[c];wbReconcile();assert.equal(wbSampleHumanResult(b,key),'100.00');
    const request=wbDispatchRequest;wbDispatchRequest=async()=>{throw Error('offline')};
  `);
  assert.equal(await app('wbRefreshDispatch()'),false);
  app(`assert.equal(wbSampleHumanResult(b,key),'100.00');wbDispatchRequest=request;`);
  await app('wbRefreshDispatch()');
  app(`
    assert.equal(wbSampleHumanResult(b,key),'—');assert.equal(wbDispatchedQuestions(r).size,0);
    assert.equal(b.reviews[other],local);assert.equal(JSON.stringify(r.tasks),machine);
    assert.equal(wbReconcile(),false);
    assert.ok(!JSON.parse(localStorage.getItem(STORE_KEY)).humanBatches.find(x=>x.runId===r.id).reviews[key]);
  `);
});

test('专家档案跨任务复用，同名独立，改名保留原码，重叠题目禁止重复分发',async()=>{
  store.clear();const admin=boot();
  admin(`const createPerson=id=>({id,name:'陈老师',org:'评测团队',enabled:true,version:0});
    wbRoster=wbLocalProfile(createPerson('EX-105'));
    wbRoster=wbLocalProfile(createPerson('EX-106'));
    const r=wbRun('SIM-THREE-BENCH-24'),key=r.tasks[1].taskKey;
    const make=(id,profileId)=>({id,profileId,runId:r.id,keys:[key],version:0,reviews:{}});
    wbDispatches=wbLocalDispatch('create',{items:[make('FIRST01','EX-105'),make('SECOND02','EX-106')]});
    assert.equal(wbProfileStats(wbProfile('EX-105')).pending,1);
    assert.throws(()=>wbLocalDispatch('create',{items:[make('OTHER03','EX-105')]}),/已收到/);
    const previous=wbProfile('EX-105');wbRoster=wbLocalProfile({...previous,name:'陈甲'});
    assert.throws(()=>wbLocalProfile(previous),/已变更/);
    assert.ok(wbCanAssign(wbProfile('EX-105')));
    const code=previous.loginCode;assert.equal(wbLocalDispatch('login',{code}).jobs.length,1);
    assert.equal(wbLocalDispatch('open',{code,id:'FIRST01'}).assignment.name,'陈老师');
    assert.throws(()=>wbLocalDispatch('open',{code,id:'SECOND02'}),/范围/);
    wbRoster=wbLocalProfile(wbProfile('EX-105'),true);
    assert.throws(()=>wbLocalDispatch('login',{code}),/无效/);
    assert.equal(wbLocalDispatch('login',{code:wbProfile('EX-105').loginCode}).jobs.length,1);
    navTo('directory');assert.match(document.getElementById('pageBody').innerHTML,/陈甲/);`);
  const reload=boot();await reload('wbRefreshDispatch()');
  reload(`assert.equal(wbProfile('EX-105').enabled,true);assert.equal(wbProfileStats(wbProfile('EX-106')).pending,1)`);
});

test('旧专家档案移除分发权限，保留部门和账号禁用状态，生成稳定个人码',()=>{
  store.clear();const admin=boot();admin(`
    const old=wbRoster.slice(0,4).map(({loginCode,...p})=>({...p,field:'领域'}));
    Object.assign(old[0],{active:false,org:'部门甲'});old[1].enabled=false;
    localStorage.setItem(WB_ROSTER_KEY,JSON.stringify(old));
    const updated=wbLocalRoster();assert.equal(updated.length,10);assert.equal(updated[0].org,'部门甲');
    assert.ok(wbCanAssign(updated[0]));assert.ok(!wbCanAssign(updated[1]));assert.equal(updated[0].active,undefined);assert.equal(updated[0].field,undefined);
    assert.ok(updated[0].loginCode);assert.deepEqual(wbLocalRoster(),updated);
  `);
});

test('数值评分允许均分小数，按题等权汇总，未提交不记零分',()=>{
  store.clear();const admin=boot();admin(`
    const rubric={id:'demo-number',dimensions:[{id:'score',type:'number'}]},batch={id:'b',runId:'r',rubrics:{a:rubric,b:rubric,c:rubric},reviews:{}};
    for(const [key,scores] of [['a',[50,99]],['b',[100]]]){
      const submitted=scores.map(value=>({reviews:{[key]:{ratings:{score:{value}}}}}));
      batch.reviews[key]=wbAverageReview({batch,key,submitted});
    }
    assert.equal(wbSampleHumanResult(batch,'a'),'74.50');
    assert.equal(wbHumanTotal({total:3,tasks:['a','b','c'].map(taskKey=>({taskKey}))},batch),'87.25');
    assert.equal(wbHumanSampleStatus(batch,'c'),'pending');
    assert.equal(wbRatingValid(rubric.dimensions[0],74.5),false);
  `);
});


test('账号权限与分发记录分离，禁用账号阻止访问并保留历史提交',()=>{
  store.clear();const admin=boot();admin(`
    const person=wbRoster[0],code=person.loginCode,run=wbRun('SIM-THREE-BENCH-24'),key=run.tasks[0].taskKey;
    const job={id:'ABC',profileId:person.id,runId:run.id,keys:[key],version:0,reviews:{},createdAt:new Date().toISOString()};
    wbDispatches=wbLocalDispatch('create',{items:[job]});
    const access={code,id:job.id};
    wbLocalDispatch('submit',{...access,version:0,key,review:{ratings:{accuracy:{value:1,note:'旧值'}},comment:'旧值'}});
    assert.doesNotMatch(localStorage.getItem(WB_DISPATCH_STORE),/旧值|comment/);
    const legacy=wbLocalDispatch('list',{}),old=legacy[0].reviews[key];
    old.comment='旧记录';old.ratings.accuracy.note='旧记录';
    localStorage.setItem(WB_DISPATCH_STORE,JSON.stringify(legacy));
    wbDispatches=wbLocalDispatch('list',{});
    assert.doesNotMatch(localStorage.getItem(WB_DISPATCH_STORE),/旧记录|comment/);
    assert.equal(wbDispatches[0].version,1);
    navTo('directory');const directory=document.getElementById('pageBody').innerHTML;
    assert.equal(wbList('directory').filters.map(f=>f.label).join(),'组织');
    assert.doesNotMatch(document.getElementById('pageHeader').innerHTML,/账户状态|全部账号/);
    assert.match(directory,/账户状态/);assert.doesNotMatch(directory,/待提交|分发记录|累计提交|分发任务|查看题目/);
    let sheet;UI.openSheet=options=>sheet=options;
    assert.deepEqual(wbList('directory').columns.map(c=>c.label),['编号','姓名','组织','登录码','账户状态','创建时间','操作']);
    assert.match(directory,/复制邀请/);assert.ok(directory.includes(code));assert.match(directory,/复制登录码/);assert(wbRoster.every(p=>Number.isFinite(Date.parse(p.createdAt))));assert.doesNotMatch(directory,/评审权限|删除账号/);
    wbProfileEditor(person.id);assert.equal(sheet.title,'编辑专家信息');
    const profileLabels=()=>Array.from(sheet.bodyHtml.matchAll(/class="m3-label"[^>]*>([^<]+)</g),m=>m[1]);
    assert.deepEqual(profileLabels(),['姓名','组织','个人登录码']);
    assert.equal(sheet.bodyHtml.match(/<input /g).length,2);
    assert.ok(sheet.bodyHtml.includes(code));assert.match(sheet.bodyHtml,/复制登录码.*>重置</s);
    assert.match(directory,/wbDeleteProfile/);assert.equal(sheet.showClose,false);
    wbProfileEditor();assert.equal(sheet.title,'新增专家');assert.deepEqual(profileLabels(),['姓名','组织']);assert.equal(sheet.subtitle,undefined);assert.equal(sheet.showClose,false);
    assert.match(sheet.bodyHtml,/>姓名<.*>组织</s);assert.match(sheet.footerHtml,/取消/);
    wbShowInvite(person.id);assert.ok(sheet.bodyHtml.includes(code));
    assert.ok(wbInviteText(person).includes(wbExpertUrl()));assert.ok(wbInviteText(person).includes(person.name));
    assert.doesNotMatch(sheet.bodyHtml+sheet.footerHtml,/待提交|分发记录|累计提交|分发任务|查看题目/);
    navTo('reviews');wbReviewTab('questions');const progress=renderBusinessQueue();
    assert.match(progress,/>已完成<.*>100[.]00</s);assert.ok(!progress.includes(code));
    assert.doesNotMatch(progress,/提醒|停用|复制通知|查看明细|查看题目/);
    wbRoster=wbLocalProfile({...person,enabled:false});
    assert(!wbRenderList(wbList('directory')).includes(code));wbProfileEditor(person.id);assert.ok(!sheet.bodyHtml.includes(code));
    assert.deepEqual(profileLabels(),['姓名','组织']);assert.doesNotMatch(sheet.bodyHtml,/个人登录码|重置|复制登录码/);
    assert.deepEqual(wbList('directory').columns.at(-1).value(wbProfile(person.id)).filter(Boolean).map(a=>a.label),['编辑','启用','删除']);
    for(const action of ['login','open','submit'])assert.throws(()=>wbLocalDispatch(action,{...access,key,version:1}),/登录码无效/);
    assert.throws(()=>wbLocalDispatch('create',{items:[{...job,id:'DEF',keys:[run.tasks[1].taskKey]}]}),/不可分发/);
    wbRoster=wbLocalProfile({...wbProfile(person.id),enabled:true});
    assert.equal(wbLocalDispatch('open',access).assignment.reviews[key].ratings.accuracy.value,1);
    const remove={id:person.id,version:wbProfile(person.id).version};
    assert.throws(()=>wbLocalDispatch('removeProfile',{...remove,version:0}),/变更/);
    const result=wbLocalDispatch('removeProfile',remove);assert.equal(result.roster.length,9);
    assert.ok(!wbLocalRoster().some(p=>p.id===person.id));assert.ok(result.items[0].disabled);
    assert.equal(result.items[0].reviews[key].ratings.accuracy.value,1);
    assert.throws(()=>wbLocalDispatch('login',{code}),/无效/);
    assert.throws(()=>wbLocalDispatch('toggle',{id:job.id,disabled:false}),/分发记录不可用/);
  `);
});

test('分发明细按题统计，分发范围独立于评测集筛选，停用保留已交且释放未交',()=>{
  store.clear();const admin=boot();admin(`
    navTo('reviews');const run=wbRun('SIM-THREE-BENCH-24'),[a,b]=run.tasks.map(t=>t.taskKey);
    const job=(id,i)=>({id,runId:run.id,profileId:wbRoster[i].id,name:wbRoster[i].name,keys:[a,b],reviews:{[a]:{ratings:{accuracy:{value:1}}}}});
    const first=job('FIRST01',0),second=job('SECOND02',1);second.reviews={};wbDispatches=[first,second];
    const status=()=>wbQuestionAllocation(run);assert.equal(status()[0].state,'pending');assert.equal(status()[0].done,1);
    assert.equal(status()[1].people[0].status,'待评审');assert.equal(status()[2].state,'free');
    wbOpenDispatchPage();assert.equal(wbPlan,null);assert.equal(wbDispatchedQuestions(run).size,2);
    const coverage=wbRunColumns().find(c=>c.label==='已分发').value;
    assert.equal(coverage(run),2);assert.equal(coverage({...run,status:'运行中'}),'—');
    second.disabled=true;assert.equal(status()[0].state,'done');first.disabled=true;
    assert.equal(status()[0].state,'done');assert.equal(status()[1].state,'free');
    assert.equal(wbDispatchedQuestions(run).size,1);assert.equal(coverage(run),1);
  `);
});

test('专家跨任务合并多次分发，查看关联题目和未完成范围',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),other=wbResultRuns().find(x=>x.id!==r.id),p=wbRoster[0],[a,b]=r.tasks.map(t=>t.taskKey);
    const d={id:'JOB1',runId:r.id,createdAt:'2026-12-18',profileId:p.id,name:p.name,keys:[a],reviews:{[a]:{ratings:{accuracy:{value:1}}}}};
    wbDispatches=[d,{...d,id:'JOB2',keys:[b],reviews:{}},{...d,id:'JOB3',runId:other.id,keys:[other.tasks[0].taskKey],reviews:{}}];
    navTo('reviews');const rows=()=>wbList('reviews').rows;
    assert.equal(rows().length,1);
    assert.equal(rows()[0].distribution,'active');assert.equal(rows()[0].runs.size,2);
    assert.equal(rows()[0].done,1);assert.equal(rows()[0].total,3);
    wbRelatedQuestions(p.id);assert.equal(rows().length,3);
    assert.deepEqual(rows().filter(x=>x.run.id===r.id).map(q=>q.key),[a,b]);
    wbUpdateList('detailStatus','pending');assert.equal(rows().length,2);
    assert.doesNotMatch(renderBusinessQueue(),/未分发|跳转题目/);
    wbReviewTab('experts');assert.equal(view.detailExpert,'');assert.equal(rows()[0].id,p.id);
  `);
});

test('200 题抽 5 题按实际专家份数收齐，维度和评测集只平均已评题目',()=>{
  store.clear();const admin=boot();admin(`
    const base=wbRun('SIM-THREE-BENCH-24').original,template=base.tasks[8];
    const tasks=Array.from({length:200},(_,i)=>({...wbCloneData(template),taskKey:'deepresearch_bench/q'+i,taskId:'q'+i}));
    const id='SAMPLE-200',sampleIds=tasks.map(t=>t.taskId);
    const source={...base,id,tasks,sampleIds,snapshot:{...base.snapshot,sampleIds,benchmarks:[{...base.snapshot.benchmarks[1],sampleIds}]}};
    state.runs.unshift(source);wbEnsureLedger(state,source);const run=wbRun(id),b=wbActiveBatch(run);
    const keys=b.sampleKeys.slice(0,5);
    const dims=wbRubric(b,keys[0]).dimensions;assert.ok(dims.length>1);
    const job={id:'DRAW01',runId:id,profileId:wbRoster[0].id,name:wbRoster[0].name,keys,reviews:{}};
    wbDispatches=[job];const row=()=>wbReviewList().rows.find(x=>x.runs.has(id));
    assert.equal(row().distribution,'waiting');assert.equal(row().total,5);
    keys.forEach((k,i)=>job.reviews[k]={updatedAt:'2026-12-18',ratings:Object.fromEntries(dims.map((d,j)=>[d.id,{value:10*i+(j?40:20)}]))});
    wbReconcile();assert.equal(row().distribution,'done');assert.equal(row().done,5);
    assert.equal(wbReviewQuestions().length,5);assert.equal(run.tasks.length-wbDispatchedQuestions(run).size,195);
    const scope=wbBenchScopes(run)[0],groups=wbRubricGroups(b);
    assert.equal(groups[0].valid,5);assert.equal(groups[0].mean,40);assert.equal(groups[1].mean,60);
    assert.equal(wbHumanTotal(scope,b),(60-20/dims.length).toFixed(2));
    assert.equal(wbHumanSummary(scope,b).count,5);
    assert.ok(wbScopeStats(scope,b,true).includes(wbHumanTotal(scope,b)));
    assert.doesNotMatch(wbScopeStats(scope,b,true),/已完成|已交|计分|wb-score-context/);
    const chart=wbDimensionChart(scope,wbDimensionList(scope),b);
    assert.ok(chart.includes('>40.00</strong>'));assert.ok(chart.includes('>60.00</strong>'));
    const result=wbReportList().rows.find(r=>r.id===id);
    assert.equal(result.reviewed,5);assert.equal(result.returned,200);
    assert.equal(result.expertStatus,'complete');assert.deepEqual([result.submitted,result.expected],[5,5]);
  `);
});

test('唯一分发入口，跨评测集保留勾选，取消后还原题目',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),[a,b]=[0,9].map(i=>r.tasks[i].taskKey);
    for(const mod of ['reviews','results','runs']){
      navTo(mod);wbOpenDispatchPage(r.id,[a]);assert.equal(wbPlan,null);
      assert.doesNotMatch(document.getElementById('pageBody').innerHTML,/wbOpenDispatchPage/);
    }
    wbOpenRun(r.id);wbOpenDispatchPage();assert.equal(wbPlan,null);
    wbSelectSample(a,true);wbToggleTaskSet('browsecomp');wbToggleTaskSet('researchrubrics');
    wbToggleTaskPage(true);assert.equal(view.sampleSelected.length,9);wbToggleTaskPage(false);
    wbSelectSample(b,true);wbOpenDispatchPage();assert.deepEqual(wbPlan.keys,[a,b]);
    assert.equal(wbPlan.rows.length,2);assert.equal(wbPlanDirty(),false);
    wbLeaveDispatch();assert.equal(view.runId,r.id);assert.deepEqual(view.sampleSelected,[a,b]);
  `);
});
test('24 题中仅一题新增专家即可提交，跳过已满和未改动的题目，保留历史评分',async()=>{
  store.clear();const admin=boot();
  admin(`
    const r=wbRun('SIM-THREE-BENCH-24'),keys=r.tasks.map(t=>t.taskKey),[a,b]=wbRoster;
    const items=wbRoster.map(x=>({id:'old'+x.id,runId:r.id,profileId:x.id,keys:x===a?keys:[keys[0]],reviews:{},version:0}));
    wbLocalDispatch('create',{items});
    wbLocalDispatch('submit',{id:items[0].id,code:a.loginCode,key:keys[2],version:0,review:{ratings:{accuracy:{value:1}}}});
    const before=wbDispatches=wbLocalDispatch('list',{});
    wbOpenRun(r.id);wbSetTaskSelection(keys);wbOpenDispatchPage();
    const p=wbPlan,button=document.getElementById('wbDispatchConfirm');
    assert.equal(p.keys.length,24);assert.ok(button.disabled);
    p.index=0;wbSelectExpert(b.id,true);assert.ok(button.disabled);
    p.index=9;wbSelectExpert(b.id,true);assert.equal(button.disabled,false);
    assert.equal(document.getElementById('wbDispatchHint').textContent,'');
    wbSelectExpert(b.id,false);assert.ok(button.disabled);assert.equal(wbPlanDirty(),false);
  `);
  await admin('wbCreateDispatch({})');
  admin(`
    assert.deepEqual(wbLocalDispatch('list',{}),before);
    wbSelectExpert(b.id,true);assert.equal(button.disabled,false);
  `);
  await admin('wbCreateDispatch(button)');
  admin(`
    const [added,...prior]=wbLocalDispatch('list',{});
    assert.deepEqual(prior,before);assert.equal(added.profileId,b.id);
    assert.deepEqual(added.keys,[keys[9]]);assert.equal(view.reviewTab,'questions');
  `);
});

test('按题调整多个专家，确认分发后按每题每人展示，支持题目和评测集筛选',async()=>{
  store.clear();const admin=boot();
  admin(`
    const r=wbRun('SIM-THREE-BENCH-24'),keys=[0,8,17].map(i=>r.tasks[i].taskKey);
    wbOpenRun(r.id);wbSetTaskSelection(keys);wbOpenDispatchPage();
    const p=wbPlan,[a,b]=p.team.map(x=>x.id),order=()=>Array.from(wbExpertOptions(p).matchAll(/value="([^"]+)"/g),m=>m[1]),before=order();
    p.index=0;wbSelectExpert(a,true);assert.ok(wbPlanDirty());assert.equal(document.getElementById('wbDispatchConfirm').disabled,false);
    p.index=-1;wbSelectExpert(b,true);assert.deepEqual(order(),before);
    p.index=2;wbSelectExpert(a,true);wbSelectExpert(b,false);
    assert.equal(document.getElementById('wbDispatchConfirm').disabled,false);
  `);
  await admin('wbCreateDispatch({})');
  admin(`
    assert.equal(wbPlan,null);assert.equal(view.detailRun,r.id);assert.equal(view.reviewTab,'questions');assert.equal(view.runId,null);
    const pairs=id=>wbDispatches.find(x=>x.profileId===id).keys;
    assert.deepEqual(pairs(a),[keys[0],keys[2]]);assert.deepEqual(pairs(b),[keys[0],keys[1]]);
    const rows=()=>wbList('reviews').rows;assert.deepEqual(rows().map(q=>q.key),[keys[0],keys[0],keys[1],keys[2]]);
    wbUpdateList('detailSearch',rows()[0].task.taskId);assert.deepEqual(rows().map(q=>q.key),[keys[0],keys[0]]);
    wbUpdateList('detailSearch','');wbUpdateList('detailBench',rows()[2].bench);assert.equal(rows().length,1);
    wbSetQuestionScope(null);assert.equal(rows().length,4);
  `);
});
test('批量选择避开同题已分发专家，账号更新后重新校验',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),keys=r.tasks.slice(0,2).map(t=>t.taskKey),[x,y]=wbRoster;
    wbDispatches=[{id:'OLD',runId:r.id,profileId:x.id,name:x.name,keys:[keys[0]],reviews:{}}];
    wbOpenRun(r.id);wbSetTaskSelection(keys);wbOpenDispatchPage();
    const p=wbPlan;wbSelectExpert(x.id,true);
    assert.equal(p.matrix.get(keys[0]).size,0);assert.ok(p.matrix.get(keys[1]).has(x.id));
    p.index=0;assert.match(wbExpertOptions(p),/checked disabled/);
    assert.doesNotMatch(wbExpertOptions(p),/>已分发</);assert.ok(wbPickerState(p,x.id).disabled);
    wbSelectExpert(y.id,true);assert.equal(document.getElementById('wbDispatchConfirm').disabled,false);
    y.enabled=false;wbRefreshAllocation();assert.equal(p.matrix.get(keys[0]).size,0);
    assert.equal(document.getElementById('wbDispatchConfirm').disabled,false);
    wbDispatches.push({...wbDispatches[0],id:'OTHER',keys:[keys[1]]});wbRefreshAllocation();assert.equal(wbPlanDirty(),false);
    assert.ok(document.getElementById('wbDispatchConfirm').disabled);
  `);
});
test('专家收件列表按题合并多个任务，不返回无关的题目，准确打开所点题目',async()=>{
  store.clear();const admin=boot();
  admin(`
    const r=wbRun('SIM-THREE-BENCH-24'),other=wbResultRuns().find(x=>x.id!==r.id),person=wbRoster[0];
    const job=(run,i,keys)=>({id:'J'+i,runId:run.id,profileId:person.id,name:person.name,keys,reviews:{},version:0});
    wbLocalDispatch('create',{items:[job(r,1,[r.tasks[0].taskKey,r.tasks[8].taskKey]),job(other,2,[other.tasks[0].taskKey])]});
  `);
  const expert=boot('#expert');
  await expert("document.getElementById('expertCode').value='"+admin('person.loginCode')+"';wbExpertLogin({querySelector:()=>({})})");
  expert(`
    assert.equal(wbInboxRows.length,3);assert.equal(new Set(wbInboxRows.map(q=>q.job.id)).size,2);
    assert.ok(wbInboxRows.every(q=>!q.finalAnswer&&!q.steps&&!q.reviews));
    const target=wbInboxRows.find(q=>q.job.id==='J1'&&q.bench==='deepresearch_bench');
    wbFilterInbox('query',target.task.taskId);assert.match(document.getElementById('pageBody').innerHTML,/题目 ID.*评测集.*题目.*任务/s);
  `);
  await expert('wbStartReview()');
  expert('assert.equal(wbInboxIndex(),0);assert.equal(wbReviewQueue().length,3);assert.ok(view.businessCase)');
  await expert('wbPickInbox(wbReviewQueue().findIndex(q=>q.job.id===target.job.id&&q.key===target.key))');
  expert('assert.equal(view.businessCase.key,target.key);assert.equal(state.runs[0].tasks.length,2)');
  await expert('wbMyTasks()');expert('assert.equal(wbInboxFilter.query,target.task.taskId);assert.equal(wbInboxRows.length,3)');
});

test('同一任务按评测集独立抽检，一题即出分，零分有效，未提交不占分母',()=>{
  store.clear();const admin=boot();admin(`
    const r=wbRun('SIM-THREE-BENCH-24'),b=wbActiveBatch(r),[bc,deep,rr]=wbBenchScopes(r);
    const [a,c,d]=bc.tasks.map(t=>t.taskKey);
    assert.equal(wbHumanTotal(bc,b),'—');
    b.reviews[a]={ratings:{accuracy:{value:0}}};
    assert.equal(wbHumanTotal(bc,b),'0.00');
    b.reviews[c]={ratings:{accuracy:{value:1}}};
    assert.equal(wbHumanSampleStatus(b,d),'pending');
    assert.equal(wbHumanTotal(bc,b),'50.00');
    assert.equal(wbHumanSummary(bc,b).count,2);
    assert.equal(wbHumanTotal(deep,b),'—');
    const key=deep.tasks[0].taskKey;
    b.reviews[key]={ratings:Object.fromEntries(wbRubric(b,key).dimensions.map(dim=>[dim.id,{value:83}]))};
    assert.equal(wbHumanTotal(deep,b),'83.00');
    assert.equal(wbHumanTotal(rr,b),'—');
    assert.match(wbScopeStats(deep,b,true),/83[.]00/);
    const preview=wbReportList().rows.find(x=>x.id===r.id);
    assert.deepEqual(preview.scopes.map(x=>x.human.valid),[2,1,0]);
    assert.deepEqual(preview.scopes.map(x=>[x.submitted,x.expected]),[[2,8],[1,8],[0,0]]);
    assert.equal(preview.expertStatus,'partial');
  `);
});
test('直接提交的业务结论和数值题沿用专家评分规则',()=>{
  store.clear();boot()(`
    const scope={tasks:[{taskKey:'a'},{taskKey:'b'}]}, b={reviews:{a:{decision:'reject'}}};
    assert.equal(wbHumanTotal(scope,b),'0.00');
    b.reviews.a.decision='revise';
    b.rubrics={b:{dimensions:[{id:'score',type:'number'}]}};
    b.reviews.b={ratings:{score:{value:80}}};
    assert.equal(wbHumanTotal(scope,b),'65.00');
  `);
});

test('同题两人按份收齐，部分提交即时出分，再次分发后重新进入评审中',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),s=wbBenchScopes(r)[0],b=wbActiveBatch(r),key=s.tasks[0].taskKey;
    const item=i=>({runId:r.id,profileId:wbRoster[i].id,id:'JOB'+i,keys:[key],reviews:{},version:0});
    const rating=value=>({ratings:{accuracy:{value}}});
    wbDispatches=[item(0),item(1)];wbDispatches[0].reviews[key]=rating(1);wbReconcile();
    const task=()=>wbReviewQuestions().find(x=>x.run.id===r.id);
    assert.equal(task().distribution,'active');assert.equal(task().done,1);
    assert.equal(task().total,2);assert.doesNotMatch(wbScopeStats(s,b,true),/评审中|已交|计分/);
    assert.equal(wbHumanRatio(b,key),1);
    navTo('reviews');wbUpdateList('reviewStatus','pending');assert.equal(wbList('reviews').rows.length,1);
    wbDispatches[1].reviews[key]=rating(0);wbReconcile();
    assert.equal(wbList('reviews').rows.length,0);assert.equal(wbHumanRatio(b,key),0.5);
    assert.equal(task().distribution,'done');assert.equal(task().done,2);
    wbDispatches.push(item(2));
    assert.equal(task().distribution,'active');assert.equal(task().total,3);
    assert.equal(wbHumanRatio(b,key),0.5);
    wbUpdateList('reviewStatus','');
    wbRelatedQuestions(wbRoster[0].id);
    const q=wbList('reviews').rows[0];
    assert.equal(wbList('reviews').rows.length,1);assert.equal(q.person.id,wbRoster[0].id);
    assert.equal(q.vote.points,'100.00');assert.equal(wbHumanRatio(b,q.key),0.5);
    assert.doesNotMatch(renderBusinessQueue(),/待提交|专家提交进度|>详情</);
    wbUpdateList('detailExpert','');
    assert.equal(wbList('reviews').rows.length,3);
    const detail=document.getElementById('pageBody').innerHTML;
    assert.ok(wbRoster.slice(0,3).every(p=>detail.includes(p.id)));
    assert.match(detail,/>100[.]00</);assert.match(detail,/>0[.]00</);
  `);
});

test('多人题目直接展示全部评分，无额外工具栏、时间列或模型内容',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),t=r.tasks[0],k=t.taskKey;
    Object.assign(t,{finalAnswer:'不应渲染的回答',groundTruth:'不应渲染的参考'});
    wbDispatches=wbRoster.slice(0,6).map((p,i)=>({id:'D'+i,runId:r.id,profileId:p.id,name:p.name,keys:[k],reviews:{}}));
    wbDispatches[0].reviews[k]={ratings:{accuracy:{value:1}},comment:'<确认>'.repeat(42)};
    wbReconcile();navTo('reviews');wbReviewTab('questions');
    const page=renderBusinessQueue();
    assert.match(page,/专家编号.*专家姓名.*状态.*总分/s);
    assert.doesNotMatch(page,/专家提交进度|评审意见|&lt;确认&gt;|备注|提交时间|分发时间|<select|<input/);
    const longTitle='题干'.repeat(180)+'<尾部>';
    const list=wbList('reviews'),question=UI.cell(list.columns[1].value({...list.rows[0],title:longTitle}));
    assert.match(question,/title="题干.*&lt;尾部&gt;"/s);
    assert.doesNotMatch(question,/<button|onclick|<尾部>/);
    assert.doesNotMatch(page,/不应渲染|<确认>|评审标准|参考材料|工具调用|模型回答|wbOpenReviewQuestion|>详情</);
    const table=page.split('<tbody>')[1];
    assert.equal((table.match(/<tr>/g)||[]).length,6);
    wbRoster[3].enabled=false;
    assert.equal(renderBusinessQueue(),page);
    assert.doesNotMatch(page,/禁用|已启用|账号状态|账户状态/);
    assert.equal(wbQuestionAllocation(r).find(q=>q.key===k).people.find(p=>p.id===wbRoster[3].id).status,'待评审');
    assert.ok(wbRoster.slice(0,6).every(p=>table.includes(p.name)));
    assert.ok(wbRoster.slice(0,6).every(p=>table.includes(p.id)));
    assert.match(page,/>已完成<.*>100[.]00</s);assert.equal((page.match(/>未完成</g)||[]).length,5);
    assert.doesNotMatch(page,/专家均分|wb-item-metrics/);
  `);
});

test('从专家进度进入题目汇总，直接显示个人零分并按提交状态筛选',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),other=wbResultRuns().find(x=>x.id!==r.id),p=wbRoster[0];
    const [a,b]=r.tasks.map(t=>t.taskKey),otherKey=other.tasks[0].taskKey;
    const job=(id,run,k,createdAt)=>({id,runId:run.id,keys:[k],profileId:p.id,reviews:{},createdAt});
    wbDispatches=[job('ONE',r,a,'2026-01-01'),job('TWO',r,b,'2026-01-02'),job('OTHER',other,otherKey,'2026-01-03')];
    navTo('reviews');
    const list=()=>wbList('reviews'),row=()=>list().rows[0];
    const actions=x=>list().columns.at(-1).value(x).filter(Boolean);
    assert.deepEqual(list().columns.map(c=>c.label),['编号','姓名','题目','进度','状态','更新时间','操作']);
    assert.equal(row().updated,Date.parse('2026-01-03'));
    assert.equal(list().columns[2].value(row()),3);
    assert.match(renderBusinessQueue(),/aria-valuetext="题目进度 0 [/] 3"/);
    assert.match(renderBusinessQueue(),/m3-bar.*wb-percent">0%</s);
    assert.deepEqual(actions(row()).map(a=>a.label),['查看题目']);
    wbDispatches[0].reviews[a]={ratings:{accuracy:{value:0}},updatedAt:'2026-01-04'};wbReconcile();renderApp();
    assert.equal(row().updated,Date.parse('2026-01-04'));
    assert.match(renderBusinessQueue(),/wb-percent">33%</);
    wbRelatedQuestions(p.id);assert.equal(view.detailExpert,p.id);
    assert.deepEqual(list().columns.slice(0,8).map(c=>c.label),['题目 ID','题目','评测集','来源任务','专家编号','专家姓名','状态','总分']);
    assert.equal(list().rows.length,3);
    wbUpdateList('detailStatus','done');assert.equal(list().rows.length,1);
    assert.equal(row().vote.points,'0.00');assert.equal(row().person.status,'已提交');
    assert.match(renderBusinessQueue(),/>0[.]00<.*>错误</s);
    assert.doesNotMatch(renderBusinessQueue(),/题目明细|>操作<|>详情<|查看结果/);
    wbUpdateList('detailStatus','pending');assert.equal(list().rows.length,2);
    assert.ok(list().rows.every(q=>q.person.pending&&!q.vote));
    wbSetQuestionScope(null);assert.equal(list().rows.length,3);
  `);
});

test('混合量表汇总各维度，按评测集筛选后只显示对应维度',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),batch=wbActiveBatch(r);
    const [a,b]=[8,16].map(i=>r.tasks[i].taskKey);
    const review=(k,scores)=>({ratings:Object.fromEntries(wbRubric(batch,k).dimensions.map((d,i)=>[d.id,{value:scores[i]}]))});
    wbDispatches=wbRoster.slice(0,3).map((p,i)=>({id:'V'+i,runId:r.id,profileId:p.id,name:p.name,keys:[a,b],reviews:{}}));
    wbDispatches[0].reviews={[a]:review(a,[0,90,84,62]),[b]:review(b,[1,0,1])};
    wbDispatches[1].reviews={[a]:review(a,[93,88,76,99])};
    wbReconcile();navTo('reviews');wbReviewTab('questions');
    const mixed=renderBusinessQueue();
    assert.match(mixed,/全面性.*可读性.*开支明细.*预算核算/s);
    assert.equal(wbList('reviews').rows.length,6);
    const show=k=>{
      wbUpdateList('detailBench',wbReviewQuestions().find(q=>q.key===k).bench);
      return renderBusinessQueue();
    };
    const grid=show(a);
    assert.match(grid,/全面性.*洞察力.*指令遵循.*可读性/s);
    assert.doesNotMatch(grid,/分项评分|<details|开支明细/);
    const rows=grid.split('<tbody>')[1].split('<tr>').slice(1);
    assert.equal(rows.length,3);
    const byExpert=i=>rows.find(row=>row.includes(wbRoster[i].id));
    assert.match(byExpert(0),/>59[.]00<.*>0<.*>90<.*>84<.*>62</s);
    assert.match(byExpert(1),/>89[.]00<.*>93<.*>88<.*>76<.*>99</s);
    assert.equal((byExpert(2).match(/>—</g)||[]).length,5);
    assert.doesNotMatch(grid,/提交时间|分发时间/);
    const weighted=show(b);
    assert.match(weighted,/开支明细.*预算核算.*风险预案.*>50[.]00<.*>满足（2）<.*>未满足（0）<.*>满足（1）</s);
    assert.doesNotMatch(weighted,/全面性|洞察力/);
    assert.equal(wbReviewDimensionScore({id:'deduction',type:'choice',weight:-2,options:[{value:1,label:'违规'}]},
      {ratings:{deduction:{value:1}}}),'违规（-2）');
  `);
});

test('独立总分只展示一次并保留每项原始分数',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),batch=wbActiveBatch(r),key=r.tasks[8].taskKey;
    const rubric=wbRubric(batch,key);
    rubric.dimensions.unshift({id:'overall',label:'独立总分',type:'number',overall:true});
    const ratings=Object.fromEntries(rubric.dimensions.map((dim,i)=>[dim.id,{value:70+i}]));
    const d={id:'VX',profileId:wbRoster[0].id,keys:[key],reviews:{[key]:{ratings}}};
    wbDispatches=[{...d,runId:r.id}];navTo('reviews');wbReviewTab('questions');const table=renderBusinessQueue();
    assert.doesNotMatch(table,/独立总分|分项评分/);
    assert.match(table,/总分<.*>70[.]00<.*>71<.*>72<.*>73<.*>74</s);
    assert.equal((table.match(/<tr>/g)||[]).length,2);
  `);
});

test('工作台仅导航未提交题，提交后返回列表，已提交题目只展示本人评分',async()=>{
  store.clear();
  const admin=boot();
  admin(`const run=wbRun('SIM-THREE-BENCH-24'),keys=run.tasks.slice(0,3).map(t=>t.taskKey);
    wbLocalDispatch('create',{items:[{id:'PROGRESS',profileId:wbRoster[0].id,name:wbRoster[0].name,runId:run.id,keys,reviews:{},version:0}]});`);
  const expert=boot('#expert');
  await expert(`document.getElementById('expertCode').value='${admin('wbRoster[0].loginCode')}';wbExpertLogin({querySelector:()=>({})})`);
    expert(`assert.equal(wbCurrentBatch(),undefined);assert.match(document.getElementById('pageHeader').innerHTML,/我的评审题目/);`);
    await expert('wbStartReview()');
  expert(`const body=()=>document.getElementById('pageBody').innerHTML,header=()=>document.getElementById('pageHeader').innerHTML;
    assert.equal(header(),'');
    assert.match(document.getElementById('topBreadcrumb').innerHTML,/wb-login-brand.*m3-logo.*专家评审/s);
    const bar=()=>document.getElementById('topBreadcrumb').innerHTML;
    assert.doesNotMatch(bar(),/wbSubmitReviews|wbQuestionPager|wbMyTasks/);assert.match(body(),/>提交</);
    assert.equal((body().match(/id="wbSubmitReviews"/g)||[]).length,1);
    assert.match(body(),/wb-expert-work.*wb-business-materials.*wb-expert-rail.*wb-question-info.*wbSubmitReviews.*wb-business-form.*wbQuestionPager/s);
    assert.doesNotMatch(body(),/m3-card|wb-material-label|wbQueueToggle|wbSamplePicker|wbContinueReview|wb-expert-nav|wbReviewBadge|wbQueueSummary|wbSessionHint/);
    const pageAt=(n,total)=>{assert.ok(body().includes('value="'+n+'" style="--digits:'));assert.ok(body().includes('>/ '+total+'<'))};
    pageAt(1,3);
    assert.match(body(),/wb-review-footer.*未完成.*wbQuestionPager/s);
    assert.doesNotMatch(body(),/>(上一题|下一题)</);
    assert.match(body(),/wbPrevQuestion[^>]*disabled/);
    assert.doesNotMatch(body(),/提交本题|wb-expert-progress|返回列表/);`);
  await expert("wbJumpQuestion({value:'2',blur(){}})");
  await expert(`pageAt(2,3);wbRubricSet('accuracy',0);
    assert.equal(document.getElementById('wbCompletedCount').textContent,'1');assert.equal(document.getElementById('wbSubmitReviews').disabled,false);
    wbConfirmReviews();assert.match(document.getElementById('sheetBody').innerHTML,/1 道题.*无法修改/s);
    assert.doesNotMatch(document.getElementById('sheetBody').innerHTML,/核对|修改第|wbPickInbox|错误|<ul>/);
    UI.closeSheet();assert.equal(wbReviewQueue().length,3);
    wbBusinessMove(1)`);
  await expert(`assert.match(body(),/wbNextQuestion[^>]*disabled/);assert.equal(body().split('id="wbNextQuestion"').length,2);
    assert.match(body(),/未完成/);
    wbBusinessMove(-1)`);
  await expert(`assert.equal(view.businessForm.ratings.accuracy.value,0);assert.match(body(),/wbReviewLabel[^>]*>已完成</);submitReady()`);
  await expert(`assert.equal(wbExpert,null);assert.equal(wbReviewQueue().length,2);
    assert.equal((body().match(/>详情</g)||[]).length,3);
    assert.equal((body().match(/disabled onclick="">详情</g)||[]).length,2);
    wbPickInbox(0)`);
  await expert(`pageAt(1,2);wbBusinessMove(1)`);
  await expert(`assert.equal(wbInboxIndex(),2);pageAt(2,2);wbMyTasks()`);
  await expert("wbEnterJob('PROGRESS',wbInboxRows[1].key)");
  await expert(`assert.match(document.getElementById('topBreadcrumb').innerHTML,/wb-login-brand.*m3-logo.*wbMyTasks.*评审列表.*评审详情/s);
    assert.equal(header(),'');assert.doesNotMatch(body()+bar(),/提交评审|wbQuestionPager/);
    assert.match(body(),/评测对话.*我的评分.*提交时间.*总分.*0[.]00.*错误/s);
    assert.doesNotMatch(body(),/wb-expert-work|wbSamplePicker|wb-business-form|上一题|下一题|提交本题|<input|裁判评分/);
    assert.equal(view.businessForm,null);wbRubricSet('accuracy',1);wbPickInbox(0)`);
  expert(`assert.equal(wbInboxIndex(),1);assert.equal(wbSubmissionRows().length,0);assert.equal(wbProgressPercent(999,1000),99)`);
});

test('账户入口共用一套结构，仅展示当前身份和对应操作，退出后清除姓名',()=>{
  const admin=boot(),expert=boot('#expert');
  const account="document.getElementById('account').innerHTML";
  const markup=admin(account);
  assert.match(markup,/>管理员<.*退出登录/s);
  assert.doesNotMatch(markup,/陈泽|本地用户|本地工作空间|工作区设置/);
  assert.equal(expert(account),'');
  expert("wbExpertHeader('A <测试>')");
  const signedIn=expert(account);
  assert.match(signedIn,/>A &lt;测试&gt;<.*退出登录/s);
  assert.doesNotMatch(signedIn,/工作区设置|管理员|<测试>/);
  for(const html of [markup,signedIn]){
    assert.equal((html.match(/class="acct-item"/g)||[]).length,1);
    assert.match(html,/aria-expanded="false" aria-controls="accountMenu"/);
  }
  expert("wbExpertExit()");
  assert.equal(expert(account),'');
});

test('首次打开默认专家登录，管理员演示需两个非空字段，退出后回到登录页且保留数据',()=>{
  store.clear();
  const admin=boot('#reviews',false);
  admin(`const page=()=>document.getElementById('pageBody').innerHTML;
    assert.match(page(),/专家登录.*管理员登录.*个人登录码/s);
    assert.doesNotMatch(page(),/adminPassword/);
    wbChooseAdmin();assert.match(page(),/adminAccount.*adminPassword.*type="password"/s);
    assert.doesNotMatch(page(),/expertCode/);
    const account=document.getElementById('adminAccount'),pwd=document.getElementById('adminPassword'),form={reset(){pwd.value=account.value=''}};
    account.value='demo-example';pwd.value='  ';wbAdminLogin(form);assert.ok(wbExpertMode);
    pwd.value='test-placeholder';wbAdminLogin(form);
    assert(!wbExpertMode);assert.equal(view.module,'reviews');assert.equal(pwd.value,'');
    assert.equal(sessionStorage.getItem(WB_ADMIN_SESSION),'1');
    assert(!JSON.stringify(state).includes('test-placeholder'));`);
  const before=Array.from(store);
  admin(`window.removeEventListener=()=>{};location.reload=()=>location.reloaded=true;
    globalThis.history={replaceState:(_,title,hash)=>location.hash=hash};
    globalThis.toggleAccountMenu=()=>{};
    wbWriting=true;wbAccountAction();assert(!location.reloaded);
    wbWriting=false;wbAccountAction();assert(location.reloaded);assert.equal(location.hash,'#expert');
    assert(!sessionStorage.getItem(WB_ADMIN_SESSION))`);
  const out=boot('#expert',false);
  assert.match(out("document.getElementById('pageBody').innerHTML"),/专家登录.*个人登录码/s);
  assert.equal(out("document.getElementById('account').innerHTML"),'');
  assert.deepEqual(Array.from(store),before);
  assert.equal(boot('#runs')('state.runs.length'),admin('state.runs.length'));
});
test('刷新专家页重新核验身份，恢复列表并丢弃未交评分，主动退出后保持登出',async()=>{
  store.clear();
  const admin=boot(),tab=new Map();
  const code=admin(`const person=wbRoster[0],run=wbRun('SIM-THREE-BENCH-24');
    wbLocalDispatch('create',{items:[{id:'RELOAD',profileId:person.id,runId:run.id,keys:[run.tasks[0].taskKey],version:0}]});
    person.loginCode`);
  const first=boot('#expert',false,tab);
  await first(`document.getElementById('expertCode').value='${code}';wbExpertLogin({querySelector:()=>({})})`);
  await first('wbStartReview()');
  first(`wbRubricSet('accuracy',1);assert.ok(wbBusinessDirty());confirm=()=>false;wbExpertExit()`);
  const reload=boot('#expert',false,tab);
  await new Promise(resolve=>setImmediate(resolve));
  reload(`assert.equal(wbInboxRows.length,1);assert.ok(wbLoginCode);assert.ok(!wbExpert);
    assert.equal(wbBusinessDirty(),false);assert.equal(wbSubmissionRows().length,0);
    assert.match(document.getElementById('pageHeader').innerHTML,/当前共<b>1/);`);
  assert.equal(boot('#expert',false)('wbLoginCode'),'');
  await reload('window.pageshow({persisted:true})');
  reload(`assert.equal(wbInboxRows.length,1);wbExpertExit();assert.ok(!sessionStorage.getItem(WB_EXPERT_SESSION))`);
  assert.match(boot('#expert',false,tab)("document.getElementById('pageBody').innerHTML"),/个人登录码/);
});

test('恢复登录时断网可重试，重置登录码后清除会话',async()=>{
  store.clear();
  const admin=boot(),tab=new Map(),expert=boot('#expert',false,tab);
  const code=admin("const p=wbRoster[0];p.loginCode");
  await expert(`document.getElementById('expertCode').value='${code}';wbExpertLogin({querySelector:()=>({})})`);
  await expert(`const request=wbDispatchRequest;wbDispatchRequest=async()=>{throw Error('offline')};wbRestoreExpert()`);
  await expert(`assert.match(document.getElementById('pageBody').innerHTML,/重试.*退出登录/s);
    assert.ok(sessionStorage.getItem(WB_EXPERT_SESSION));wbDispatchRequest=request;wbRestoreExpert()`);
  expert(`assert.ok(wbLoginCode)`);
  admin('wbLocalProfile(p,true)');
  const reload=boot('#expert',false,tab);
  await new Promise(resolve=>setImmediate(resolve));
  reload(`assert.equal(wbLoginCode,'');assert.ok(!sessionStorage.getItem(WB_EXPERT_SESSION));
    assert.match(document.getElementById('pageBody').innerHTML,/登录码无效/);`);
});

test('默认入口不接受无效登录码，切换登录方式时丢弃旧请求',async()=>{
  const app=boot('',false);
  await app(`document.getElementById('expertCode').value='invalid';wbExpertLogin({querySelector:()=>({})})`);
  app(`assert.match(document.getElementById('wbLoginMessage').textContent,/无效/);assert.equal(wbLoginCode,'');
    let resolve;wbDispatchRequest=()=>new Promise(done=>resolve=done);
    const pending=wbExpertLogin({querySelector:()=>({})});wbChooseAdmin();resolve({jobs:[]});`);
  await app('pending');
  app(`assert.equal(wbLoginCode,'');assert.match(document.getElementById('pageBody').innerHTML,/adminPassword/);`);
});

test('同题多人跨页时每份评审只展示一次，两页保留一致的分项列',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),keys=r.tasks.slice(0,9).map(t=>t.taskKey);
    wbDispatches=wbRoster.slice(0,3).map((p,i)=>({id:'MULTI'+i,runId:r.id,profileId:p.id,keys,reviews:{}}));
    navTo('reviews');wbReviewTab('questions');
    const page=()=>document.getElementById('pageBody').innerHTML;
    const body=html=>html.split('<tbody>')[1].split('</tbody>')[0].split('<tr>').slice(1);
    const first=page(),a=body(first);
    assert.match(first,/共 27 条/);assert.equal(a.length,20);
    wbReviewPage(2);
    const second=page(),b=body(second);
    assert.equal(b.length,7);
    assert.equal(first.split('<tbody>')[0],second.split('<tbody>')[0]);
    assert.match(first,/答案正确性.*全面性/s);
    const shared=[a[18],a[19],b[0]];
    assert.ok(shared.every(row=>row.includes(r.tasks[6].taskId)));
    for(const p of wbRoster.slice(0,3))assert.equal(shared.filter(row=>row.includes(p.id)).length,1);
    wbUpdateList('detailExpert',wbRoster[0].id);
    assert.equal(view.questionPage,1);
    assert.equal(body(page()).length,9);
    assert.ok(body(page()).every(row=>row.includes(wbRoster[0].id)));
  `);
});

test('两项任务复用同一题目键时独立展示个人分数，按评分记录分页',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0],key=r.tasks[0].taskKey;
    const copy={...wbCloneData(r.original),name:'同题第二轮',id:'REPEAT'};
    state.runs.push(copy);wbEnsureLedger(state,copy);
    const job={id:'FIRST',profileId:p.id,runId:r.id,keys:r.tasks.map(t=>t.taskKey),reviews:{}};
    wbDispatches=[job,{...job,id:'SECOND',runId:copy.id,keys:[key],reviews:{[key]:{ratings:{accuracy:{value:1}}}}}];
    navTo('reviews');
    const get=()=>wbList('reviews').rows;
    assert.equal(get()[0].runs.size,2);assert.equal(get()[0].total,25);assert.equal(get()[0].done,1);
    wbRelatedQuestions(p.id);
    const same=get().filter(q=>q.key===key);
    assert.deepEqual(same.map(q=>[q.run.id,q.person.status]),[[r.id,'待评审'],[copy.id,'已提交']]);
    const table=()=>document.getElementById('pageBody').innerHTML;
    assert.match(table(),/wb-table-pager.*共 25 条.*wb-business-pager.*上一页[^>]*disabled.*1 [/] 2.*下一页.*wbReviewPage[(]2[)]/s);
    wbReviewPage(2);
    assert.match(table(),/上一页.*wbReviewPage[(]1[)].*2 [/] 2.*下一页[^>]*disabled/s);
    assert.match(document.getElementById('pageBody').innerHTML,/同题第二轮.*>100[.]00</s);
    assert.equal(view.questionPage,2);assert.equal(view.detailExpert,p.id);
    assert.match(document.getElementById('pageBody').innerHTML,/同题第二轮.*2 [/] 2/s);
  `);
});

test('全选和取消仅覆盖搜索范围内可编辑的题目与专家，不修改历史分发',()=>{
  store.clear();boot()(`
    const r=wbRun('SIM-THREE-BENCH-24'),keys=r.tasks.slice(0,2).map(t=>t.taskKey),[a,b,c]=wbRoster;
    wbDispatches=[{id:'OLD',runId:r.id,profileId:a.id,name:a.name,keys:[keys[0]],reviews:{}}];
    wbOpenRun(r.id);wbSetTaskSelection(keys);wbOpenDispatchPage();
    const p=wbPlan,all=document.getElementById('wbExpertAll');
    assert.match(document.getElementById('pageBody').innerHTML,/wbExpertAll.*全选/);
    assert.equal(document.getElementById('wbDispatchHint').textContent,'');
    const counts=()=>[0,1].map(i=>document.getElementById('wbPickedCount'+i).textContent);
    assert.deepEqual(counts(),['1 人','0 人']);
    let visible=[a,b];
    document.querySelectorAll=sel=>sel.includes('input:enabled')?visible.map(x=>({value:x.id})):[];
    wbSelectExpert(c.id,true);wbSelectExpert(a.id,true);assert.ok(all.indeterminate);
    wbSelectAllExperts(true);assert.ok(all.checked);assert.ok(!all.indeterminate);
    assert.deepEqual(p.keys.map(k=>p.matrix.get(k).size),[2,3]);
    assert.deepEqual(counts(),['3 人','3 人']);
    assert.equal(document.getElementById('wbPickedCount0').title,'已分发 1 人，本次新增 2 人');
    wbSelectAllExperts(false);assert.ok(!all.checked);assert.ok(!all.indeterminate);
    assert.ok(p.keys.every(k=>p.matrix.get(k).has(c.id)&&p.matrix.get(k).size===1));
    assert.ok(p.blocked.get(keys[0]).has(a.id));
    assert.deepEqual(counts(),['2 人','1 人']);
    p.index=0;visible=[b];wbSelectAllExperts(true);
    assert.ok(p.matrix.get(keys[0]).has(b.id));assert.ok(!p.matrix.get(keys[1]).has(b.id));
    visible=[];wbSyncSelectAll();assert.ok(all.disabled);
  `);
});

test('同名专家按编号筛选，清空筛选后恢复每题每人一行',()=>{
  store.clear();boot()(`
    const [r,t]=wbResultRuns(),[a,b]=wbRoster;a.name=b.name='同名';
    const job=(person,run,i)=>({id:person.id+run.id,runId:run.id,keys:[run.tasks[i].taskKey],profileId:person.id,reviews:{}});
    wbDispatches=[job(a,r,0),job(b,r,0),job(b,t,0)];
    navTo('reviews');wbRelatedQuestions(a.id);
    const rows=()=>wbList('reviews').rows,header=document.getElementById('pageHeader').innerHTML;
    assert.match(header,/评审专家.*全部专家.*来源任务/s);assert.ok(header.includes(a.id+' · 同名')&&header.includes(b.id+' · 同名'));
    assert.doesNotMatch(renderBusinessQueue(),/专家均分|wb-review-scope/);
    assert.equal(rows().length,1);assert.equal(rows()[0].person.id,a.id);
    wbUpdateList('detailExpert',b.id);assert.equal(rows().length,2);
    wbUpdateList('detailRun',t.id);assert.equal(rows().length,1);assert.equal(rows()[0].run.id,t.id);
    wbUpdateList('detailExpert','');wbUpdateList('detailRun','');assert.equal(rows().length,3);
    wbUpdateList('detailSearch',b.id);assert.equal(rows().length,2);
    assert.ok(rows().every(q=>q.person.id===b.id));
  `);
});

test('任务删除可取消，关联分发和结果按任务清理，刷新和旧页面保存不会恢复任务',async()=>{
  store.clear();const admin=boot(),stale=boot();
  admin(`
    const r=wbRun('SIM-THREE-BENCH-24'),other=wbResultRuns().find(t=>t.id!==r.id),p=wbRoster[0];
    const job=t=>({id:'job'+t.id,runId:t.id,keys:[t.tasks[0].taskKey],profileId:p.id,reviews:{},version:0});
    wbDispatches=wbLocalDispatch('create',{items:[job(r),job(other)]});
    save();
    let prompt='';confirm=message=>{prompt=message;return false};
    navTo('results');
  `);
  await admin('wbDeleteRun(r.id)');
  admin(`
    assert.equal(prompt,'');assert.ok(wbRun(r.id));
    navTo('runs');assert.match(document.getElementById('pageBody').innerHTML,/wbDeleteRun/);
  `);
  await admin('wbDeleteRun(r.id)');
  admin(`
    assert.match(prompt,/评测结果.*专家评审任务.*评分/);assert.doesNotMatch(prompt,/意见|备注/);assert.ok(wbRun(r.id));
    assert.equal(wbLocalDispatch('list',{}).length,2);
    assert.throws(()=>wbLocalDispatch('removeRun',{runId:r.id,versions:[]}),/重新确认/);
    confirm=()=>true;
    const write=localStorage.setItem;
    localStorage.setItem=(k,v)=>{if(k===STORE_KEY)throw Error('full');write(k,v)};
  `);
  await admin('wbDeleteRun(r.id)');
  admin(`
    assert.ok(wbRun(r.id));assert.equal(wbLocalDispatch('list',{}).length,2);localStorage.setItem=write;
  `);
  await admin('wbDeleteRun(r.id)');
  admin(`
    assert.ok(!wbRun(r.id));assert.ok(!wbResultRuns().some(x=>x.id===r.id));
    assert.ok(!state.humanBatches.some(x=>x.runId===r.id));assert.ok(state.humanBatches.some(x=>x.runId===other.id));
    assert.deepEqual(wbLocalDispatch('list',{}).map(d=>d.runId),[other.id]);
    assert.deepEqual(wbLocalDispatch('login',{code:p.loginCode}).jobs.map(j=>j.id),[job(other).id]);
    assert.throws(()=>wbLocalDispatch('create',{items:[job(r)]}),/来源任务已删除/);
  `);
  stale('assert.equal(save(),false)');
  await admin('wbDeleteRun(other.id)');
  const reload=boot();
  assert.equal(reload("!!wbRun('SIM-THREE-BENCH-24')"),false);
  assert.equal(reload('wbRuns().length'),admin('wbRuns().length'));
  assert.equal(reload('wbResultRuns().length'),3);
  assert.equal(reload("wbLocalDispatch('list',{}).length"),0);
});
test('删除自定义模型和智能体清理关联设置并保留历史，失败时回滚',()=>{
  store.clear();const admin=boot();
  admin(`
    const m=state.models.find(m=>m.custom),image=state.agentImages[0],before=wbRuns().length;
    state.benchOverrides={abc:{judgeId:m.id,name:'preserve'},def:{judgeId:'other'}};
    sessionModelKeys.set(m.id,'demo');
    const write=localStorage.setItem;localStorage.setItem=()=>{throw Error('full')};
    removeSavedModel(m.id);deleteAgentImage(image.id);
    assert.ok(modelById(m.id)&&agentImage(image.id));assert.ok(sessionModelKeys.has(m.id));
    assert.equal(state.benchOverrides.abc.judgeId,m.id);
    localStorage.setItem=write;removeSavedModel(m.id);deleteAgentImage(image.id);
    assert.ok(!sessionModelKeys.has(m.id)&&!modelById(m.id)&&!agentImage(image.id));
    assert.deepEqual(state.benchOverrides,{abc:{name:'preserve'},def:{judgeId:'other'}});
    assert.equal(wbRuns().length,before);
  `);
  const reload=boot();assert.equal(reload('state.agentImages.length'),5);assert(reload('state.agentImages.every(a=>a.builtin)'));
  assert.equal(reload('state.models.filter(x=>x.custom).length'),admin('state.models.filter(x=>x.custom).length'));
});

test('创建时间由平台生成，编辑和重置不覆盖，空对象仍有兜底',()=>{
 store.clear();boot()(`
  const p=wbLocalProfile({id:'EX-NEW',org:'',name:'新建',version:0,createdAt:'fake'})[0];
  assert(Number.isFinite(Date.parse(p.createdAt)));
  assert.equal(wbLocalProfile({...p,name:'改名',createdAt:'fake'},true)[0].createdAt,p.createdAt);
  assert.equal(wbProfileCreated({}),'—');
 `);
});

test('旧专家档案补录时间，只复制当前启用专家的登录码',async()=>{
 store.clear();const run=boot();
 await run(`(async()=>{
   const roster=wbLocalRoster();delete roster[0].createdAt;delete roster[1].createdAt;
   roster[1].id='EX-OLDER';roster[1].enabled=false;localStorage.setItem(WB_ROSTER_KEY,JSON.stringify(roster));
   wbRoster=wbLocalRoster();const original=wbRoster[0],later=wbRoster[1];
   assert.equal(original.createdAt,WB_ROSTER_SEED[0].createdAt);
   assert(later.createdAt&&wbLocalRoster()[1].createdAt===later.createdAt);
   const html=wbRenderList(wbList('directory'));
   assert(html.includes(original.loginCode)&&!html.includes(later.loginCode));
   let copied;wbWriteClipboard=async text=>{copied=text;return true};
   await wbCopyId({querySelector:()=>({textContent:original.loginCode})},'登录码');
   assert.equal(copied,original.loginCode);
 })()`);
});

test('专家按收件顺序跨分发与任务切题，同键的材料、评分、版本和完成比例互不串用',async()=>{
  store.clear();const admin=boot();
  admin(`
    const r=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0],copy={...wbCloneData(r.original),id:'REPEAT',name:'同题第二轮'};
    copy.tasks[0].finalAnswer='第二轮独立回答';
    state.runs.push(copy);wbEnsureLedger(state,copy);assert.ok(save());
    const job=(id,run,...indexes)=>({id,runId:run.id,profileId:p.id,keys:indexes.map(i=>run.tasks[i].taskKey),reviews:{},version:0});
    wbDispatches=wbLocalDispatch('create',{items:[job('A',r,1,0),job('B',r,2),job('C',copy,0),job('D',r,8)]});
  `);
  const expert=boot('#expert');
  await expert(`document.getElementById('expertCode').value='${admin('p.loginCode')}';wbExpertLogin({querySelector:()=>({})})`);
  await expert(`
    const body=()=>document.getElementById('pageBody').innerHTML,canvas=document.getElementById('pageCanvas');
    const check=(i,total)=>{
      assert.equal(wbInboxIndex(),i);assert.equal(wbExpert.id,wbInboxRows[i].job.id);
      assert.equal(view.businessCase.key,wbInboxRows[i].key);
      assert.ok(body().includes('value="'+(wbQueueIndex(wbReviewQueue())+1)+'" style="--digits:'));
      assert.ok(body().includes('>/ '+total+'<'));
      assert.equal((body().match(/id="wbQuestionPager"/g)||[]).length,1);
      assert.equal(state.runs.length,1);assert.equal(state.runs[0].tasks.length,wbExpert.keys.length);
      assert.match(document.getElementById('topBreadcrumb').innerHTML,/>专家评审</);
    };
    assert.match(body(),/来源任务.*状态.*创建时间.*完成时间/s);
    assert.doesNotMatch(body(),/分发时间|未评审|已评审/);
    assert.match(document.getElementById('pageHeader').innerHTML,/待评审.*已提交/s);
    assert.equal(wbInboxRows[1].key,wbInboxRows[3].key);
    canvas.scrollTop=161;
    wbStartReview()
  `);
  await expert("check(0,5);wbBusinessMove(1)");
  await expert("check(1,5);wbRubricSet('accuracy',0);wbPickInbox(3)");
  await expert("check(3,5);assert.match(body(),/第二轮独立回答/);assert.deepEqual(view.businessForm.ratings,{});wbPickInbox(1)");
  await expert("check(1,5);assert.equal(view.businessForm.ratings.accuracy.value,0);submitReady()");
  await expert("assert.equal(wbReviewQueue().length,4);wbPickInbox(1)");
  await expert("check(2,4);assert.equal(wbExpert.version,0);wbBusinessMove(-1)");
  await expert("check(0,4);assert.equal(wbExpert.version,1);wbPickInbox(2)");
  await expert(`check(3,4);assert.match(body(),/第二轮独立回答/);wbRubricSet('accuracy',1);wbBusinessMove(1)`);
  await expert(`check(4,4);assert.equal(wbRubric(wbCurrentBatch(),view.businessCase.key).id,'sim-deepresearch_bench');wbPickInbox(1)`);
  await expert(`check(2,4);wbRubricSet('accuracy',1);submitReady()`);
  admin(`const jobs=wbLocalDispatch('list'),key=r.tasks[0].taskKey;
    assert.equal(jobs[0].reviews[key].ratings.accuracy.value,0);assert.equal(jobs[0].version,1);
    assert.equal(jobs[2].reviews[key].ratings.accuracy.value,1);assert.equal(jobs[2].version,1);
    wbDispatches=wbLocalDispatch('toggle',{id:'D',disabled:true})`);
  await expert("wbPickInbox(0)");
  await expert(`check(0,2);let message='';UI.snackbar=m=>message=m;wbBusinessMove(1)`);
  await expert(`check(0,2);assert.match(message,/停用/);
    assert.equal(canvas.inert,false);wbMyTasks()`);
  expert(`assert.equal(wbInboxRows.length,4);assert.equal(canvas.scrollTop,161);
    assert.equal((body().match(/>详情</g)||[]).length,4);assert.doesNotMatch(body(),/>评审</);assert.equal((body().match(/wbEnterJob/g)||[]).length,3);
    wbFilterInbox('status','reviewed');assert.equal((body().match(/>已提交</g)||[]).length,3);assert.doesNotMatch(body(),/>待评审</);
    wbFilterInbox('status','pending');assert.equal((body().match(/>待评审</g)||[]).length,1);assert.doesNotMatch(body(),/>已提交</);
    assert.doesNotMatch(body(),/wbEnterJob|>评审</);
    assert.match(body(),/>操作<.*disabled onclick="">详情</s);
    wbFilterInbox('status','reviewed')`);
  await expert("wbStartReview()");
  await expert("check(0,1);wbRubricSet('accuracy',1);submitReady()");
  await expert(`assert.equal(wbReviewQueue().length,0);assert.equal(wbInboxIndex(),-1);
    assert.equal((body().match(/>详情</g)||[]).length,4);assert.equal(wbInboxFilter.status,'reviewed');
    assert.match(document.getElementById('pageHeader').innerHTML,/disabled onclick="wbStartReview[(][)]".*已累计完成.*<b>4<[/]b>题/s);
    wbStartReview()`);
  expert("assert.equal(wbExpert,null)");
});

test('工作台内跨任务切题，提交已填完整的题目，保留未完成评分直到离开',async()=>{
  store.clear();
  const admin=boot();
  admin(`const r=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0],copy={...wbCloneData(r.original),id:'DRAFT2',name:'第二轮'};
    state.runs.push(copy);wbEnsureLedger(state,copy);assert.ok(save());
    const job=(id,run,...indexes)=>({id,runId:run.id,profileId:p.id,keys:indexes.map(i=>run.tasks[i].taskKey),reviews:{},version:0});
    wbDispatches=wbLocalDispatch('create',{items:[job('A',r,0,1,8),job('B',copy,0)]});`);
  const login=async()=>{
    const expert=boot('#expert');
    await expert(`document.getElementById('expertCode').value='${admin('p.loginCode')}';wbExpertLogin({querySelector:()=>({})})`);
    return expert;
  };
  const expert=await login();
  await expert("wbPickInbox(0)");
  await expert("wbRubricSet('accuracy',1);wbRubricSet('accuracy',0);wbBusinessMove(1)");
  await expert("assert.equal(wbInboxIndex(),1);wbRubricSet('accuracy',1);wbPickInbox(2)");
  await expert("const dims=wbRubric(wbCurrentBatch(),view.businessCase.key).dimensions;wbRubricSet(dims[0].id,33);wbPickInbox(3)");
  expert("wbRubricSet('accuracy',1)");
  admin("assert.ok(wbLocalDispatch('list').every(d=>!Object.keys(d.reviews).length))");
  expert(`assert.deepEqual(wbInboxRows.map(wbInboxStatus),['ready','ready','pending','ready']);
    assert.equal(wbReviewQueue().length,4);assert.equal(wbSubmissionRows().length,3);
    wbConfirmReviews();assert.match(document.getElementById('sheetBody').innerHTML,/3 道题.*未填完.*留在工作台/s);
    UI.closeSheet()`);
  admin("assert.ok(wbLocalDispatch('list').every(d=>!d.version))");
  await expert(`let msg='';UI.snackbar=m=>msg=m;
    const q=wbInboxRows[3],valid=q.edit;q.edit={ready:true,review:{ratings:{}}};
    submitReady()`);
  admin("assert.ok(wbLocalDispatch('list').every(d=>!d.version))");
  await expert(`assert.match(msg,/完整填写/);q.edit=valid;submitReady()`);
  expert(`assert.equal(wbInboxRows.filter(q=>q.done).length,3);
    assert.deepEqual(wbInboxRows.map(wbInboxStatus),['reviewed','reviewed','pending','reviewed']);
    assert.equal(q.edit,undefined);assert.match(document.getElementById('pageBody').innerHTML,/disabled onclick="wbConfirmReviews.*>提交</s);
    assert.equal(wbInboxIndex(),2);assert.equal(Object.values(view.businessForm.ratings)[0].value,33);
    assert.ok(wbBusinessDirty());assert.equal(wbReviewQueue().length,1);`);
  await expert("wbMyTasks()");
  await expert("wbPickInbox(0)");
  expert("assert.deepEqual(view.businessForm.ratings,{});assert.ok(!wbBusinessDirty())");
  await expert("wbMyTasks()");
  await expert("wbEnterJob('A',wbInboxRows[0].key)");
  expert("assert.equal(view.businessForm,null);assert.match(renderBusinessWorkspace(),/我的评分.*错误/s)");
  admin(`const jobs=wbLocalDispatch('list'),key=jobs[0].keys[0];
    assert.equal(jobs[0].reviews[key].ratings.accuracy.value,0);assert.equal(jobs[1].reviews[key].ratings.accuracy.value,1);
    const entry={id:'A',key,review:{ratings:{accuracy:{value:1}}},version:2};
    assert.throws(()=>wbLocalDispatch('submit',{code:p.loginCode,...entry}),/不能修改/);
    assert.throws(()=>wbLocalDispatch('submitMany',{code:p.loginCode,entries:[entry]}),/不能修改/)`);
});

test('窗口间不共享未提交评分，正式提交后拒绝其他窗口覆盖',async()=>{
  store.clear();
  const admin=boot();
  admin(`const run=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0];
    wbLocalDispatch('create',{items:[{id:'CONCURRENT',profileId:p.id,runId:run.id,keys:run.tasks.slice(0,2).map(t=>t.taskKey),version:0}]})`);
  const a=boot('#expert'),b=boot('#expert');
  for(const tab of [a,b]){
    await tab(`document.getElementById('expertCode').value='${admin('p.loginCode')}';wbExpertLogin({querySelector:()=>({})})`);
    await tab("wbPickInbox(0)");
  }
  a("wbRubricSet('accuracy',1);assert.ok(wbBusinessDirty());assert.equal(wbSubmissionRows().length,1)");
  b("assert.equal(wbBusinessDirty(),false);assert.equal(wbSubmissionRows().length,0);wbRubricSet('accuracy',0)");
  a("assert.equal(wbSubmissionRows()[0].edit.review.ratings.accuracy.value,1)");
  await b("submitReady()");
  await a("let msg='';UI.snackbar=m=>msg=m;submitReady()");
  a("assert.match(msg,/其他窗口提交/);assert.equal(wbInboxRows.filter(q=>q.done).length,1);assert.equal(wbExpert,null)");
  admin("const saved=wbLocalDispatch('list')[0];assert.equal(saved.version,1);assert.equal(saved.reviews[saved.keys[0]].ratings.accuracy.value,0)");
});

test('首页问候保留已有的专家称呼，缺少姓名时使用通用称呼',()=>{
  boot('#expert')(`
    const greet=name=>{wbShowInbox({name,jobs:[]});return document.getElementById('pageHeader').innerHTML};
    assert.match(greet(' 林专家 '),/>您好，林专家</);
    assert.match(greet(''),/>您好，专家</);
    assert.match(greet('王<明>'),/>您好，王&lt;明&gt;专家</);
  `);
});

test('专家首页分开显示待评审和已累计完成，点击查看重置筛选，切换页签保留筛选',()=>{
  boot('#expert')(`
    const header=()=>document.getElementById('pageHeader').innerHTML;
    const body=()=>document.getElementById('pageBody').innerHTML;
    const tabs=()=>document.getElementById('wbInboxTabs').innerHTML;
    const show=questions=>wbShowInbox({name:'周明哲',jobs:[{id:'A',title:'评测',questions}]});
    show([]);
    assert.match(header(),/暂无评审安排.*disabled onclick="wbStartReview[(][)]".*刷新/s);
    assert.match(header(),/已累计完成.*disabled onclick="wbViewSubmitted[(][)]"><span>查看<[/]span>.*<b>0<[/]b>题.*暂无提交记录.*全部（0）/s);
    assert.doesNotMatch(header(),/NaN|0 [/] 0|progressbar/);
    assert.match(body(),/暂无题目/);
    const questions=[true,false,false,false].map((done,i)=>({key:'q'+i,taskId:i+1,bench:i<2?'browsecomp':'deepresearch_bench',input:'问题'+i,done}));
    show(questions);
    const banner=header();
    const [start,history]=banner.split('</section>');
    assert.match(start,/<h1>您好，周明哲专家</);
    assert.match(start,/<[/]p>\\s*<button[^>]*wbStartReviews.*开始评审/s);
    assert.doesNotMatch(start,/wb-inbox-art/);
    assert.equal((body().match(/>详情</g)||[]).length,4);
    assert.equal((body().match(/disabled onclick="">详情</g)||[]).length,3);
    assert.match(start,/wb-inbox-start.*当前共<b>3<[/]b>题待评审.*开始评审/s);
    assert.doesNotMatch(start,/已提交|progressbar|wbViewSubmitted/);
    assert.match(history,/wb-inbox-history.*已累计完成.*onclick="wbViewSubmitted[(][)]"><span>查看<[/]span><svg.*<[/]svg><[/]button>.*<b>1<[/]b>题.*暂无提交时间/s);
    assert.doesNotMatch(history,/开始评审|disabled/);
    assert.match(banner,/全部（4）/);assert.doesNotMatch(banner,/待评审（|已提交（|progressbar|wb-inbox-ring|当前评审进度/);
    assert.equal((banner.match(/wbStartReview[(][)]/g)||[]).length,1);
    wbFilterInbox('bench','browsecomp');
    assert.match(tabs(),/全部（2）.*待评审（1）.*已提交（1）/s);
    wbFilterInbox('query','问题0');
    assert.match(tabs(),/全部（1）.*待评审（0）.*已提交（1）/s);
    assert.match(body(),/>详情</);
    wbFilterInbox('status','pending');
    assert.match(body(),/暂无待评审题目/);
    assert.equal(header(),banner);assert.equal(wbReviewQueue().length,3);
    wbFilterInbox('query','问题1');
    assert.match(body(),/disabled onclick="">详情</);
    assert.doesNotMatch(body(),/wbEnterJob/);
    wbFilterInbox('status','reviewed');
    assert.equal(wbInboxFilter.query,'问题1');assert.equal(wbInboxFilter.bench,'browsecomp');
    assert.match(body(),/暂无已提交题目/);
    wbFilterInbox('status','pending');
    document.getElementById('pageCanvas').scrollTop=120;
    wbViewSubmitted();
    assert.equal(document.getElementById('pageCanvas').scrollTop,0);
    assert.equal(wbInboxFilter.status,'reviewed');
    assert.match(header(),/全部（4）/);
    assert.equal((body().match(/>详情</g)||[]).length,1);
    assert.ok(!wbInboxFilter.query&&!wbInboxFilter.bench);
    assert.match(body(),/问题0.*>详情</s);
    assert.doesNotMatch(body(),/问题1|问题2|问题3/);
    wbInboxFilter={};
    show(questions.map(q=>({...q,done:true})));
    assert.match(header(),/当前评审已全部完成.*disabled onclick="wbStartReview[(][)]".*已累计完成.*<b>4<[/]b>题/s);
    assert.equal((body().match(/>详情</g)||[]).length,4);
  `);
});

test('累计数只含正式提交，最近提交取跨任务最新有效时间并按本地日期展示',()=>{
  boot('#expert')(`
    const now=new Date(2026,0,1,15,0);
    assert.equal(wbSubmissionTime(new Date(2026,0,1,8,9),now),'今天 08:09');
    assert.equal(wbSubmissionTime(new Date(2025,11,31,23,59),now),'昨天 23:59');
    assert.equal(wbSubmissionTime(new Date(2025,11,30,9,1),now),'2025 年 12 月 30 日');
    assert.equal(wbSubmissionTime(now,new Date(2026,2,7)),'1 月 1 日 15:00');
    const job=(id,done,updatedAt)=>({id,questions:[{key:'q',taskId:id,done,updatedAt}]});
    const jobs=[job('A',true,'2026-01-01T05:33:00Z'),job('B',true,'2026-01-01T10:00:00+08:00'),
      job('C',true,'unknown'),job('D',false,'2026-01-01T07:00:00Z')];
    wbShowInbox({name:'周明哲',jobs});
    const cards=wbInboxCards();
    assert.match(cards,/当前共<b>1<[/]b>题待评审.*<b>3<[/]b>题.*最近提交.*datetime="2026-01-01T05:33:00.000Z"/s);
    const history=cards.split('wb-inbox-history')[1];
    wbShowInbox({name:'周明哲',jobs:[job('E',false),...jobs]});
    assert.equal(wbInboxCards().split('wb-inbox-history')[1],history);
  `);
});

test('新增分发自动更新首页，已提交数保持不变，工作台切题范围保持稳定',async()=>{
  store.clear();
  const admin=boot();
  const code=admin(`const run=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0];
    const assign=(id,...indexes)=>wbLocalDispatch('create',{items:[{id,profileId:p.id,runId:run.id,keys:indexes.map(i=>run.tasks[i].taskKey),version:0}]});
    p.loginCode`);
  const expert=boot('#expert');
  await expert(`const messages=[],header=()=>document.getElementById('pageHeader').innerHTML;
    const sync=()=>window.storage({key:WB_DISPATCH_STORE});
    UI.snackbar=m=>messages.push(m);
    document.getElementById('expertCode').value='${code}';wbExpertLogin({querySelector:()=>({})})`);
  expert("assert.match(header(),/暂无评审安排/);assert.equal(messages.length,0)");
  admin("assign('A',0)");
  await expert('sync()');
  await expert(`assert.deepEqual(messages,['新收到 1 道评审题']);
    assert.match(header(),/当前共<b>1<[/]b>题待评审/);wbStartReview()`);
  await expert("wbRubricSet('accuracy',1);submitReady()");
  expert(`assert.match(header(),/当前评审已全部完成.*已累计完成.*<b>1<[/]b>题.*最近提交/s);
    wbFilterInbox('status','reviewed');wbFilterInbox('query','综合评测');
    document.getElementById('pageCanvas').scrollTop=56;`);
  admin("assign('B',1,2,3)");
  await expert('sync()');
  await expert(`assert.match(header(),/当前共<b>3<[/]b>题待评审.*已累计完成.*<b>1<[/]b>题/s);
    assert.equal(messages.at(-1),'新收到 3 道评审题');
    assert.equal(wbInboxFilter.status,'reviewed');assert.equal(wbInboxFilter.query,'综合评测');
    assert.equal(document.getElementById('pageCanvas').scrollTop,56);
    assert.equal(wbReviewQueue().length,3);window.focus()`);
  await expert(`assert.equal(messages.filter(m=>m.includes('新收到')).length,2);wbStartReview()`);
  expert("wbRubricSet('accuracy',0)");
  admin("assign('C',4,5)");
  await expert('sync()');
  await expert(`assert.equal(wbReviewQueue().length,3);assert.equal(view.businessForm.ratings.accuracy.value,0);
    submitReady()`);
  expert(`assert.equal(wbExpert,null);assert.equal(wbReviewQueue().length,4);
    assert.match(header(),/当前共<b>4<[/]b>题待评审.*已累计完成.*<b>2<[/]b>题/s);
    assert.equal(messages.at(-1),'新收到 2 道评审题')`);
  admin("wbLocalDispatch('toggle',{id:'C',disabled:true})");
  await expert("sync()");
  expert(`assert.match(header(),/当前共<b>2<[/]b>题待评审.*已累计完成.*<b>2<[/]b>题/s);
    assert.equal(messages.filter(m=>m.includes('新收到')).length,3)`);
});

test('专家退出登录后丢弃延迟到达的首页同步结果',async()=>{
  const expert=boot('#expert');
  await expert(`wbLoginCode='TEST';wbShowInbox({name:'林',jobs:[]});
    let resolve;wbDispatchRequest=()=>new Promise(done=>resolve=done);
    const pending=wbRefreshInbox();wbExpertExit();resolve({name:'旧用户',jobs:[]});pending`);
  expert(`assert.equal(wbInboxName,'');assert.equal(document.getElementById('pageHeader').innerHTML,'');
    assert.match(document.getElementById('pageBody').innerHTML,/个人登录码/)`);
});

test('首页开始评审先刷新全部分发，跳过其他窗口已交的首题，全部交完后禁用入口',async()=>{
  store.clear();
  const admin=boot();
  const code=admin(`const run=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0];
    wbLocalDispatch('create',{items:[{id:'RELOAD',profileId:p.id,runId:run.id,keys:run.tasks.slice(0,2).map(t=>t.taskKey),version:0}]});
    p.loginCode`);
  const a=boot('#expert'),b=boot('#expert');
  for(const tab of [a,b])await tab(`document.getElementById('expertCode').value='${code}';wbExpertLogin({querySelector:()=>({})})`);
  await a('wbStartReview()');
  await a("wbRubricSet('accuracy',1);submitReady()");
  await b(`assert.equal(wbReviewQueue().length,2);wbFilterInbox('status','reviewed');wbStartReview()`);
  await b(`assert.equal(wbInboxIndex(),1);assert.equal(wbReviewQueue().length,1);
    assert.match(document.getElementById('pageBody').innerHTML,/wbQuestionPager.*value="1".*wbPageTotal.*[/] 1</s);wbRubricSet('accuracy',0);submitReady()`);
  await a('wbStartReview()');
  a(`assert.equal(wbExpert,null);assert.equal(wbReviewQueue().length,0);
    assert.match(document.getElementById('pageHeader').innerHTML,/disabled onclick="wbStartReview[(][)]".*已累计完成.*<b>2<[/]b>题/s);
    assert.equal((document.getElementById('pageBody').innerHTML.match(/>详情</g)||[]).length,2)`);
});

test('另一窗口已提交的题目不再通过上下题打开，列表刷新后只能查看详情',async()=>{
  store.clear();
  const admin=boot();
  admin(`const run=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0];
    wbLocalDispatch('create',{items:[{id:'TWO',profileId:p.id,runId:run.id,keys:run.tasks.slice(0,2).map(t=>t.taskKey),version:0}]})`);
  const a=boot('#expert'),b=boot('#expert');
  for(const tab of [a,b])await tab(`document.getElementById('expertCode').value='${admin('p.loginCode')}';wbExpertLogin({querySelector:()=>({})})`);
  await a("wbPickInbox(0)");
  await b("wbPickInbox(1)");
  await b("wbRubricSet('accuracy',1);submitReady()");
  await a("wbBusinessMove(1)");
  a(`assert.equal(wbExpert,null);assert.equal(wbReviewQueue().length,1);
    assert.match(document.getElementById('pageBody').innerHTML,/>详情</);
    assert.equal(wbInboxRows[1].done,true)`);
  await a("wbEnterJob('TWO',wbInboxRows[1].key)");
  a(`assert.match(document.getElementById('topBreadcrumb').innerHTML,/评审详情/);
    assert.match(document.getElementById('pageBody').innerHTML,/100[.]00.*正确/s);
    assert.equal(view.businessForm,null)`);
});

test('工作台评分只留在内存，返回或退出前提示全部已改题数，离开后不恢复',async()=>{
  store.clear();
  const admin=boot();
  const code=admin(`const run=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0],keys=[0,8,1].map(i=>run.tasks[i].taskKey);
    wbLocalDispatch('create',{items:[{id:'SESSION',profileId:p.id,runId:run.id,keys,version:0}]});
    localStorage.setItem(STORE_KEY+'_draft_'+JSON.stringify(['local',p.id,'SESSION',keys[0]]),'{"ready":true}');
    p.loginCode`);
  const expert=boot('#expert');
  await expert(`const login=()=>{document.getElementById('expertCode').value='${code}';return wbExpertLogin({querySelector:()=>({})})};login()`);
  assert.ok(![...store.keys()].some(k=>k.includes('_draft_')));
  const before=new Map(store);
  await expert(`const header=()=>document.getElementById('pageHeader').innerHTML;
    assert.doesNotMatch(header(),/待提交|提交评审/);assert.equal(wbCanSubmitReviews(),false);
    let warnings=[];confirm=m=>{warnings.push(m);return false};
    wbPickInbox(0)`);
  await expert("wbRubricSet('accuracy',0);wbPickInbox(1)");
  await expert("const dims=wbRubric(wbCurrentBatch(),view.businessCase.key).dimensions;wbRubricSet(dims[0].id,0);wbPickInbox(2)");
  expert(`assert.equal(warnings.length,0);assert.equal(wbSubmissionRows().length,1);
    assert.ok(wbBusinessDirty());const leave={preventDefault(){this.prevented=true}};
    window.beforeunload(leave);assert.ok(leave.prevented);`);
  assert.deepEqual(store,before);
  await expert('wbMyTasks()');
  await expert(`assert.equal(wbInboxIndex(),2);assert.match(warnings[0],/2 道题.*清空/);wbPickInbox(0)`);
  await expert(`assert.equal(view.businessForm.ratings.accuracy.value,0);confirm=()=>true;wbMyTasks()`);
  await expert(`assert.doesNotMatch(header(),/待提交|提交评审/);assert.equal(wbBusinessDirty(),false);
    assert.ok(wbInboxRows.every(q=>!q.edit&&!q.updatedAt));wbPickInbox(0)`);
  expert(`assert.deepEqual(view.businessForm.ratings,{});wbRubricSet('accuracy',1);
    confirm=()=>false;wbExpertExit();assert.equal(wbInboxIndex(),0);
    confirm=()=>true;wbExpertExit();assert.equal(wbInboxRows.length,0);assert.equal(view.businessForm,null)`);
  await expert('login()');await expert('wbPickInbox(0)');
  expert(`assert.deepEqual(view.businessForm.ratings,{});wbRubricSet('accuracy',0);
    window.pageshow({persisted:true});assert.equal(wbBusinessDirty(),false);assert.equal(view.businessForm,null)`);
  assert.deepEqual(store,before);
});

test('部分评分题保持打开，可在同一分发内分两次提交且不覆盖零分',async()=>{
  store.clear();
  const admin=boot();
  const code=admin(`const run=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0],keys=[0,8].map(i=>run.tasks[i].taskKey);
    wbLocalDispatch('create',{items:[{id:'PART',profileId:p.id,runId:run.id,keys,version:0}]});p.loginCode`);
  const expert=boot('#expert');
  await expert(`document.getElementById('expertCode').value='${code}';wbExpertLogin({querySelector:()=>({})})`);
  await expert('wbPickInbox(0)');
  await expert("wbRubricSet('accuracy',0);wbPickInbox(1)");
  await expert(`const dims=wbRubric(wbCurrentBatch(),view.businessCase.key).dimensions;
    const status=()=>document.getElementById('wbReviewLabel').textContent;
    wbRubricSet(dims[0].id,31);assert.equal(status(),'未完成');submitReady()`);
  await expert(`assert.equal(wbReviewQueue().length,1);assert.equal(wbInboxIndex(),1);
    assert.equal(view.businessForm.ratings[dims[0].id].value,31);
    const pager=document.getElementById('wbQuestionPager').outerHTML;
    assert.match(pager,/wbPrevQuestion[^>]*disabled/);assert.match(pager,/wbNextQuestion[^>]*disabled/);
    assert.match(pager,/value="1".*[/] 1</s);assert.doesNotMatch(pager,/wbContinueReview/);
    assert.equal(wbSubmissionRows().length,0);
    for(const d of dims.slice(1))wbRubricSet(d.id,80);
    assert.equal(status(),'已完成');
    wbRubricSet(dims[0].id,null);assert.equal(status(),'未完成');assert.equal(wbSubmissionRows().length,0);
    wbRubricSet(dims[0].id,31);assert.equal(status(),'已完成');
    submitReady()`);
  expert('assert.equal(wbExpert,null);assert.equal(wbBusinessDirty(),false);assert.equal(wbReviewQueue().length,0)');
  admin(`const job=wbLocalDispatch('list')[0];assert.equal(job.version,2);
    assert.equal(job.reviews[keys[0]].ratings.accuracy.value,0);assert.ok(job.reviews[keys[1]])`);
});


test('自动翻页只在评分填完整后触发，继续输入会延后，回看、手动跳转和确认提交不会连跳',async()=>{
  store.clear();
  const admin=boot();
  const code=admin(`const run=wbRun('SIM-THREE-BENCH-24'),p=wbRoster[0],keys=[0,8,1,2].map(i=>run.tasks[i].taskKey);
    wbLocalDispatch('create',{items:[{id:'AUTONEXT',profileId:p.id,runId:run.id,keys,version:0}]});p.loginCode`);
  const expert=boot('#expert');
  await expert(`document.getElementById('expertCode').value='${code}';wbExpertLogin({querySelector:()=>({})})`);
  await expert('wbStartReview()');
  await expert(`const pending=new Map();let seq=0;
    setTimeout=(fn,delay)=>{pending.set(++seq,{fn,delay});return seq};
    clearTimeout=id=>pending.delete(id);
    function advance(){assert.equal(pending.size,1);const [id,t]=pending.entries().next().value;pending.delete(id);return t.fn()}
    wbRubricSet('accuracy',0);advance()`);
  await expert(`assert.equal(wbInboxIndex(),1);
    const dims=wbRubric(wbCurrentBatch(),view.businessCase.key).dimensions;
    for(const d of dims.slice(1))wbRubricSet(d.id,70);
    assert.equal(pending.size,0);
    wbRubricSet(dims[0].id,1);const first=seq;
    wbRubricSet(dims[0].id,10);assert.ok(!pending.has(first));
    wbRubricSet(dims[0].id,null);assert.equal(pending.size,0);
    wbRubricSet(dims[0].id,100);advance()`);
  await expert(`assert.equal(wbInboxIndex(),2);assert.equal(wbSubmissionRows().length,2);
    wbRubricSet('accuracy',1);wbPickInbox(0)`);
  await expert(`assert.equal(pending.size,0);wbRubricSet('accuracy',1);
    assert.equal(pending.size,0);wbPickInbox(1)`);
  await expert(`wbRubricSet(dims[0].id,null);wbRubricSet(dims[0].id,90);advance()`);
  expert(`assert.equal(wbInboxIndex(),3);wbRubricSet('accuracy',1);advance();
    assert.equal(wbInboxIndex(),3);assert.equal(wbSubmissionRows().length,4);
    assert.equal(wbReviewQueue().length,4)`);
  await expert('wbPickInbox(1)');
  expert(`wbRubricSet(dims[0].id,null);wbRubricSet(dims[0].id,90);
    const scheduled=seq;assert.ok(pending.has(scheduled));wbConfirmReviews();assert.ok(!pending.has(scheduled));assert.equal(wbInboxIndex(),1)`);
  admin("assert.equal(wbLocalDispatch('list')[0].version,0)");
});
