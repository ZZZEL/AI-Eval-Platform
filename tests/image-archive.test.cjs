const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const archive = fs.readFileSync(path.join(root,'assets/js/resources/archives.js'),'utf8');
const context = vm.createContext({Blob, TextDecoder, DecompressionStream, crypto:require('node:crypto').webcrypto});
vm.runInContext(archive,context);
const source = fs.readFileSync(path.join(root,'examples/image-agent/agent-review-example.tar'));
const inspect = (body, name='test.tar') => context.inspectAgentArchive(new File([body],name));

test('读取 Docker 实际导出包，核对入口、约束文件和技能内容',async()=>{
  const {metadata,files} = await inspect(source);
  assert.equal(metadata.command,'/bin/sh /app/run.sh');
  assert.match(metadata.configId,/^[0-9a-f]{64}$/);
  assert.equal(metadata.ref,'local/agent-review-example:v1');
  for(const file of ['AGENTS.md','run.sh','skills/check.sh']){
    assert.deepEqual(Buffer.from(files.get('app/'+file).data),fs.readFileSync(path.join(root,'examples/image-agent',file)));
  }
});

test('拒绝错误文件、损坏包、路径越界和被篡改的镜像层',async()=>{
  await assert.rejects(inspect(source,'agent.zip'),/docker image save/);
  await assert.rejects(inspect(Buffer.alloc(1024)),/manifest/);
  await assert.rejects(inspect(source.subarray(0,600)),/不完整/);
  for(const p of ['../bad','/etc/test','app/../outside']) assert.throws(()=>context.archivePath(p),/路径/);
  const changed=Buffer.from(source);
  const rows=context.readImageTar(changed,5000);
  const manifest=JSON.parse(rows.find(row=>row.path==='manifest.json').data.toString())[0];
  const payload=rows.find(row=>row.path===manifest.Layers[0]).data;
  payload[Math.floor(payload.length/2)]^=1;
  await assert.rejects(inspect(changed));
});

test('按层覆盖文件，处理目录删除、opaque 标记和同层重建',()=>{
  const files=new Map();
  const add=paths=>context.mergeImageLayer(files,paths.map(path=>({path,kind:'0'})));
  add(['app/old','app/bin/a','app/bin/b','docs/old','keep']);
  add(['app/.wh.old','app/.wh.bin','app/bin/new','docs/new','docs/.wh..wh..opq']);
  assert.deepEqual([...files.keys()].sort(),['app/bin/new','docs/new','keep']);
});
