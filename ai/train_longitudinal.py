"""Train the OASIS-2 longitudinal research classifier: Demented vs Nondemented at a visit.

Label: the dataset Group column. "Converted" participants are labelled by their status at each visit
(CDR 0 -> Nondemented, CDR >= 0.5 -> Demented), so the label always describes the visit being measured.

Two logistic-regression variants are exported in one artifact:
  clinical      sex, age, years of education, documented MMSE
  clinical_mri  the clinical inputs plus eTIV and nWBV from an MRI volumetric report
CDR and Group define the label and are never inputs. ASF is omitted because it is derived from eTIV.
Visits from one participant never appear on both sides of any split.
"""
import argparse,hashlib,json
from pathlib import Path
from datetime import datetime,timezone
import joblib,numpy as np,pandas as pd
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.metrics import accuracy_score,balanced_accuracy_score,f1_score,roc_auc_score,confusion_matrix,classification_report

CLASSES=['nondemented','demented']
LABELS=['Nondemented','Demented']
VARIANTS={'clinical':['Sex','Age','EDUC','MMSE'],'clinical_mri':['Sex','Age','EDUC','MMSE','eTIV','nWBV']}
EXPECTED_SHA256='00c4bccbe1c6e378b87c4c89f38a0f2d3f662f7b7f710fe2fa8ed1a3b62841a6'
SEED=42

def fit_variant(data,features,train,test,groups,y):
 x=data[features].to_numpy(dtype=np.float64);trials=[];best=None
 for c in [.01,.1,1,10]:
  scores=[]
  for a,b in StratifiedGroupKFold(4,shuffle=True,random_state=SEED).split(x[train],y[train],groups[train]):
   m=Pipeline([('scale',StandardScaler()),('classifier',LogisticRegression(C=c,class_weight='balanced',max_iter=5000))]).fit(x[train][a],y[train][a])
   scores.append(balanced_accuracy_score(y[train][b],m.predict(x[train][b])))
  score=float(np.mean(scores));trials.append({'C':c,'cv_balanced_accuracy':score})
  if best is None or score>best[0]:best=(score,c)
 model=Pipeline([('scale',StandardScaler()),('classifier',LogisticRegression(C=best[1],class_weight='balanced',max_iter=5000))]).fit(x[train],y[train])
 prediction=model.predict(x[test]);probability=model.predict_proba(x[test])[:,1]
 scaler=model.named_steps['scale'];clf=model.named_steps['classifier']
 weights=(clf.coef_[0]/scaler.scale_);bias=float(clf.intercept_[0]-weights@scaler.mean_)
 margin=x[test]@weights+bias
 assert np.array_equal((margin>0).astype(int),prediction)
 metrics={'accuracy':float(accuracy_score(y[test],prediction)),'balanced_accuracy':float(balanced_accuracy_score(y[test],prediction)),'macro_f1':float(f1_score(y[test],prediction,average='macro')),'roc_auc':float(roc_auc_score(y[test],probability)),'sensitivity':float(((prediction==1)&(y[test]==1)).sum()/(y[test]==1).sum()),'specificity':float(((prediction==0)&(y[test]==0)).sum()/(y[test]==0).sum()),'test_visits':int(len(test)),'test_participants':int(len(set(groups[test]))),'confusion_matrix':confusion_matrix(y[test],prediction,labels=[0,1]).tolist(),'classification_report':classification_report(y[test],prediction,labels=[0,1],target_names=CLASSES,output_dict=True,zero_division=0)}
 ranges={f:[float(data[f].min()),float(data[f].max())] for f in features}
 return model,{'features':features,'weights':weights.tolist(),'bias':bias,'selected_C':best[1],'validation_trials':trials,'ranges':ranges,'metrics':metrics},{'features':x[test].tolist(),'predictions':prediction.tolist(),'margins':margin.tolist()}

