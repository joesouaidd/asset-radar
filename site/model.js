"use strict";
const monthNumber = month => Number(month.slice(0,4))*12+Number(month.slice(5,7));
const mean = values => values.reduce((sum,value)=>sum+value,0)/values.length;
// Longest *latest* consecutive common history. No fabricated returns across missing months.
function commonMonths(assets){
  if(!assets.length)return [];
  const dates=Object.keys(assets[0].values).filter(date=>assets.every(asset=>Object.hasOwn(asset.values,date))).sort();
  let start=dates.length-1;
  while(start>0&&monthNumber(dates[start])-monthNumber(dates[start-1])===1)start--;
  return dates.slice(Math.max(start,0));
}
function zScore(spreads,index){
  if(spreads[index]==null)return null;
  const history=spreads.slice(Math.max(0,index-120),index).filter(value=>value!=null);
  if(history.length<24)return null;
  const average=mean(history);
  const deviation=Math.sqrt(history.reduce((sum,value)=>sum+(value-average)**2,0)/(history.length-1));
  return deviation>1e-10?(spreads[index]-average)/deviation:null;
}
function calculate(assets,dates,window){
  const performance=assets.map(asset=>dates.map(date=>asset.values[date]));
  const monthlyReturns=performance.map(values=>values.map((value,index)=>index?value/values[index-1]-1:0));
  const benchmark=[1];
  for(let index=1;index<dates.length;index++)benchmark.push(benchmark[index-1]*(1+mean(monthlyReturns.map(returns=>returns[index]))));
  const metrics=assets.map((asset,assetIndex)=>{
    const peers=monthlyReturns.filter((_,index)=>index!==assetIndex);
    const peerLevels=[1];
    if(peers.length) for(let index=1;index<dates.length;index++)peerLevels.push(peerLevels[index-1]*(1+mean(peers.map(returns=>returns[index]))));
    const values=performance[assetIndex];
    const spreads=values.map((value,index)=>index>=window&&peers.length?Math.log(value/values[index-window])-Math.log(peerLevels[index]/peerLevels[index-window]):null);
    const scores=spreads.map((_,index)=>zScore(spreads,index));
    const last=dates.length-1;
    return {asset,values,spreads,scores,z:scores[last]??null,change:last>=3&&scores[last]!=null&&scores[last-3]!=null?scores[last]-scores[last-3]:null,year:last>=12?values[last]/values[last-12]-1:null,spread:spreads[last]??null};
  });
  return {benchmark,metrics};
}

if(typeof module!=="undefined")module.exports={commonMonths,zScore,calculate};
