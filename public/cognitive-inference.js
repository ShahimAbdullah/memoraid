(function(root){
 'use strict';
 const classes=['no_dementia','very_mild','mild_or_moderate'];
 function validModel(model){return !!model&&model.format==='memoraid-cognitive-linear-v1'&&JSON.stringify(model.features)===JSON.stringify(['Age','Educ','MMSE'])&&JSON.stringify(model.classes)===JSON.stringify(classes)&&Array.isArray(model.labels)&&model.labels.length===3&&Array.isArray(model.weights)&&model.weights.length===3&&model.weights.every(row=>Array.isArray(row)&&row.length===3&&row.every(Number.isFinite))&&Array.isArray(model.bias)&&model.bias.length===3&&model.bias.every(Number.isFinite)&&Array.isArray(model.metadata?.age_range)&&Array.isArray(model.metadata?.mmse_range);}
 function validateInputs(input,model){
  if(!validModel(model))throw Object.assign(new Error('The cognitive research model is unavailable.'),{status:503});
  if(input.documented!==true)throw Object.assign(new Error('Confirm that the MMSE score comes from a professional assessment. Do not substitute the memory exercise score.'),{status:400});
  for(const [key,min,max,label] of [['age',0,1000,'age'],['education',1,5,'education level'],['mmse',0,30,'MMSE score']]){
   if(typeof input[key]!=='number'||!Number.isInteger(input[key])||input[key]<min||input[key]>max)throw Object.assign(new Error('Enter a valid '+label+'.'),{status:400});
  }
  const ageRange=model.metadata.age_range,mmseRange=model.metadata.mmse_range;
  if(input.age<ageRange[0]||input.age>ageRange[1])throw Object.assign(new Error(`No research estimate is available for this age. The model covers ages ${ageRange[0]}–${ageRange[1]}. The research data has no people with dementia under 60. Please use the 6CIT screening test instead, which works for every adult age.`),{status:422});
  if(input.mmse<mmseRange[0]||input.mmse>mmseRange[1])throw Object.assign(new Error(`This MMSE score is outside the model's observed range (${mmseRange[0]}–${mmseRange[1]}). No category can be estimated; do not change the documented score.`),{status:422});
  return [input.age,input.education,input.mmse];
 }
 function predict(model,input){const features=validateInputs(input,model),scores=model.weights.map((row,c)=>row.reduce((sum,weight,i)=>sum+weight*features[i],model.bias[c]));let index=0;for(let i=1;i<scores.length;i++)if(scores[i]>scores[index])index=i;return {index,category:model.classes[index],label:model.labels[index],scores};}
 root.MemoraidCognitive={validModel,validateInputs,predict};
})(typeof window==='object'?window:globalThis);