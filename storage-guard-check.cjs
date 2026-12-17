const assert=require('node:assert/strict');
require('./shared/storage-guard.js');
let raw=null,writes=0,afterWrite=null,fail=false;
const storage={getItem:()=>raw,setItem:(k,v)=>{assert.equal(k,'test');if(fail)throw Error('quota');writes++;raw=v;if(afterWrite)afterWrite();}};
const guard=LIGStorageGuard.create(storage,'test');
const first='{"groups":["tab A"]}',next='{"groups":["tab B"]}';
assert.equal(guard.write(null,first),first);
assert.equal(guard.write(first,first),first);
assert.equal(writes,1,'same state should not write');
for(const external of [next,'bad JSON','',null]){
 raw=external;
 assert.throws(()=>guard.write(first,'draft'),e=>e.code==='external-storage'&&e.currentRaw===external);
 assert.equal(raw,external,'stale writer did not overwrite current value');
}
raw=first;
fail=true;assert.throws(()=>guard.write(first,next),/quota/);assert.equal(raw,first);
fail=false;afterWrite=()=>{raw='changed in readback';};
assert.throws(()=>guard.write(first,next),e=>e.code==='external-storage'&&e.currentRaw==='changed in readback');
afterWrite=null;assert.equal(guard.write(raw,next),next);
assert.equal(guard.check(next),next);
assert.throws(()=>guard.write(next,undefined),/serialized/);
console.log('PASS stale-tab, corrupted/cleared value, first-save, no-op, quota, and post-write collision checks');
const fs=require('node:fs'),vm=require('node:vm');
const ui=fs.readFileSync(require.resolve('./src/ui.js'),'utf8');
function section(begin,end,source=ui){
 const a=source.indexOf(begin),b=source.indexOf(end,a);
 assert.ok(a>=0&&b>a,'source section exists: '+begin);
 return source.slice(a,b);
}
const local={value:null,writes:0,fail:false,getItem(){return this.value;},setItem(k,v){if(this.fail)throw Error('quota');this.value=v;this.writes++;}};
const events={};
const vmContext=vm.createContext({
 localStorage:local, LIGStorageGuard, C:{validateState:value=>{
   assert.ok(value&&Array.isArray(value.groups),'test schema');return JSON.parse(JSON.stringify(value));
 }},
 state:{groups:[],lenses:[]}, lastPersistedRaw:null, localGuard:LIGStorageGuard.create(local,'notebook'),
 protectUnreadable:false, pendingExternal:null,pendingCloud:null, storageOK:true,
 drafts:new Map(), updateSaveStatus(){},toast(){},
 cloud:null,cloudReady:false,cloudHasRecords:false,cloudStatus:{kind:"idle"},
 document:{querySelector:()=>null},window:{addEventListener:(k,callback)=>{events[k]=callback;}},
 KEY:'notebook',adoptLocal:(state,raw)=>{vmContext.state=state;vmContext.lastPersistedRaw=raw;vmContext.storageOK=true;},
 showExternalConflict:raw=>{vmContext.pendingExternal={raw};vmContext.storageOK=false;}
});
vm.runInContext(section('  function noteWriteFailure(error)','  function canLeaveInputs()')
  +section('  function commitRecordChange(next)','  function requestDelete(')
  +section("  window.addEventListener('storage',","  renderRecords();if(!protectUnreadable)save();"),vmContext);
assert.equal(vmContext.save(),true,'first run saves');
const prior=local.value;
vmContext.state.groups.push('tab A unsaved');
local.value=JSON.stringify({groups:['tab B newer'],lenses:[]});
const external=local.value;
assert.equal(vmContext.save(),false,'generic save checks storage even before event');
assert.equal(local.value,external);
assert.equal(vmContext.state.groups[0],'tab A unsaved');
events.storage({key:'notebook',newValue:external});
assert.equal(vmContext.state.groups[0],'tab A unsaved','event must not discard failed caller data');
vmContext.pendingExternal=null;vmContext.storageOK=true;vmContext.state={groups:[],lenses:[]};local.value=prior;
events.storage({key:'notebook',newValue:external});
assert.equal(vmContext.lastPersistedRaw,prior,'queued event does not revert current storage');
local.value=external;
events.storage({key:'notebook',newValue:prior});
assert.equal(vmContext.lastPersistedRaw,external,'adopt actual latest storage, not event payload');
assert.equal(vmContext.state.groups[0],'tab B newer');
local.fail=true;
assert.throws(()=>vmContext.commitRecordChange({groups:['not committed'],lenses:[]}),/quota/);
assert.equal(vmContext.state.groups[0],'tab B newer','failed structured commit leaves previous state');
local.fail=false;vmContext.storageOK=true;local.value=null;
events.storage({key:null,newValue:null});
assert.ok(vmContext.pendingExternal,'clear event is a conflict, not blank reset');
assert.equal(vmContext.save(),false);
assert.equal(local.value,null);
assert.ok(!section('  function openDetails(', "    const candidates=activeView").includes('save()'),'view-only navigation should not write');
console.log('PASS canonical UI save/commit, storage event handling, and view-only source contract');
