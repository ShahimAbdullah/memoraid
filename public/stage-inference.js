(function(root){
 'use strict';
 // Dementia-stage research estimate from the OASIS data (see ai/train_stages.py).
 const fail=(message,status)=>Object.assign(new Error(message),{status});
 function validModel(m){return !!m&&m.format==='memoraid-stage-logistic-v1'&&m.classes?.length===3&&m.weights?.length===3&&m.weights.every(w=>w.length===3&&w.every(Number.isFinite))&&m.bias?.length===3&&!!m.ranges?.Age&&!!m.ranges?.MMSE;}
 function predict(model,input){
  if(!validModel(model))throw fail('The stage research model is unavailable.',503);
  if(!input||input.documented!==true)throw fail('Confirm that the MMSE score was documented by a doctor or other professional.',400);
  if(input.sex!=='M'&&input.sex!=='F')throw fail('Select male or female.',400);
  if(!Number.isInteger(input.age)||input.age<0||input.age>150)throw fail('Enter a valid age.',400);
  if(!Number.isInteger(input.mmse)||input.mmse<0||input.mmse>30)throw fail('Enter the MMSE score from 0 to 30.',400);
  for(const [key,value,name] of [['Age',input.age,'age'],['MMSE',input.mmse,'MMSE score']]){const [min,max]=model.ranges[key];if(value<min||value>max)throw fail(`This ${name} is outside the research data (${min}–${max}), so no stage can be estimated. Please speak to a doctor.`,422);}
  const x=[input.sex==='M'?1:0,input.age,input.mmse];
  const scores=model.weights.map((w,i)=>w.reduce((sum,weight,j)=>sum+weight*x[j],model.bias[i]));
  const index=scores.indexOf(Math.max(...scores));
  return {index,category:model.classes[index],label:model.labels[index]};
 }
 root.MemoraidStages={validModel,predict};
})(typeof window==='object'?window:globalThis);
