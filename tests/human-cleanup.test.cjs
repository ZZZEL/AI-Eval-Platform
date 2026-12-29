const vm=require('vm'),assert=require('assert');
const appScripts = require('./load-app.cjs')();
const store={},nodes={},el=id=>nodes[id]||(nodes[id]={value:'',innerHTML:'',style:{},setAttribute(){},removeAttribute(){},classList:{add(){},remove(){},toggle(){},contains(){return false}},scrollTop:0});
const ctx={crypto:require('node:crypto').webcrypto,console,assert,sessionStorage:{getItem:()=>'1'},window:{addEventListener(){}},document:{getElementById:el,body:{classList:{remove(){},toggle(){},contains(){return false}}},addEventListener(){},querySelectorAll(){return[]}},localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]},URL,setTimeout(){},confirm:()=>true,location:{reload(){}}};ctx.crypto=require('node:crypto').webcrypto;vm.createContext(ctx);appScripts.run(ctx);
vm.runInContext(`
const run=wbRun('SIM-THREE-BENCH-24');
const sample=run.tasks[0],batch=wbActiveBatch(run);
const before=JSON.stringify(batch.reviews);
wbShowBusiness(run.id,sample.taskKey);
assert.ok(!view.businessCase);
assert.equal(wbCanSubmitReviews(),false);assert.equal(JSON.stringify(batch.reviews),before);
const old={a:{decision:'acceptable',comment:'旧备注',history:[{}],ratings:{points:{value:1,note:'历史建议'}}}};
assert.equal(wbUpgradeReviewRecords(old),true);
assert.equal(wbUpgradeReviewRecords(old),false);
assert.deepEqual(old.a,{decision:'acceptable',ratings:{points:{value:1}}});
const qa={prompt:'问题',finalAnswer:'回答',groundTruth:'参考内容',businessCriteria:'评分规则'};
assert.doesNotMatch(wbConversation(qa),/参考内容|评分规则/);
assert.ok(wbEvaluationReference(qa).includes('评分规则'));
assert.equal(wbEvaluationReference({...qa,businessCriteria:qa.groundTruth}),'');
assert.equal(wbEvaluationReference({}),'');
for(const item of wbResultRuns())for(const t of item.tasks){
 const html=wbSampleGrading(t,item);
 assert.match(html,/真实回答.*参考答案.*评分维度.*裁判评分.*专家评分.*总分/s);
 assert.doesNotMatch(html,/裁判评语|评分依据|判分依据|原始评分标准|只看失分项|wb-grade-comment|wb-result-evidence/);
}
`,ctx);
