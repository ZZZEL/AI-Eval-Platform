const vm=require('node:vm'),assert=require('node:assert/strict');
const appScripts = require('./load-app.cjs')();
const storage=new Map();
function boot(){
  const nodes=new Map(),el=id=>{
    if(!nodes.has(id))nodes.set(id,{classList:{add(){},remove(){},toggle(){},contains(){return false}},style:{},dataset:{},setAttribute(k,v){this[k]=v},querySelectorAll(){return []},focus(){}});
    return nodes.get(id);
  };
  const ctx=vm.createContext({assert,console,crypto:require('node:crypto').webcrypto,confirm:()=>true,setTimeout(){},clearTimeout(){},sessionStorage:{getItem:()=>'1'},window:{addEventListener(){}},
    document:{querySelector:()=>el('stub'),getElementById:el,body:el('body'),querySelectorAll(){return []},addEventListener(){}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
  appScripts.run(ctx);vm.runInContext("UI.snackbar=UI.closeSheet=()=>{};function saveScore(){const b=wbCurrentBatch(),q=wbSubmissionRows()[0];if(!q||wbReviewLocked())return;b.reviews[q.key]=q.edit.review;wbSyncInbox(b);wbLoadReviewForm(b,q.key);wbExpertMode=false;save();wbExpertMode=true}function openScorer(b,key){wbExpertMode=true;wbExpert={id:'job',name:'专家',runId:b.runId,keys:[key]};wbInboxRows=[{job:wbExpert,key}];wbShowBusiness(b.runId,key)}",ctx);return s=>vm.runInContext(s,ctx);
}
const run=boot();
run(`
const machine=JSON.stringify(state.runs),b=state.humanBatches[0],key=b.sampleKeys[0];
const choice={id:'category',type:'choice',label:'文字判断',options:['是','部分','否']};
const digits={id:'digits',type:'choice',label:'数字标签',options:[1,2,3]};
const scale={id:'level',type:'scale',label:'量表',step:1,max:10};
const number={id:'points',type:'number',label:'数值评分'};
const dims=[choice,digits,scale,number];
assert.equal(wbRatingValid(digits,'2'),false);assert.equal(wbRatingValid(digits,2),true);
assert.equal(wbRatingValid(choice,'其他'),false);
assert.equal(wbRatingText(digits,3),'3');assert.equal(wbRatingText(scale,3),'3 / 10');
for(const max of [5,10]){
 const d={...scale,max};assert.equal(wbRatingOptions(d).length,max);
 for(let v=1;v<=max;v++)assert.equal(wbRatingText(d,v),v+' / '+max);
 for(const v of [-1,0,1.5,'1',max+1])assert.equal(wbRatingValid(d,v),false);
}
assert.equal(wbRatingValid({...scale,step:2},3),false);
assert.equal(wbRatingValid({...scale,step:2},4),true);
for(const v of [1,55,100])assert(wbRatingValid(number,v));
for(const v of [0,-1,101,1.5,null,'80',NaN,Infinity])assert(!wbRatingValid(number,v));
assert(!wbRubricValid(number,{value:'unable',note:' '}));
assert(!wbRubricValid(number,{value:'unable',note:'无材料'}));
const old={rubrics:{k:{dimensions:[{id:'bin',type:'binary',options:['否','是']},{id:'rating',type:'scalar'}]}}};
const saved=JSON.stringify(old),upgraded=wbRubric(old,'k');
assert.equal(wbRatingText(upgraded.dimensions[0],0),'否');
assert.equal(wbRatingText(upgraded.dimensions[1],4),'4 / 5');assert.equal(JSON.stringify(old),saved);
b.rubrics[key]={version:'score-test-v1',dimensions:dims};
openScorer(b,key);
const markup=renderBusinessWorkspace();
for(const type of ['choice','scale','number'])assert(markup.includes('data-scorer="'+type+'"'));
wbRubricSet('category','部分');wbRubricSet('digits',2);wbRubricSet('level',7);
const input=document.getElementById('score-rubric-points');input.id='score-rubric-points';
for(const bad of ['0','101','85.5','1e2','-7','','12abc']){
 wbRubricSet('points',85);input.value=bad;wbNumberInput('points',input);saveScore();
 assert(!b.reviews[key]);assert.equal(wbBatchProgress(b).pending,1);
 assert.equal(wbInboxRows[0].edit.ready,false);
 assert.equal(wbInboxRows[0].edit.review.ratings.points,undefined);
}
input.value='100';wbNumberInput('points',input);saveScore();
assert.equal(b.reviews[key].ratings.points.value,100);assert.equal(wbBatchProgress(b).valid,1);
const groups=wbRubricGroups(b);assert.equal(groups[1].mean,null);assert.equal(groups[1].distribution,'2 × 1');
assert.equal(groups[2].result,'均分 7.00 / 10');assert(groups[3].result.includes('100.00 / 100'));
assert.equal(JSON.stringify(state.runs),machine);
`);
boot()(`const b=state.humanBatches[0],key=b.sampleKeys[0];openScorer(b,key);
 assert.equal(view.businessForm,null);assert.equal(b.reviews[key].ratings.points.value,100);assert.equal(b.reviews[key].ratings.digits.value,2);
 assert.doesNotMatch(renderBusinessWorkspace(),/wb-business-form|70%|补充说明/);
 assert.equal(wbRatingText({type:'scale',max:10},7),'7 / 10');
 wbRubricSet('points','unable');saveScore();
 assert.equal(b.reviews[key].ratings.points.value,100);
 assert.equal(wbRubricGroups(b)[3].mean,100);`);
// Incomplete historical records retain valid scores only, but need a new score.
boot()(`
 const b=state.humanBatches[0],key=b.sampleKeys[0];
 b.reviews[key].ratings.points.value='unable';b.reviews[key].comment='旧备注';
 assert.equal(wbHumanSampleStatus(b,key),'pending');
 assert.equal(wbBatchProgress(b).processed,0);
 assert(wbRubricGroups(b).every(g=>g.pending===1&&g.valid===0));
 openScorer(b,key);assert.equal(view.businessForm.ratings.points,undefined);
 assert.ok(!('comment' in view.businessForm));assert.equal(view.businessForm.ratings.level.value,7);
 saveScore();assert.equal(wbBatchProgress(b).pending,1);
 wbRubricSet('points',85);saveScore();
 assert.equal(wbHumanSampleStatus(b,key),'reviewed');assert.equal(wbRubricGroups(b)[3].mean,85);
 assert(!('history' in b.reviews[key]));
 assert(Object.values(b.reviews[key].ratings).every(x=>!('note' in x)));
 const legacy=b.reviews[key];assert.ok(!('comment' in legacy));
 legacy.ratings.category.note='旧备注一';legacy.ratings.points.note='旧备注二';
 const previous=JSON.stringify(legacy);openScorer(b,key);
 assert.doesNotMatch(JSON.stringify(view.businessForm)+renderBusinessWorkspace(),/旧备注|businessComment/);
 saveScore();assert.equal(JSON.stringify(b.reviews[key]),previous);
 openScorer(b,key);wbRubricSet('points',90);saveScore();
 assert(!('history' in b.reviews[key]));
 assert.equal(b.reviews[key].ratings.points.value,85);assert.equal(JSON.stringify(b.reviews[key]),previous);
`);
