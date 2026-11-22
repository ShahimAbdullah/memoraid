"""Train a documented-MMSE research classifier, separate from exercise scoring."""
import argparse,hashlib,json,re
from pathlib import Path
from datetime import datetime,timezone
import joblib,numpy as np,pandas as pd
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split,StratifiedKFold,cross_val_score
from sklearn.metrics import accuracy_score,balanced_accuracy_score,f1_score,classification_report,confusion_matrix

CLASSES=['no_dementia','very_mild','mild_or_moderate']
LABELS=['No dementia category','Very mild dementia category','Mild or moderate dementia category']
FEATURES=['Age','Educ','MMSE']

def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--csv',type=Path,default=Path('ai/data/oasis_cross-sectional.csv'))
 parser.add_argument('--output',type=Path,default=Path('ai/output/cognitive'))
 parser.add_argument('--publish',type=Path,default=Path('public/models/cognitive-model.json'))
 args=parser.parse_args()
 if hashlib.sha256(args.csv.read_bytes()).hexdigest()!='334ebad1426b2f579e09d9865f8877277438445560e14c5871940ae2eed2c164':raise ValueError('Expected the verified OASIS CSV from download_oasis.py')
 raw=pd.read_csv(args.csv);data=raw.dropna(subset=FEATURES+['CDR']).copy()
 if not data.Educ.isin([1,2,3,4,5]).all() or not data.MMSE.between(0,30).all():raise ValueError('Invalid cognitive input values')
 data['participant']=data.ID.str.extract(r'(OAS1_\d+)')[0]
 if data.participant.isna().any():raise ValueError('Participant identifiers are required')
 data=data.sort_values('ID').drop_duplicates('participant',keep='first')
 data=data[data.Age.between(60,96)].copy()
 if not set(data.CDR).issubset({0,.5,1,2}):raise ValueError('Unexpected CDR labels')
 data['target']=data.CDR.map({0:0,.5:1,1:2,2:2}).astype(int)
 x=data[FEATURES].to_numpy(dtype=np.float64);y=data.target.to_numpy();indices=np.arange(len(data))
 train,test=train_test_split(indices,test_size=.25,stratify=y,random_state=42)
 assert not set(data.iloc[train].participant)&set(data.iloc[test].participant)
 trials=[];best=None
 for c in [.01,.1,1,10]:
  pipeline=Pipeline([('scale',StandardScaler()),('classifier',LogisticRegression(C=c,class_weight='balanced',max_iter=2000,random_state=42))])
  values=cross_val_score(pipeline,x[train],y[train],cv=StratifiedKFold(4,shuffle=True,random_state=42),scoring='balanced_accuracy',n_jobs=1)
  score=float(values.mean());trials.append({'C':c,'cv_balanced_accuracy':score})
  if best is None or score>best[0]:best=(score,c)
 model=Pipeline([('scale',StandardScaler()),('classifier',LogisticRegression(C=best[1],class_weight='balanced',max_iter=2000,random_state=42))]);model.fit(x[train],y[train]);prediction=model.predict(x[test])
 scaler=model.named_steps['scale'];classifier=model.named_steps['classifier'];weights=classifier.coef_/scaler.scale_;bias=classifier.intercept_-weights@scaler.mean_
 assert np.array_equal(np.argmax(x[test]@weights.T+bias,axis=1),prediction)
 metrics={'accuracy':float(accuracy_score(y[test],prediction)),'balanced_accuracy':float(balanced_accuracy_score(y[test],prediction)),'macro_f1':float(f1_score(y[test],prediction,average='macro')),'test_participants':len(test),'classification_report':classification_report(y[test],prediction,labels=[0,1,2],target_names=CLASSES,output_dict=True,zero_division=0),'confusion_matrix':confusion_matrix(y[test],prediction,labels=[0,1,2]).tolist()}
 source=json.loads(Path('ai/data/oasis-source.json').read_text())
 metadata={'id':'oasis-mmse-research-logistic-v1','created_at':datetime.now(timezone.utc).isoformat(),'source':source,'source_csv_sha256':hashlib.sha256(args.csv.read_bytes()).hexdigest(),'features':FEATURES,'clinically_validated':False,'intended_use':'research classification from a documented professional MMSE assessment','source_rows':len(raw),'eligible_unique_participants':len(data),'train_participants':len(train),'holdout_participants':len(test),'original_cdr_counts':{str(k):int(v) for k,v in data.CDR.value_counts().sort_index().items()},'class_counts':{CLASSES[i]:int(sum(y==i)) for i in range(3)},'split':'one complete visit per participant, fixed stratified 75/25 participant split, seed 42','validation':'four-fold stratified cross-validation within training participants only','validation_trials':trials,'selected_C':best[1],'age_range':[int(data.Age.min()),int(data.Age.max())],'mmse_range':[int(data.MMSE.min()),int(data.MMSE.max())],'education_codes':{'1':'Less than high school','2':'High school graduate','3':'Some college','4':'College graduate','5':'Beyond college'},'limitations':['Small, single-site older-adult research cohort; no external or clinical validation.','Only two original moderate cases: mild and moderate were combined before training.','No severe dementia cases; cannot estimate severe dementia or distinguish mild from moderate.','Requires a documented MMSE total. The app memory exercise is not an MMSE.','Do not apply outside the observed age/MMSE ranges.','Cross-validation and holdout performance do not establish diagnostic accuracy.'],'acknowledgements':'Data provided by OASIS-1: D. Marcus, R. Buckner, J. Csernansky, J. Morris; P50 AG05681, P01 AG03991, P01 AG026276, R01 AG021910, P20 MH071616, U24 RR021382.'}
 artifact={'format':'memoraid-cognitive-linear-v1','features':FEATURES,'classes':CLASSES,'labels':LABELS,'weights':weights.tolist(),'bias':bias.tolist(),'metadata':metadata,'metrics':metrics}
 args.output.mkdir(parents=True,exist_ok=True);args.publish.parent.mkdir(parents=True,exist_ok=True)
 encoded=json.dumps(artifact,indent=2);args.publish.write_text(encoded,encoding='utf-8');(args.output/'cognitive-model.json').write_text(encoded,encoding='utf-8')
 joblib.dump(model,args.output/'cognitive-model.joblib',compress=3)
 (args.output/'metrics.json').write_text(json.dumps(metrics,indent=2),encoding='utf-8');(args.output/'metadata.json').write_text(json.dumps(metadata,indent=2),encoding='utf-8')
 (args.output/'split-manifest.json').write_text(json.dumps({'train':data.iloc[train].participant.tolist(),'test':data.iloc[test].participant.tolist()},indent=2),encoding='utf-8')
 fixture={'features':x[test].tolist(),'predictions':prediction.tolist(),'scores':model.decision_function(x[test]).tolist()};Path('tests/fixtures/cognitive-parity.json').write_text(json.dumps(fixture),encoding='utf-8')
 print(json.dumps({'participants':len(data),'class_counts':metadata['class_counts'],'age_range':metadata['age_range'],'mmse_range':metadata['mmse_range'],'selected_C':best[1],'metrics':metrics},indent=2),flush=True)
if __name__=='__main__':main()