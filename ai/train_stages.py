"""Train the dementia-stage research classifier from the OASIS data on Kaggle.

Dataset: https://www.kaggle.com/datasets/jboysen/mri-and-alzheimers (the OASIS-1 cross-sectional and
OASIS-2 longitudinal summary tables). The label is the Clinical Dementia Rating (CDR) a clinician gave:
  CDR 0   -> no dementia
  CDR 0.5 -> very mild dementia (early stage)
  CDR 1-2 -> mild or moderate dementia (only 5 moderate cases exist, too few to separate; none are severe)

Inputs are sex, age and a documented MMSE total. MRI measurements are deliberately not used.
Visits from one participant never appear on both sides of a split. Research use only.
"""
import argparse,hashlib,json
from pathlib import Path
from datetime import datetime,timezone
import numpy as np,pandas as pd
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.metrics import accuracy_score,balanced_accuracy_score,confusion_matrix,recall_score

CLASSES=['none','very_mild','mild_moderate']
LABELS=['No dementia','Very mild dementia (early stage)','Mild or moderate dementia']
FEATURES=['Sex','Age','MMSE']
SEED=42
MIN_AGE=60

def load(longitudinal,cross):
 a=pd.read_csv(longitudinal);b=pd.read_csv(cross)
 first=pd.DataFrame({'id':a['Subject ID'],'Sex':(a['M/F']=='M').astype(int),'Age':a.Age,'MMSE':a.MMSE,'CDR':a.CDR})
 second=pd.DataFrame({'id':b.ID.str.replace(r'_MR\d+$','',regex=True),'Sex':(b['M/F']=='M').astype(int),'Age':b.Age,'MMSE':b.MMSE,'CDR':b.CDR})
 data=pd.concat([first,second]).dropna(subset=['CDR','MMSE','Age'])
 if not set(data.CDR).issubset({0,.5,1,2}):raise ValueError('Unexpected CDR labels')
 return data[data.Age>=MIN_AGE].reset_index(drop=True)

def model():
 return Pipeline([('scale',StandardScaler()),('classifier',LogisticRegression(C=1,class_weight='balanced',max_iter=5000))])

def main():
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--longitudinal',type=Path,default=Path('ai/data/oasis_longitudinal.csv'))
 parser.add_argument('--cross',type=Path,default=Path('ai/data/oasis_cross-sectional.csv'))
 parser.add_argument('--publish',type=Path,default=Path('public/models/stage-model.json'))
 args=parser.parse_args()
 data=load(args.longitudinal,args.cross)
 x=data[FEATURES].to_numpy(float);y=np.select([data.CDR==0,data.CDR==.5],[0,1],2);groups=data.id.to_numpy()
 predicted=np.zeros_like(y)
 for train,test in StratifiedGroupKFold(5,shuffle=True,random_state=SEED).split(x,y,groups):
  predicted[test]=model().fit(x[train],y[train]).predict(x[test])
 metrics={'accuracy':float(accuracy_score(y,predicted)),'balanced_accuracy':float(balanced_accuracy_score(y,predicted)),
  'recall_by_stage':dict(zip(CLASSES,map(float,recall_score(y,predicted,average=None)))),
  'confusion_matrix':confusion_matrix(y,predicted).tolist(),'method':'five-fold cross-validation grouped by participant'}
 final=model().fit(x,y);scaler=final.named_steps['scale'];clf=final.named_steps['classifier']
 weights=clf.coef_/scaler.scale_;bias=clf.intercept_-weights@scaler.mean_
 assert np.array_equal((x@weights.T+bias).argmax(1),final.predict(x))
 artifact={'format':'memoraid-stage-logistic-v1','classes':CLASSES,'labels':LABELS,'features':FEATURES,
  'weights':weights.tolist(),'bias':bias.tolist(),
  'ranges':{f:[float(data[f].min()),float(data[f].max())] for f in ['Age','MMSE']},'metrics':metrics,
  'metadata':{'id':'oasis-stage-logistic-v1','created_at':datetime.now(timezone.utc).isoformat(),
   'source':{'dataset_listing':'https://www.kaggle.com/datasets/jboysen/mri-and-alzheimers','official_source':'https://sites.wustl.edu/oasisbrains/',
    'sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [args.longitudinal,args.cross]}},
   'visits':int(len(data)),'participants':int(data.id.nunique()),'stage_counts':{CLASSES[i]:int((y==i).sum()) for i in range(3)},
   'clinically_validated':False,
   'limitations':['Research cohort of older adults from one centre; no clinical validation.','Needs a professionally documented MMSE total.',
    'Moderate dementia is merged with mild; severe dementia is not represented.']}}
 args.publish.write_text(json.dumps(artifact,indent=2),encoding='utf-8')
 print(json.dumps({'visits':len(data),'participants':artifact['metadata']['participants'],'counts':artifact['metadata']['stage_counts'],**metrics},indent=2))

if __name__=='__main__':main()
