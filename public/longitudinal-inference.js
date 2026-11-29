(function(root){
 'use strict';
 const classes=['nondemented','demented'];
 const variantFeatures={clinical:['Sex','Age','EDUC','MMSE'],clinical_mri:['Sex','Age','EDUC','MMSE','eTIV','nWBV']};
 const inputKeys={Sex:'sex',Age:'age',EDUC:'educationYears',MMSE:'mmse',eTIV:'etiv',nWBV:'nwbv'};
 const fail=(message,status)=>Object.assign(new Error(message),{status});
 function validVariant(variant,features){return !!variant&&JSON.stringify(variant.features)===JSON.stringify(features)&&Array.isArray(variant.weights)&&variant.weights.length===features.length&&variant.weights.every(Number.isFinite)&&Number.isFinite(variant.bias)&&features.every(f=>Array.isArray(variant.ranges?.[f])&&variant.ranges[f].length===2)&&Number.isFinite(variant.metrics?.accuracy);}
 function validModel(model){return !!model&&model.format==='memoraid-longitudinal-logistic-v1'&&JSON.stringify(model.classes)===JSON.stringify(classes)&&Array.isArray(model.labels)&&model.labels.length===2&&Object.entries(variantFeatures).every(([name,features])=>validVariant(model.variants?.[name],features));}
 function hasMri(input){return input.etiv!==undefined&&input.etiv!==null&&input.etiv!==''||input.nwbv!==undefined&&input.nwbv!==null&&input.nwbv!=='';}
 function validateInputs(input,model){
  if(!validModel(model))throw fail('The longitudinal research model is unavailable.',503);
  if(!input||typeof input!=='object')throw fail('Enter the assessment details.',400);
  if(input.documented!==true)throw fail('Confirm that the MMSE score (and any MRI values) come from a professional assessment. Do not substitute the memory exercise score.',400);
  if(input.sex!=='M'&&input.sex!=='F')throw fail('Select the sex recorded at the assessment.',400);
  for(const [key,label] of [['age','age'],['educationYears','years of education'],['mmse','MMSE score']])if(typeof input[key]!=='number'||!Number.isInteger(input[key])||input[key]<0||input[key]>(key==='mmse'?30:150))throw fail('Enter a valid '+label+'.',400);
  const variantName=hasMri(input)?'clinical_mri':'clinical';
  if(variantName==='clinical_mri'){
   if(typeof input.etiv!=='number'||!Number.isFinite(input.etiv)||input.etiv<=0)throw fail('Enter a valid eTIV in cm³, or leave both MRI fields empty.',400);
   if(typeof input.nwbv!=='number'||!Number.isFinite(input.nwbv)||input.nwbv<=0||input.nwbv>=1)throw fail('Enter nWBV as a fraction between 0 and 1 (for example 0.735), or leave both MRI fields empty.',400);
  }
  const variant=model.variants[variantName];
  const values={Sex:input.sex==='M'?1:0,Age:input.age,EDUC:input.educationYears,MMSE:input.mmse,eTIV:input.etiv,nWBV:input.nwbv};
  const names={Age:'age',EDUC:'years of education',MMSE:'MMSE score',eTIV:'eTIV',nWBV:'nWBV'};
  for(const feature of variant.features){
   if(feature==='Sex')continue;
   const [min,max]=variant.ranges[feature];
   if(values[feature]<min||values[feature]>max)throw fail(`This ${names[feature]} is outside the model's observed range (${min}–${max}). No category can be estimated; do not change a documented value to fit the range.${feature==='Age'&&values.Age<min?' The research data has no people with dementia under 60. Please use the 6CIT screening test instead.':''}`,422);
  }
  return {variantName,variant,features:variant.features.map(f=>values[f])};
 }
 function predict(model,input){
  const {variantName,variant,features}=validateInputs(input,model);
  const margin=variant.weights.reduce((sum,weight,i)=>sum+weight*features[i],variant.bias),index=margin>0?1:0;
  return {index,category:model.classes[index],label:model.labels[index],margin,variant:variantName};
 }
 root.MemoraidLongitudinal={validModel,validateInputs,predict,inputKeys};
})(typeof window==='object'?window:globalThis);
