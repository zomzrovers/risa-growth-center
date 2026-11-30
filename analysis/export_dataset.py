import pandas as pd, json, numpy as np, sys
f=sys.argv[1]; out=sys.argv[2]
sheets={'Event':'event','Targets':'targets','Campaigns':'campaigns','Daily Marketing':'daily_marketing','People':'people',
 'Interest and Engagement':'interactions','Registrations':'registrations','Registration History':'registration_history','Check-ins':'checkins'}
drop={'daily_marketing':['campaign_name','owner_name'],'interactions':['person_name','campaign_name','owner_name'],
 'registrations':['person_name','campaign_name','owner_name'],'registration_history':['person_name','campaign_name','owner_name'],
 'checkins':['person_name','campaign_name','owner_name'],'people':['first_campaign_name','owner_name']}
def ser(v):
    if v is None or (isinstance(v,float) and np.isnan(v)) or (v is pd.NaT): return None
    if isinstance(v,pd.Timestamp): return v.strftime('%Y-%m-%dT%H:%M:%S')
    if isinstance(v,(np.integer,)): return int(v)
    if isinstance(v,(np.floating,)): return float(v)
    if isinstance(v,(np.bool_,bool)): return bool(v)
    return v
D={}
for s,k in sheets.items():
    t=pd.read_excel(f,sheet_name=s)
    t=t.drop(columns=[c for c in drop.get(k,[]) if c in t.columns])
    if k=='daily_marketing': t['activity_date']=pd.to_datetime(t.activity_date).dt.strftime('%Y-%m-%d')
    cols=list(t.columns); rows=[[ser(v) for v in r] for r in t.itertuples(index=False)]
    dicts={}
    for i,c in enumerate(cols):
        vals=[r[i] for r in rows]
        if all(isinstance(v,str) or v is None for v in vals):
            u=sorted(set(v for v in vals if v is not None))
            if 0<len(u)<=60 and len(rows)>100:
                ix={v:j for j,v in enumerate(u)}; dicts[c]=u
                for r in rows: r[i]=None if r[i] is None else ix[r[i]]
    D[k]={'cols':cols,'rows':rows,'dicts':dicts}
team=pd.read_excel(f,sheet_name='Campaigns')[['owner_id','owner_name']].drop_duplicates()
D['team']={'cols':['owner_id','owner_name'],'rows':team.values.tolist(),'dicts':{}}
js='window.SOURCE_DATA='+json.dumps(D,separators=(',',':')).replace('<','\\u003c')+';'
open(out,'w').write(js); print(len(js)//1024,'KB')
