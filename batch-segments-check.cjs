
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const env={};
for(const path of ['./shared/batch-core.js','./shared/batch-segments.js'])
  vm.runInNewContext(fs.readFileSync(require.resolve(path),'utf8'),env);
const {parse}=env.LIGBatchSegments;
const run=(...r)=>Array.from(parse(r.map(([start,end,step])=>({start,end,step}))));
assert.deepEqual(run(['20','40','2'],['40','70','5']),[20,22,24,26,28,30,32,34,36,38,40,45,50,55,60,65,70]);
assert.deepEqual(run([0.1,0.3,0.1],[0.3,0.5,0.2]),[0.1,0.2,0.3,0.5]);
assert.deepEqual(run([50,58,4],[20,24,2],[56,56,1]),[20,22,24,50,54,56,58]);
assert.deepEqual(run(['１','３','２']),[1,3]);
assert.throws(run,/至少填一段/);
assert.throws(()=>run([40,20,2]),/终点不能小于起点/);
assert.throws(()=>run([20,40,3]),/准确到达/);
assert.throws(()=>run([20,40,0]),/步长必须是有限正数/);
assert.throws(()=>run([20,40,'NaN']),/步长必须是有限正数/);
assert.throws(()=>run([20,40,'']),/步长必须是有限正数/);
assert.throws(()=>run([1,1000,1],[1001,1002,1]),/1000 档/);
console.log('PASS: decimal exact segments, overlapping endpoint dedupe, validation and 17-speed example.');
