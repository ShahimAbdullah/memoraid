"""Reproducible image-level research baseline; not a clinical diagnostic model."""
import argparse,hashlib,io,json,time,zipfile,warnings
from collections import Counter
from datetime import datetime,timezone
from pathlib import Path
import numpy as np
from PIL import Image
import joblib
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import LinearSVC
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score,balanced_accuracy_score,classification_report,confusion_matrix,f1_score
from sklearn.exceptions import ConvergenceWarning
from threadpoolctl import threadpool_limits

CLASSES=['Non_Demented','Very_Mild_Demented','Mild_Demented','Moderate_Demented']
SIZE=64

def features(image):
    rgb=np.asarray(image.convert('RGB'),dtype=np.uint8)
    height,width=rgb.shape[:2]
    ys=np.minimum(((np.arange(SIZE)+0.5)*height/SIZE).astype(int),height-1)
    xs=np.minimum(((np.arange(SIZE)+0.5)*width/SIZE).astype(int),width-1)
    pixels=rgb[ys[:,None],xs[None,:]].astype(np.float64)
    gray=(pixels[:,:,0]*0.299+pixels[:,:,1]*0.587+pixels[:,:,2]*0.114)/255.0
    return gray.reshape(-1).astype(np.float32),hashlib.sha256(str(rgb.shape).encode()+rgb.tobytes()).hexdigest()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive',type=Path,default=Path('ai/data/alzheimer-mri-reupload.zip'))
    parser.add_argument('--output',type=Path,default=Path('ai/output/mri'))
    parser.add_argument('--publish',type=Path,default=Path('public/models/mri-model.json'))
    args=parser.parse_args();start=time.monotonic();samples={};conflicts=set();duplicates=0;original_counts=Counter()
    with zipfile.ZipFile(args.archive) as archive:
        for index,name in enumerate(sorted(archive.namelist())):
            if not name.lower().endswith(('.jpg','.jpeg','.png')):continue
            label=next((item for item in CLASSES if '/'+item+'/' in name),None)
            if not label:continue
            with Image.open(io.BytesIO(archive.read(name))) as image:vector,digest=features(image)
            original_counts[label]+=1
            if digest in samples:
                duplicates+=1
                if samples[digest][1]!=CLASSES.index(label):conflicts.add(digest)
            else:samples[digest]=(vector,CLASSES.index(label),name)
            if (index+1)%1600==0:print(f'Loaded {index+1} images',flush=True)
    records=[(digest,*row) for digest,row in samples.items() if digest not in conflicts]
    x=np.stack([row[1] for row in records]);y=np.array([row[2] for row in records]);indices=np.arange(len(records))
    train_val,test=train_test_split(indices,test_size=0.2,random_state=42,stratify=y)
    train,validation=train_test_split(train_val,test_size=0.2,random_state=42,stratify=y[train_val])
    assert not set(train)&set(test) and not set(validation)&set(test)
    print('Split:',{'train':len(train),'validation':len(validation),'test':len(test),'exact_duplicates_removed':duplicates,'conflicting_hashes_removed':len(conflicts)},flush=True)
    trials=[];best=None
    with threadpool_limits(limits=2):
        scaler=StandardScaler();train_x=scaler.fit_transform(x[train]);validation_x=scaler.transform(x[validation])
        for c in [0.001,0.01]:
            model=LinearSVC(C=c,class_weight='balanced',dual=True,max_iter=20000,tol=1e-3,random_state=42)
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter('always',ConvergenceWarning);model.fit(train_x,y[train])
            prediction=model.predict(validation_x);score=float(balanced_accuracy_score(y[validation],prediction))
            trial={'C':c,'validation_balanced_accuracy':score,'validation_accuracy':float(accuracy_score(y[validation],prediction)),'converged':not any(issubclass(w.category,ConvergenceWarning) for w in caught)};trials.append(trial);print('Validation:',trial,flush=True)
            if best is None or score>best[0]:best=(score,c)
        pipeline=Pipeline([('scale',StandardScaler()),('classifier',LinearSVC(C=best[1],class_weight='balanced',dual=True,max_iter=20000,tol=1e-3,random_state=42))]);pipeline.fit(x[train_val],y[train_val]);prediction=pipeline.predict(x[test])
    scaler=pipeline.named_steps['scale'];classifier=pipeline.named_steps['classifier'];weights=classifier.coef_/scaler.scale_;bias=classifier.intercept_-weights@scaler.mean_
    portable_prediction=np.argmax(x[test].astype(np.float64)@weights.T+bias,axis=1);agreement=float(np.mean(portable_prediction==prediction));assert agreement==1.0,'Portable inference differs from saved model'
    metrics={'accuracy':float(accuracy_score(y[test],prediction)),'balanced_accuracy':float(balanced_accuracy_score(y[test],prediction)),'macro_f1':float(f1_score(y[test],prediction,average='macro')),'classification_report':classification_report(y[test],prediction,labels=list(range(4)),target_names=CLASSES,output_dict=True,zero_division=0),'confusion_matrix':confusion_matrix(y[test],prediction,labels=list(range(4))).tolist(),'test_samples':len(test),'portable_prediction_agreement':agreement}
    metadata={'created_at':datetime.now(timezone.utc).isoformat(),'source_notebook':'https://www.kaggle.com/code/jeongwoopark/alzheimer-detection-and-classification-98-7-acc','original_dataset':'https://www.kaggle.com/datasets/sachinkumar413/alzheimer-mri-dataset','dataset_used':'https://www.kaggle.com/datasets/rajmohan096/alzheimer-mri-preprocessed-dataset','dataset_license':'CC0: Public Domain (per Kaggle metadata)','archive_sha256':hashlib.sha256(args.archive.read_bytes()).hexdigest(),'original_class_counts':dict(original_counts),'unique_images':len(records),'exact_duplicates_removed':duplicates,'conflicting_hashes_removed':len(conflicts),'split_seed':42,'split_type':'stratified image-level, exact decoded duplicates grouped before splitting','patient_ids_available':False,'clinically_validated':False,'intended_use':'research-only MRI image classification','limitations':['No patient identifiers are supplied; scans from one patient may occur in different partitions.','Near-duplicate or adjacent MRI slices may inflate image-level accuracy.','The model cannot authenticate MRI content and has no clinical validation.','The input is a 2D MRI image, not memory-test answers.'],'validation_trials':trials,'selected_C':best[1],'training_seconds':round(time.monotonic()-start,2),'preprocessing':'rgb8-nearest-luminance64-v1','input_size':SIZE}
    artifact={'format':'memoraid-linear-svm-v1','classes':CLASSES,'input_width':SIZE,'input_height':SIZE,'preprocessing':metadata['preprocessing'],'weights':weights.tolist(),'bias':bias.tolist(),'metrics':metrics,'metadata':metadata}
    args.output.mkdir(parents=True,exist_ok=True);args.publish.parent.mkdir(parents=True,exist_ok=True)
    joblib.dump(pipeline,args.output/'mri-linear-svm.joblib',compress=3)
    (args.output/'metrics.json').write_text(json.dumps(metrics,indent=2),encoding='utf-8');(args.output/'metadata.json').write_text(json.dumps(metadata,indent=2),encoding='utf-8')
    encoded=json.dumps(artifact,separators=(',',':'));(args.output/'mri-model.json').write_text(encoded,encoding='utf-8');args.publish.write_text(encoded,encoding='utf-8')
    manifest={'train':[records[i][3] for i in train],'validation':[records[i][3] for i in validation],'test':[records[i][3] for i in test]};(args.output/'split-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    reference_indices=test[:20];parity={'features':x[reference_indices].tolist(),'predictions':pipeline.predict(x[reference_indices]).tolist()};(args.output/'parity-fixtures.json').write_text(json.dumps(parity),encoding='utf-8')
    print('HOLDOUT METRICS:',json.dumps(metrics),flush=True);print('Saved',args.output,'and',args.publish,'in',metadata['training_seconds'],'seconds',flush=True)
if __name__=='__main__':main()
