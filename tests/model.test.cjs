const test=require("node:test");
const assert=require("node:assert/strict");
const {commonMonths,zScore,calculate}=require("../site/model.js");
const dates=Array.from({length:100},(_,index)=>String(2015+Math.floor(index/12))+"-"+String(index%12+1).padStart(2,"0"));
const makeAsset=(id,fn)=>({id,name:id,values:Object.fromEntries(dates.map((date,index)=>[date,fn(index)]))});
test("latest consecutive common months, never bridge missing data",()=>{
  const first=makeAsset("a",index=>100+index),second=makeAsset("b",index=>100+index);
  delete second.values[dates[40]];
  assert.deepEqual(commonMonths([first,second]),dates.slice(41));
  assert.deepEqual(commonMonths([]),[]);
});
test("benchmark rebalances monthly and spread is peer-relative",()=>{
  const first=makeAsset("a",index=>100*1.02**index),second=makeAsset("b",index=>100*1.01**index);
  const {benchmark,metrics}=calculate([first,second],dates,12);
  assert.ok(Math.abs(benchmark[12]-1.015**12)<1e-10);
  assert.ok(Math.abs(metrics[0].spreads[12]-12*Math.log(1.02/1.01))<1e-10);
  assert.ok(Math.abs(metrics[0].spreads[12]+metrics[1].spreads[12])<1e-10);
  assert.equal(metrics[0].z,null); // constant relative return has no measurable variance
});
test("Z-score excludes current observation and uses prior observations only",()=>{
  const values=Array.from({length:25},(_,index)=>index===24?20:index%2);
  assert.equal(zScore(values,23),null);
  const z=zScore(values,24);
  assert.ok(z>30);
  assert.equal(zScore([...values,999999],24),z);
});
test("single asset has no peer score",()=>{
  const asset=makeAsset("a",index=>100+index);
  const {metrics}=calculate([asset],dates,12);
  assert.equal(metrics[0].z,null);
  assert.ok(metrics[0].year>0);
});