def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--csv',type=Path,default=Path('ai/data/oasis_longitudinal.csv'))
 parser.add_argument('--output',type=Path,default=Path('ai/output/longitudinal'))
 parser.add_argument('--publish',type=Path,default=Path('public/models/longitudinal-model.json'))
 parser.add_argument('--fixture',type=Path,default=Path('tests/fixtures/longitudinal-parity.json'))
 args=parser.parse_args()
 digest=hashlib.sha256(args.csv.read_bytes()).hexdigest()
 if digest!=EXPECTED_SHA256:raise ValueError(f'Unexpected dataset hash {digest}; expected the supplied OASIS-2 longitudinal CSV')
 raw=pd.read_csv(args.csv)
 required=['Subject ID','MRI ID','Group','Visit','M/F','Age','EDUC','MMSE','CDR','eTIV','nWBV']
 missing=[c for c in required if c not in raw.columns]
 if missing:raise ValueError(f'Missing columns: {missing}')
 data=raw.dropna(subset=['MMSE','CDR','Age','EDUC','eTIV','nWBV','M/F']).copy()
 if not set(data.CDR).issubset({0,.5,1,2}):raise ValueError('Unexpected CDR labels')
 if not data['M/F'].isin(['M','F']).all():raise ValueError('Unexpected sex codes')
 data['Sex']=(data['M/F']=='M').astype(int)
 if not data.Group.isin(['Demented','Nondemented','Converted']).all():raise ValueError('Unexpected Group values')
 data['target']=np.where(data.Group=='Converted',(data.CDR>0).astype(int),(data.Group=='Demented').astype(int))
 groups=data['Subject ID'].to_numpy();y=data.target.to_numpy()
 # Participant-level holdout: stratify on whether the participant was ever labelled Demented.
 ever=data.groupby('Subject ID').target.max();participants=ever.index.to_numpy()
 rng=np.random.default_rng(SEED);test_participants=set()
 for label in [0,1]:
  ids=participants[ever.to_numpy()==label].copy();rng.shuffle(ids);test_participants|=set(ids[:round(len(ids)*.25)])
 mask=data['Subject ID'].isin(test_participants).to_numpy();train=np.flatnonzero(~mask);test=np.flatnonzero(mask)
 assert not set(groups[train])&set(groups[test])
 args.output.mkdir(parents=True,exist_ok=True);args.publish.parent.mkdir(parents=True,exist_ok=True);args.fixture.parent.mkdir(parents=True,exist_ok=True)
 variants={};fixtures={}
 for name,features in VARIANTS.items():
  model,variant,fixture=fit_variant(data,features,train,test,groups,y)
  variants[name]=variant;fixtures[name]=fixture;joblib.dump(model,args.output/f'{name}.joblib',compress=3)
 metadata={'id':'oasis2-demented-logistic-v2','created_at':datetime.now(timezone.utc).isoformat(),
  'source':{'dataset':'OASIS-2 longitudinal clinical and MRI summary (supplied as dementia_dataset.csv)','official_source':'https://sites.wustl.edu/oasisbrains/home/oasis-2/','sha256':digest},
  'target':'Demented vs Nondemented at the visit, from the Group column; Converted participants labelled by CDR at that visit (0 -> Nondemented, >=0.5 -> Demented)','clinically_validated':False,
  'intended_use':'research classification from documented clinical measures, optionally with MRI volumetrics',
  'source_rows':int(len(raw)),'eligible_visits':int(len(data)),'participants':int(data['Subject ID'].nunique()),
  'train_visits':int(len(train)),'train_participants':int(len(set(groups[train]))),'holdout_visits':int(len(test)),'holdout_participants':int(len(test_participants)),
  'cdr_counts':{str(k):int(v) for k,v in data.CDR.value_counts().sort_index().items()},'group_counts':{str(k):int(v) for k,v in data.Group.value_counts().items()},'label_counts':{CLASSES[i]:int((data.target==i).sum()) for i in [0,1]},
  'split':'fixed 75/25 participant-level holdout stratified by ever-Demented, seed 42; every visit of a participant stays on one side',
  'validation':'four-fold StratifiedGroupKFold by participant within training participants, selecting C by balanced accuracy',
  'excluded_inputs':{'CDR':'it is the label','ASF':'derived from eTIV','SES':'missing for some participants and not routinely known by users','Group':'study grouping derived from CDR over time'},
  'limitations':['Small single-site research cohort of 150 older adults; no external or clinical validation.','Repeated visits of the same people are correlated; holdout is by participant but still small.','Predicts Demented vs Nondemented at the time of the measurements, not future conversion risk.','Very mild, mild and moderate dementia are combined; the model cannot grade severity.','Requires a documented MMSE total; the app memory exercise is not an MMSE.','MRI inputs must come from a volumetric report using OASIS-style eTIV and nWBV definitions.','Do not apply outside the observed input ranges.'],
  'acknowledgements':'Data provided by OASIS-2: Longitudinal: Principal Investigators: D. Marcus, R. Buckner, J. Csernansky, J. Morris; P50 AG05681, P01 AG03991, P01 AG026276, R01 AG021910, P20 MH071616, U24 RR021382. Marcus et al., Journal of Cognitive Neuroscience 22, 2677-2684 (2010).'}
 artifact={'format':'memoraid-longitudinal-logistic-v1','classes':CLASSES,'labels':LABELS,'variants':variants,'metadata':metadata}
 encoded=json.dumps(artifact,indent=2)
 args.publish.write_text(encoded,encoding='utf-8');(args.output/'longitudinal-model.json').write_text(encoded,encoding='utf-8')
 (args.output/'metadata.json').write_text(json.dumps(metadata,indent=2),encoding='utf-8')
 (args.output/'split-manifest.json').write_text(json.dumps({'train':sorted(set(groups[train])),'test':sorted(test_participants)},indent=2),encoding='utf-8')
 args.fixture.write_text(json.dumps(fixtures),encoding='utf-8')
 print(json.dumps({'visits':len(data),'participants':metadata['participants'],'train':[len(train),metadata['train_participants']],'holdout':[len(test),metadata['holdout_participants']],**{n:{'C':v['selected_C'],'metrics':{k:v['metrics'][k] for k in ['accuracy','balanced_accuracy','roc_auc','sensitivity','specificity']}} for n,v in variants.items()}},indent=2),flush=True)

if __name__=='__main__':main()
