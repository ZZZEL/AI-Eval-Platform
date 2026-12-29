#!/usr/bin/env python3
"""Read-only AgentCompass import. Rebuild sanitized data script and auditable manifest."""
import argparse, hashlib, json, pathlib, re
ROOT=pathlib.Path(__file__).resolve().parents[1]
SENSITIVE=re.compile(r'api[_-]?key|token(?:[_-]?(?:id|secret))?$|password|secret|authorization|base[_-]?url|endpoint',re.I)
REDACTED='[REDACTED]'
def collect(value, secrets):
    if isinstance(value,dict):
        for k,v in value.items():
            if SENSITIVE.search(k) and isinstance(v,str) and v: secrets.add(v)
            collect(v,secrets)
    elif isinstance(value,list):
        for v in value:collect(v,secrets)
def scrub(value,secrets):
    if isinstance(value,dict):return {k:REDACTED if SENSITIVE.search(k) and v not in (None,'') else scrub(v,secrets) for k,v in value.items()}
    if isinstance(value,list):return [scrub(v,secrets) for v in value]
    if not isinstance(value,str):return value
    for secret in sorted(secrets,key=len,reverse=True):value=value.replace(secret,REDACTED)
    value=re.sub(r'/Users/[^\s\"\']+', '[LOCAL_PATH_REDACTED]', value)
    value=re.sub(r'(?i)(Bearer\s+)[A-Za-z0-9._~+/=-]+',r'\1[REDACTED]',value)
    value=re.sub(r'''(?i)((?:["']?(?:[\w-]*(?:api[_-]?key|password|secret|authorization|base_url|endpoint)|access_token|token)["']?)\s*[:=]\s*)(["'])(.*?)\2''',lambda m:m[1]+m[2]+REDACTED+m[2],value)
    value=re.sub(r'https?://(?:localhost|127\.[\d.]+|10\.[\d.]+|192\.168\.[\d.]+|172\.(?:1[6-9]|2\d|3[01])\.[\d.]+|[^/\s"\']+\.(?:internal|local))[^\s"\']*',REDACTED,value)
    return value

# Pin the offline demo to these four single-task exports, including on rebuild.
RUNS={'browsecomp':'20261211_150428','deepresearch_bench':'20261211_200514',
      'researchrubrics':'20261211_152611','gdpval_ac':'20261211_155502'}
LABELS=json.loads((ROOT/'scripts/criterion-labels.json').read_text())

def include_file(path):
    if len(path.parts)==1:
        return path.name in {'metrics.json','run_info.json','params.json','progress.json','progress.jsonl',
                             'analysis_summary.json','summary.md','analysis_summary.md','run.log'}
    return bool(re.fullmatch(r'details/[^/]+/[^/]+/(?:task\.json|attempt-\d+/(?:(?:result|checkpoint)\.json|artifacts/gdpval_ac/workspace/mTBI_SOAP_note(?:\.pdf)?\.md))',path.as_posix()))

def choice(*labels):
    return dict(type='choice',options=[dict(value=i,label=label) for i,label in enumerate(labels)])

def add_rubric(bench,task,result,files,attempt):
    dims=[]; machine={}
    def item(key,label,group,criterion,weight,earned,evidence):
        dims.append(dict(id=key,label=label,group=group,criterion=criterion.strip(),weight=weight,
                         **(choice('未出现','出现') if weight<0 else choice('未满足','满足'))))
        machine[key]=dict(earned=earned,evidence=evidence)
    if bench=='gdpval_ac':
        pair=result['meta']['benchmark']['gdpval_ac_pairwise']
        scores={x['rubric_item_id']:x for x in pair['task_a']['criteria']}
        for i,x in enumerate(json.loads(task['groundTruth']),1):
            key=x['rubric_item_id']; score=scores[key]; group,label=LABELS[bench][key]
            if score['failed'] or score['score']!=x['score'] or score['criterion'].strip()!=x['criterion'].strip():
                raise ValueError('GDPval criterion mismatch: '+key)
            item(key,f'{i}. {label}',group,x['criterion'],x['score'],int(score['earned_score']),score['evidence'])
            machine[key]['reason']=score['reason']
        task['missingFiles']=result['artifacts']['gdpval_ac_missing_deliverables']
        prefix=attempt.rsplit('/',1)[0]+'/artifacts/gdpval_ac/workspace/'
        task['documents']=[{'name':p[len(prefix):],'text':v} for p,v in files.items() if p.startswith(prefix)]
    elif bench=='researchrubrics':
        axes={'Explicit Criteria':'显性要求','Implicit Criteria':'隐性要求','Communication Quality':'沟通质量'}
        for x in sorted(result['artifacts']['researchrubrics_judgment']['items'],key=lambda x:x['index']):
            i=str(x['index']); weight=int(x['weight']); label=LABELS[bench][i]
            item('rr-'+i,f'{i}. {label}',axes[x['axis']],x['criterion'],weight,weight if x['satisfied'] else 0,x['reasoning'])
    elif bench=='browsecomp':
        dims=[dict(id='correct',label='答案正确性',**choice('错误','正确'),criterion='核对回答中的任职起止年份。年份的等价写法可接受。')]
    elif bench=='deepresearch_bench':
        for key,label,description in [
            ('comprehensiveness','全面性','是否覆盖九个阶层的收入、财务状况和中产人群特征、规模及财力？'),
            ('insight','洞察力','是否比较不同口径，解释差异，并用证据支撑推论？'),
            ('instruction_following','指令遵循','是否交付完整 Markdown 报告，逐句引用并附编号来源列表？'),
            ('readability','可读性','结构是否清晰，图表、数字和结论是否易于理解？')]:
            dims.append(dict(id=key,label=label,type='scale',max=5,step=1,criterion=description))
    if machine:
        earned=sum(x['earned'] for x in machine.values()); maximum=sum(max(d['weight'],0) for d in dims)
        if len(machine)!=len(LABELS[bench]) or abs(earned/maximum-task['machineMetrics']['score'])>1e-10:
            raise ValueError('Imported criteria do not reconcile: '+bench)
        task['machineItems']=machine
    task['humanRubric']=dict(id=bench,version=bench+'-expert-v1',dimensions=dims,
                             contentType='artifact' if bench=='gdpval_ac' else 'question')

