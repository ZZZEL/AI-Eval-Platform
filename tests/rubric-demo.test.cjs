const vm=require('vm'),assert=require('assert');
const appScripts = require('./load-app.cjs')();
const store={},nodes={},el=id=>nodes[id]||(nodes[id]={value:'',innerHTML:'',style:{},setAttribute(){},removeAttribute(){},classList:{add(){},remove(){},toggle(){},contains(){return false}},scrollTop:0});
const ctx={crypto:require('node:crypto').webcrypto,console,assert,sessionStorage:{getItem:()=>'1'},window:{addEventListener(){}},document:{getElementById:el,body:{classList:{remove(){},toggle(){},contains(){return false}}},addEventListener(){},querySelectorAll(){return[]}},localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]},URL,setTimeout(){},confirm:()=>true,location:{reload(){}}};ctx.crypto=require('node:crypto').webcrypto;vm.createContext(ctx);appScripts.run(ctx);
vm.runInContext(`
const run=wbRun('SIM-THREE-BENCH-24'),batch=wbActiveBatch(run);
assert.equal(run.tasks.length,24);
for(const [index,t] of run.tasks.entries()){
 const key=t.taskKey,rubric=wbRubric(batch,key);
 assert.ok(rubric.dimensions.length);
 const ratings=Object.fromEntries(rubric.dimensions.map(d=>[d.id,{value:d.type==='choice'?1:80}]));
 assert.equal(wbHumanSampleStatus(batch,key),'pending');
 batch.reviews[key]={ratings};
 assert.equal(wbHumanSampleStatus(batch,key),'reviewed');
 assert.equal(wbBatchProgress(batch).valid,index+1);
 assert.equal(wbHumanRatio(batch,key),index>=8&&index<16?0.8:1);
 assert.doesNotMatch(wbRatingFields(rubric,ratings),/备注|textarea/);
}
assert.equal(wbBatchProgress(batch).pending,0);
assert.equal(wbReportList().rows.find(x=>x.id===run.id).reviewed,24);
`,ctx);
