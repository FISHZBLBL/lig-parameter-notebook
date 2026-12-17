const assert=require('node:assert/strict');
require('./shared/core.js');require('./shared/cloud-sync.js');
const C=LIGCore;
const fields={id:'DOE-7',powerMode:'watts',power:.5,measuredPowerW:.5,speed:40,frequency:400,spacing:20,readingsPerSample:5,electricalCount:1,characterizationCount:0,folderId:'f',processOutcome:'pi-damaged',processNote:'留存备注'};
const trial=C.createGroup(fields,[]);trial.electrical[0].values=['1','2','3','4','5'];
const base=C.validateState({version:3,groups:[trial],selectedId:trial.id,folders:[{id:'f',name:'已有收藏夹'},{id:'f-2',name:'预留的另一处'}]});
const local=C.validateState({...base,groups:[{...trial,notes:'单字段离线修改'}]});
assert.deepEqual(local.folders,base.folders);
assert.equal(local.groups[0].folderId,'f');
assert.equal(local.groups[0].processOutcome,'pi-damaged');
assert.equal(local.groups[0].processNote,'留存备注');
assert.deepEqual(local.groups[0].electrical[0].values,['1','2','3','4','5']);
assert.equal(C.groupStats(local.groups[0]).mean,null);
assert.match(C.exportMeanCSV(local,{includeOutcome:true}),/PI 损伤.*留存备注/);
assert.throws(()=>C.addQCReference(local,trial.id),/加工异常/);
assert.throws(()=>C.validateState({...base,folders:[]}),/收藏夹无效/);
const remap=C.mergeNotebook(base,{...local,folders:[{id:'f',name:'备份同 ID 不同收藏夹'}]});
assert.deepEqual(remap.folders.map(f=>f.id),['f','f-2','f-3']);
assert.equal(remap.groups.at(-1).folderId,'f-3');
assert.equal(remap.groups[0].folderId,'f');
assert.equal(remap.groups.at(-1).processNote,'留存备注');
assert.equal(C.mergeNotebook(base,base).folders.length,2);
const modern='lig-cloud-outbox-v3',v7='lig-cloud-outbox-v2',v5='lig-cloud-outbox-v1';
const make=(dirty,state=local,remoteState=base,other={})=>
 JSON.stringify({cacheVersion:1,state,dirty,revision:9,remoteState,generation:1,...other});
const response=(state,revision,status=200)=>new Response(JSON.stringify({state,revision}),{
 status,headers:{'Content-Type':'application/json'}});