def build(source):
    runs=[];manifest={'schemaVersion':1,'importVersion':'agentcompass-four-v1','policy':'Four pinned tasks, attempt JSON, run metadata, logs and SOAP Markdown only; recursive credentials/endpoints and free-text redaction; SHA256 of original bytes only. Source directory read-only.','files':[]}
    for folder in sorted(source.glob('*/*/*')):
        if RUNS.get(folder.parent.parent.name)!=folder.name or not (folder/'run_info.json').exists():continue
        files={};secrets=set()
        for p in sorted(folder.rglob('*')):
            if not p.is_file() or p.is_symlink() or not include_file(p.relative_to(folder)):continue
            raw=p.read_bytes(); rel=str(p.relative_to(source));text=raw.decode('utf-8')
            try:v=json.loads(text)
            except json.JSONDecodeError:v=text
            collect(v,secrets);files[str(p.relative_to(folder))]=v
            manifest['files'].append({'path':rel,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()})
        files=scrub(files,secrets)
        info=files['run_info.json'];request=info['request'];bench=request['benchmark']['id'];rid='REAL-'+bench+'-'+info['run_id'];tasks=[]
        for path,task in files.items():
            if not path.endswith('/task.json'):continue
            base=str(pathlib.PurePosixPath(path).parent);attempts=[]
            for number,dirname in sorted(task['attempts'].items(),key=lambda x:int(x[0])):
                result=files.get(base+'/'+dirname+'/result.json')
                if result:attempts.append({'attempt':int(number),'path':base+'/'+dirname+'/result.json','result':result})
            if not attempts:continue
            result=attempts[-1]['result'];steps=result.get('trajectory',{}).get('steps',[]);scoring=result.get('meta',{}).get('benchmark',{}).get('scoring',{})
            correct=scoring.get('correct');correct=correct if isinstance(correct,bool) else None
            norm=[dict(s,id=s.get('step_id'),assistant=s.get('assistant_content'),action=s.get('assistant_content',{}).get('tool_calls',[]),obs=s.get('observation')) for s in steps]
            prompt=next((s.get('user_content') for s in steps if s.get('user_content')),None)
            tasks.append({'taskId':task['task_id'],'taskKey':task['task_id']+'--'+rid,'state':'normal' if result['status']=='completed' else result['status'],'status':result['status'],'category':task.get('category'),'prompt':prompt,'input':prompt,'groundTruth':task.get('ground_truth') or scoring.get('ground_truth') or None,'finalAnswer':result.get('final_answer'),'correct':correct,'machineMetrics':result.get('metrics',{}),'steps':norm,'stepsCount':len(steps),'issues':result.get('issues',[]),'badcaseFlags':[],'retryCount':result.get('retry_count'),'attempts':[{'attempt':a['attempt'],'path':a['path']} for a in attempts],'selectedAttempt':attempts[-1]['attempt'],'sourceTask':path,'scoring':scoring,'analysisResult':result.get('analysis_result')})
            add_rubric(bench,tasks[-1],result,files,attempts[-1]['path'])
        metric=next((s for s in files['metrics.json']['series'] if s.get('role')=='headline'),files['metrics.json']['series'][0])
        runs.append({'id':rid,'name':bench+' · '+request['model']['id']+' · '+info['run_id'],'source':'real','importVersion':manifest['importVersion'],'bench':bench,'model':request['model']['id'],'harness':request['harness']['id'],'env':request['environment']['id'],'status':'已完成' if info['status']=='completed' else info['status'],'created':info.get('started_at'),'completedAt':info.get('finished_at'),'score':metric.get('value'),'machineMetric':metric,'metrics':files['metrics.json'],'tasks':tasks,'progress':{'total':files['progress.json']['total_tasks'],'done':files['progress.json']['finished_tasks']},'snapshot':{'benchmark':bench,'benchmarkVersion':None,'scoringVersion':None,'harnessVersion':None,'scopeMode':'partial','scopeUniverse':'recorded-import','sampleIds':[t['taskId'] for t in tasks],'modelConfig':request['model'],'harnessParams':request['harness'].get('params',{}),'benchmarkParams':request['benchmark'].get('params',{}),'environmentConfig':request['environment'],'execution':request['execution'],'evaluationPlan':None},'sourcePath':str(folder.relative_to(source)),'sourceFiles':files})
    if len(runs)!=4 or {r['bench'] for r in runs}!=set(RUNS) or any(len(r['tasks'])!=1 for r in runs):
        raise ValueError('Expected one complete task for each of the four pinned runs')
    return runs,manifest

def main():
    ap=argparse.ArgumentParser();ap.add_argument('source',type=pathlib.Path);args=ap.parse_args();runs,manifest=build(args.source)
    payload=json.dumps(runs,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
    target = ROOT / 'assets/data/imported-runs.js'
    target.write_text('const REAL_IMPORT_RUNS = ' + payload + ';\n', encoding='utf8')
    (ROOT/'import-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'runs':len(runs),'tasks':sum(len(r['tasks']) for r in runs),'files':len(manifest['files']),'payloadBytes':len(payload.encode())}))
if __name__=='__main__':main()
