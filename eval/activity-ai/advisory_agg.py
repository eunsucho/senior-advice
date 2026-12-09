# 전문가 자문(0~3점)과 baseline 비교과 추천의 A~D 교차 비교. 출력 JSON에는 교수별 원점수가 들어가므로 공개 저장소에 커밋하지 않는다.
import json,sys,statistics as st,zipfile
from xml.etree import ElementTree as ET
W='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
def tables(p):
    root=ET.fromstring(zipfile.ZipFile(p).read('word/document.xml'))
    return [[[''.join(x.text or '' for x in tc.iter(W+'t')).strip() for tc in tr.findall(W+'tc')] for tr in t.iter(W+'tr')] for t in root.iter(W+'tbl')]
ROW2ACT={'해커톤':'ACT_HACK','오픈소스 기여':'ACT_OSS','개인 프로젝트':'ACT_PROJECT','CTF(보안 경진대회)':'ACT_CTF','전공 스터디':'ACT_STUDY','학부연구생(URP)':'ACT_URP','논문 읽기·재현':'ACT_PAPER','연구 세미나':'ACT_SEMINAR','인턴십':'ACT_INTERN','팀 프로젝트':'ACT_TEAM'}
num=lambda s: int(s) if s.strip().isdigit() else None
def load(p):
    t=tables(p); course=[(r[0],r[1],num(r[2]),bool(r[3].strip())) for r in t[1][1:] if not r[0].startswith('(')]
    act={ROW2ACT[r[0]]:(num(r[2]),num(r[3])) for r in t[2][1:] if r[0] in ROW2ACT}
    return course,act
# 회신 평가표(docx)는 공개 레포에 올리지 않는다. 경로는 환경변수로 받는다.
import os
PROF={'P-AI':('인공지능',os.environ['ADV_AI_DOCX'],'S1'),'P-SYS':('시스템',os.environ['ADV_SYS_DOCX'],'S4')}
RES=os.environ.get('RESULTS','eval/activity-ai/results')
out={'professors':{}, 'match':{}}
for k,(field,p,sid) in PROF.items():
    course,act=load(p)
    cs=[c[2] for c in course if c[2] is not None]
    ind=[v[0] for v in act.values() if v[0] is not None]; grd=[v[1] for v in act.values() if v[1] is not None]
    out['professors'][k]={'field':field,'course_answered':f'{len(cs)}/{len(course)}','course_mean':round(st.mean(cs),2),'course_ge2':f'{sum(c>=2 for c in cs)}/{len(cs)}',
        'act_answered':f'{len(ind)}/10 · {len(grd)}/10','act_ind_mean':round(st.mean(ind),2),'act_grad_mean':round(st.mean(grd),2),'courses':course,'acts':act}
    for run in ['r1','r2','r3']:
        d=json.load(open(f'{RES}/activity-0a38f3d-{run}/{sid}.json'))
        rec={'industry':[], 'grad':[]}
        for term,v in d['activities_by_term'].items():
            for per in rec: rec[per]+= [a['activity_id'] for a in v.get(per,[])]
        sc=lambda ids,i: [act[a][i] for a in ids if a in act and act[a][i] is not None]
        A,B=sc(rec['industry'],0),sc(rec['industry'],1); C,D=sc(rec['grad'],0),sc(rec['grad'],1)
        m=lambda x: round(st.mean(x),2) if x else None
        uA,uB=sc(sorted(set(rec['industry'])),0),sc(sorted(set(rec['industry'])),1); uC,uD=sc(sorted(set(rec['grad'])),0),sc(sorted(set(rec['grad'])),1)
        out['match'][f'{k}/{sid}/{run}']={'code':d['result_code'],'industry_recs':rec['industry'],'grad_recs':rec['grad'],
           'A':m(A),'B':m(B),'C':m(C),'D':m(D),'unique':{'A':m(uA),'B':m(uB),'C':m(uC),'D':m(uD)},
           'same_list': sorted(set(rec['industry']))==sorted(set(rec['grad']))}
json.dump(out,open(sys.argv[1],'w'),ensure_ascii=False,indent=1)
for k,v in out['professors'].items(): print(k,{x:y for x,y in v.items() if x not in('courses','acts')})
for k,v in out['match'].items():
    print(k,v['code'],'현직',v['industry_recs'],'연구',v['grad_recs']); print('   A,B,C,D=',v['A'],v['B'],v['C'],v['D'],' unique',v['unique'],' same',v['same_list'])