function mount({caches=[], current=local, remote=base, responseLoss=false, canSend, afterGet}={}){
 const entries=new Map(caches),calls=[],records=[];
 const client=LIGCloud.mount({cacheKey:modern,upgradeV7CacheKey:v7,quarantineV5CacheKey:v5,normalize:C.validateState,
  getState:()=>current,onRemote:next=>{current=next;records.push(next);},document:{addEventListener(){}},eventTarget:{addEventListener(){}},
  timers:{setTimeout:()=>1,clearTimeout(){}},canSend,
  storage:{getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)},
  fetch:async(url,opt)=>{
   assert.equal(url,'/api/state');
   calls.push(opt.method);
   if(opt.method==='GET'){afterGet?.();return remote==='BAD'?new Response('{bad',{headers:{'Content-Type':'application/json'}}):response(remote,remote===base||remote==='MISMATCH'?9:10);}
   assert.equal(opt.headers['X-LIG-Client-Version'],C.CLIENT_VERSION);
   const write=JSON.parse(opt.body);assert.equal(write.expectedRevision,9);
   assert.deepEqual(write.state,local);
   remote=write.state;
   if(responseLoss)throw Error('lost response after commit');
   return response(remote,10);
  }});
 return {client,entries,calls,records,setLocal:value=>{current=value;}};
}
(async()=>{
 {
  const a=mount({caches:[[v7,make(true)]]});
  await a.client.start();assert.deepEqual(a.calls,[]);
  assert.equal(a.client.status().kind,'resume-required');
  assert.equal(a.client.recoveryBackups()[0].raw,make(true));
  await a.client.retry();assert.deepEqual(a.calls,[]);
  await a.client.resumeUpgrade();assert.deepEqual(a.calls,['GET','POST']);
  assert.equal(a.client.status().kind,'synced');
  assert.equal(a.entries.get(v7),make(true),'retained legacy original');
  assert.equal(JSON.parse(a.entries.get(modern)).protocol,C.CLIENT_VERSION);
 }
 {
  const a=mount({caches:[[v7,make(true)]],current:base});
  await a.client.start();assert.equal(a.client.status().kind,'recovery-required');assert.deepEqual(a.calls,[]);
  assert.equal(a.client.recoveryBackups()[0].raw,make(true));
  await a.client.readCloudAfterRecoveryBackup();assert.deepEqual(a.calls,['GET']);
  assert.equal(a.entries.get(v7),make(true));
 }
 {
  const lost={...local,folders:undefined,groups:[{...trial,folderId:undefined,processNote:undefined,processOutcome:undefined}]};
  const raw=make(true,lost);
  const a=mount({caches:[[v5,raw]],current:base});
  await a.client.start();assert.equal(a.client.status().kind,'recovery-required');
  a.client.queue(base);await a.client.flush();await a.client.resumeUpgrade();assert.deepEqual(a.calls,[]);
  assert.equal(a.client.recoveryBackups()[0].raw,raw);
  await a.client.readCloudAfterRecoveryBackup();assert.deepEqual(a.calls,['GET']);assert.equal(a.entries.get(v5),raw);
 }
 {
  const a=mount({caches:[[v7,make(true)]]});
  await a.client.start();a.entries.set(v7,make(true,base));
  await a.client.resumeUpgrade();assert.equal(a.client.status().kind,'recovery-required');assert.deepEqual(a.calls,[]);
 }
 {
  const a=mount({caches:[[v7,make(true,local,{...base,selectedId:base.selectedId,groups:[{...trial,notes:'different base at same version'}]})]]});
  await a.client.start();await a.client.resumeUpgrade();
  assert.deepEqual(a.calls,['GET']);assert.equal(a.client.status().kind,'conflict');
 }
 {
  const a=mount({caches:[[v7,make(true)]],responseLoss:true});
  await a.client.start();await a.client.resumeUpgrade();
  assert.equal(a.client.status().kind,'offline');assert.equal(JSON.parse(a.entries.get(modern)).dirty,true);
  await a.client.retry();
  assert.deepEqual(a.calls,['GET','POST','GET']);assert.equal(a.client.status().kind,'synced');
 }
 {
  const a=mount({caches:[[v7,make(false,base)]],current:base});
  await a.client.start();assert.deepEqual(a.calls,['GET']);assert.equal(a.client.status().kind,'synced');
 }
 {
  let writeAllowed=true;
  const a=mount({caches:[[v7,make(true)]],canSend:()=>writeAllowed,afterGet:()=>{writeAllowed=false;}});
  await a.client.start();await a.client.resumeUpgrade();
  assert.deepEqual(a.calls,['GET'],'edit/clear during GET blocks otherwise valid replay');
  assert.equal(a.client.status().error.code,'local-stale');
  assert.equal(JSON.parse(a.entries.get(modern)).dirty,true);
  assert.equal(a.entries.get(v7),make(true));
 }
 {
  const a=mount({remote:'BAD',current:base});
  await a.client.start();assert.deepEqual(a.calls,['GET']);assert.equal(a.client.status().kind,'error');assert.deepEqual(a.records,[]);
 }
 console.log('PASS v7 metadata/state, folder conflict remapping, preserved raw outcome and readings, v5 quarantine, v7 review-only startup, v8 CAS/scope/response-loss and malformed GET');
})().catch(err=>{console.error(err);process.exitCode=1;});

