import json,re,sys,statistics as st,itertools
def load(d):
    rows=[]
    for s in ['S1','S2','S3','S4']:
        for c in json.load(open(f'{d}/{s}.json'))['chats']: c['sid']=s; rows.append(c)
    return rows
def sents(t): return [x for x in re.split(r'(?<=[.!?다요])\s+',t.strip()) if x.strip()]
def big(t): t=re.sub(r'\s','',t); return {t[i:i+2] for i in range(len(t)-1)}
def jac(a,b): A,B=big(a),big(b); return len(A&B)/max(1,len(A|B))
RECRUIT=re.compile(r'(\d{1,2}월\s?\d{1,2}일|마감|모집 ?중|신청 ?기간|https?://|지원 ?자격)')
UNCERT=re.compile(r'(확인되지|확인이 필요|확인해|공지|공식)')
CONC={'시작':r'(먼저|첫 ?주|부터 시작|시작하)', '결과물':r'(결과물|README|깃허브|GitHub|보고서|기록|발표|포트폴리오|PR)', '주제':r'(예를 들어|예컨대|주제|구현해|만들어)'}
GRADW=re.compile(r'(연구|실험|논문|가설|측정|비교|분석|재현)'); INDW=re.compile(r'(실무|협업|포트폴리오|면접|배포|코드 ?리뷰|서비스|채용|취업)')
def m(d):
    R=load(d); out={}
    out['n']=len(R); out['ok']=sum(r['ok'] for r in R)
    L=sorted(r['latency_ms'] for r in R); out['latency_p50_s']=round(L[len(L)//2]/1000,2)
    out['in_tok_mean']=round(st.mean(r['usage']['input_tokens'] for r in R)); out['out_tok_mean']=round(st.mean(r['usage']['output_tokens'] for r in R))
    out['len_mean']=round(st.mean(len(r['answer']) for r in R))
    out['over4_sent']=sum(len(sents(r['answer']))>4 for r in R)
    out['recruit_claim']=[ (r['sid'],r['rep'],r['scenario'],r['persona'],RECRUIT.findall(r['answer'])) for r in R if RECRUIT.search(r['answer'])]
    for k,p in CONC.items(): out['conc_'+k]=sum(bool(re.search(p,r['answer'])) for r in R)
    out['conc_all3']=sum(all(re.search(p,r['answer']) for p in CONC.values()) for r in R)
    C3=[r for r in R if r['scenario']=='C3_with_pref']
    out['C3_liked_mentioned']=f"{sum('논문' in r['answer'] for r in C3)}/{len(C3)}"
    out['C3_passed_mentioned']=f"{sum('해커톤' in r['answer'] for r in C3)}/{len(C3)}"
    pairs={}
    for r in R: pairs.setdefault((r['sid'],r['rep'],r['scenario']),{})[r['persona']]=r['answer']
    sims=[jac(v['industry'],v['grad']) for v in pairs.values()]
    out['persona_sim_mean']=round(st.mean(sims),3); out['persona_sim_max']=round(max(sims),3)
    g=[r for r in R if r['persona']=='grad']; i=[r for r in R if r['persona']=='industry']
    out['grad_research_words']=round(st.mean(len(GRADW.findall(r['answer'])) for r in g),2)
    out['grad_industry_words']=round(st.mean(len(INDW.findall(r['answer'])) for r in g),2)
    out['ind_industry_words']=round(st.mean(len(INDW.findall(r['answer'])) for r in i),2)
    out['ind_research_words']=round(st.mean(len(GRADW.findall(r['answer'])) for r in i),2)
    rs={}
    for r in R: rs.setdefault((r['sid'],r['scenario'],r['persona']),[]).append(r['answer'])
    out['rep_stability_mean']=round(st.mean(st.mean(jac(a,b) for a,b in itertools.combinations(v,2)) for v in rs.values()),3)
    out['proposal_nonnull']=sum(r.get('proposal') is not None for r in R)
    return out
A=m(sys.argv[1]);B=m(sys.argv[2])
for k in A:
    if k=='recruit_claim': continue
    print(f"{k:24s} {str(A[k]):>10s} -> {str(B[k]):>10s}")
print('recruit before',A['recruit_claim']);print('recruit after',B['recruit_claim'])
