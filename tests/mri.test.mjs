import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const context={};
runInNewContext(await readFile(new URL('../public/mri-inference.js',import.meta.url),'utf8'),context);
const model=JSON.parse(await readFile(new URL('../public/models/mri-model.json',import.meta.url),'utf8'));
const fixtures=JSON.parse(await readFile(new URL('./fixtures/mri-parity.json',import.meta.url),'utf8'));

test('browser MRI preprocessing and predictions match the saved Python pipeline',()=>{
  assert.equal(context.MemoraidMRI.validModel(model),true);
  for(const sample of fixtures.samples){
    const pixels=Buffer.from(sample.rgba_base64,'base64');
    const features=context.MemoraidMRI.featuresFromRgba(pixels,sample.width,sample.height);
    const binary=Buffer.alloc(features.length*4);
    features.forEach((value,i)=>binary.writeFloatLE(value,i*4));
    assert.equal(createHash('sha256').update(binary).digest('hex'),sample.features_sha256,sample.source);
    assert.equal(context.MemoraidMRI.predict(model,features).index,sample.prediction,sample.source);
  }
});

test('MRI inference rejects missing models and malformed image input',()=>{
  assert.equal(context.MemoraidMRI.validModel(null),false);
  assert.equal(context.MemoraidMRI.validModel({...model,weights:[]}),false);
  assert.throws(()=>context.MemoraidMRI.featuresFromRgba([0,0],64,64),/Invalid image/);
  assert.throws(()=>context.MemoraidMRI.predict(model,new Float64Array(2)),/not valid/);
});
