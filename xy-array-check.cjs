'use strict';
const assert = require('node:assert/strict');
require('./shared/core.js');
require('./shared/xy-editor.js');
const { LIGXY: X, LIGCore: C } = globalThis;
const fixed = {power:500, speed:40, frequency:400, spacing:20};
const tests = {power:[705.5,500,415], speed:[80,35,20.5], frequency:[800,600,400], spacing:[25,17.5,15]};

for (const x of Object.keys(tests)) {
  for (const y of ['', ...Object.keys(tests).filter(k => k !== x)]) {
    const values = {...fixed, [x]:tests[x].join('，')};
    if (y) values[y] = tests[y].slice(0,2).join('\n');
    const grid = X.build({x,y,values});
    const expected = [];
    for (const r of y ? tests[y].slice(0,2) : [null]) {
      for (const c of tests[x]) {
        const cell = {...fixed, [x]:c};
        if (y) cell[y] = r;
        expected.push(cell);
      }
    }
    assert.deepEqual(grid.rows, expected, x + ' × ' + (y || 'single'));
  }
}

const segment = (start, end, step) => ({start, end, step});
const plan = (speed, spacing = '15 17.5 20 25', power = 500) =>
  X.build({x:'speed', y:'spacing', values:{...fixed,power,speed,spacing}});
const grid = plan([segment(25,40,2.5),segment(40,70,5),segment(70,100,10)]);
const speeds = [25,27.5,30,32.5,35,37.5,40,45,50,55,60,65,70,80,90,100];
assert.deepEqual(grid.xValues, speeds);
assert.equal(grid.mergedX, 2);
assert.deepEqual(grid.yValues.map(X.mm), [0.015,0.0175,0.02,0.025]);
assert.equal(grid.rows.length, 64);
const records = C.demoState();
const initial = structuredClone(records);
for (const [i,row] of grid.rows.entries()) {
  assert.deepEqual(row,{power:500,speed:speeds[i%16],frequency:400,spacing:[15,17.5,20,25][Math.floor(i/16)]});
  const sample = C.createGroup({...C.DEFAULT_NOTEBOOK_MEASUREMENTS,...row,
    power:X.watts(row.power),date:'2026-12-17',id:'GRID-'+String(i+1).padStart(4,'0'),
    name:'DOE::GRID::'+String(i+1).padStart(4,'0'),electricalCount:1,characterizationCount:0,
    measuredPowerW:null},records.groups);
  assert.equal(sample.power,0.5);
  assert.equal(sample.spacing,row.spacing);
  assert.equal(sample.measuredPowerW,null);
  assert.equal(sample.electrical.length,1);
  assert.deepEqual(sample.electrical[0].values,['']);
  assert.equal(C.groupStats(sample).n,0);
  assert.equal(C.groupStats(sample).mean,null);
  records.groups.push(sample);
}
const roundTrip = C.validateState(JSON.parse(JSON.stringify(records)));
assert.deepEqual(roundTrip.groups.slice(0,initial.groups.length),initial.groups);
assert.equal(roundTrip.groups.length,initial.groups.length+64);
assert.throws(()=>C.exportMeanCSV(roundTrip),/没有可导出/);

assert.equal(X.shift('17.512345678', -3, 'h'), '0.017512345678');
assert.equal(X.shift('0.017512345678', 3, 'h'), '17.512345678');
assert.equal(X.watts('５００．１２５'),0.500125);
assert.deepEqual(plan([segment(35,32,1),segment(32,32,''),segment(32,32,0)]).xValues,[35,34,33,32]);
assert.deepEqual(plan('３５、３０\n４０；35').xValues,[35,30,40]);
assert.deepEqual(plan([segment(0.1,0.3,0.1)]).xValues,[0.1,0.2,0.3]);
assert.equal(plan([segment(1,250,1)]).rows.length,1000);
assert.throws(()=>plan([segment(1,251,1)]),/1004/);
assert.throws(()=>plan([segment(20,40,3)]),/步长/);
assert.throws(()=>plan([segment(20,40,0)]),/步长/);
assert.throws(()=>plan([segment(1,1001,1)]),/1000/);
assert.throws(()=>X.build({x:'power',y:'power',values:fixed}),/不同/);
for (const invalid of ['',0,-1,'1e2','10²','50mW','1,2','Infinity',null]) {
  assert.throws(()=>plan('20','15',invalid),/固定计划功率/);
}
console.log('PASS: flexible X/Y, 4 single axes, 16×4 blank records, ordering, unit precision and invalid values.');
