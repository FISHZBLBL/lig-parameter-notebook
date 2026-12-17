'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const src=fs.readFileSync(require.resolve('./src/voice.js'),'utf8');
const env={};
vm.runInNewContext(src,env);
const {parse, createListener}=env.LIGVoice;
const ok={
  '十二点零三五':12.035, '0.2186k':218.6, '零点二一八六千欧':218.6,
  '1.001 kΩ':1001, '10.22M':10220000, '十点二二兆欧':10220000,
  '一百三十点五四K':130540, '四十':40, '三百零五':305, '一千零一十':1010,
  '一千两百三十四':1234, '三十六点八一欧姆':36.81,'１２．２６ Ω/□':12.26,
  '一五幺点二二':151.22, '方阻是 30.03 欧':30.03,'２．７ＭΩ':2700000
};
for (const [raw,value] of Object.entries(ok)) {
  const tokens=parse(raw);
  assert.equal(tokens.length,1,raw);
  assert.equal(tokens[0].value,value,raw);
}
for (const raw of ['0','-10','1,000','一百二','十二点','1.3.4','1m','0.5mΩ','1e2','可能12','12 13','12点3点5','不是12是13','取消所有','无穷','十二万','1kM','2V','5-6','一百二三','一百零二十']) {
  assert.equal(parse(raw)[0]?.kind,'invalid',raw);
}
assert.equal(parse('坏了，测不出来。不导电、未碳化；超量程').map(t=>t.status).join('|'),'坏了|测不出来|不导电|未碳化|超量程');
assert.equal(parse('撤销，下一片，暂停').map(t=>t.kind).join('|'),'undo|next|pause');
assert.equal(parse('12.035；12.035；0.2186k。').map(t=>t.value).join('|'),'12.035|12.035|218.6');
for(const raw of ['１，２００ Ω/□','0,2186k','12，13','12.26，218.6']) {
  assert.equal(parse(raw).length,1,raw);
  assert.equal(parse(raw)[0].reason,'ambiguous-comma',raw);
}
assert.equal(parse('１２００ Ω/□ 下一条 ０．２１８６ｋ').map(t=>t.value).join('|'),'1200|218.6');

assert.equal(createListener({}).supported,false);
const sessions=[],states=[],texts=[],partials=[],listeners={},timers=[];
env.document={hidden:false,addEventListener(k,f){listeners[k]=f;},removeEventListener(k){delete listeners[k];}};
env.setTimeout=f=>timers.push(f);
env.webkitSpeechRecognition=class {
  constructor(){sessions.push(this);}
  start(){this.onstart();}
  abort(){this.onend();}
};
const listener=createListener({onState:s=>states.push(s),onPartial:p=>partials.push(p),onText:t=>texts.push(t)});
assert(listener.supported);
listener.start(); listener.start();
assert.equal(sessions.length,1);
const rec=sessions[0];
assert.equal(rec.lang,'zh-CN');
assert(rec.continuous);
const final=(transcript,isFinal=true)=>({isFinal,0:{transcript}});
rec.onresult({results:[final('十二',false)]});
assert.equal(partials.at(-1),'十二');
assert.equal(texts.length,0);
const evt={results:[final('12'),final('12')]};
rec.onresult(evt);
rec.onresult(evt);
assert.deepEqual(texts,['12、12']);
rec.onend();
timers.shift()();
assert.equal(sessions.length,2);
rec.onresult({results:[...evt.results,final('13')]});
assert.equal(texts.length,1);
sessions[1].onerror({error:'network'});
sessions[1].onend();
assert.equal(states.at(-1),'error');
assert.equal(timers.length,0);
listener.start();
env.document.hidden=true;
listeners.visibilitychange();
sessions[2].onresult(evt);
assert.equal(states.at(-1),'stopped');
assert.equal(texts.length,1);
env.document.hidden=false;
listener.start();
sessions[3].onresult(evt);
sessions[3].onend();
listener.stop();
timers.shift()();
assert.equal(sessions.length,4);
console.log('Voice parsing, status, controls and mocked zh-CN recognition checks passed.');
