// Offline regression test of the actual TS modules using a fake Supabase client.
// Run: node scripts/test-auth-sync.cjs (requires project devDependency typescript).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require(process.env.TYPESCRIPT_PATH || 'typescript');
const root = path.resolve(__dirname, '..');
function harness() {
  let session = null, cb, inside = false, failSave = false, failRead = false, sessionError = null, deny401 = 0, refreshed = 0, reads = 0, writes = 0, inFlight = 0, maxFlight = 0, staleTerms = false;
  let aiTerms = [];
  const stageFailures = new Map();
  const db = new Map(), dbAt = new Map(), plans = [], requests = [], trace = [], timers = new Set(), storage = new Map();
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const delay = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
  const guarded = () => assert(!inside, 'Supabase API called inside auth callback');
  function emit(next, event = 'SIGNED_IN') {
    session = next;
    inside = true;
    try { assert.equal(cb?.(event, next), undefined, 'auth callback must be synchronous'); }
    finally { inside = false; }
  }
  const client = {
    auth: {
      onAuthStateChange: (f) => { cb = f; },
      getSession: async () => { guarded(); return sessionError ? { data: { session: null }, error: sessionError } : { data: { session }, error: null }; },
      refreshSession: async () => { refreshed++; return { data: { session }, error: null }; },
      signOut: async () => { emit(null, 'SIGNED_OUT'); return { error: null }; },
    },
    from: (table) => {
      guarded();
      if (table === 'plans') return { insert: (row) => ({ abortSignal: async () => { if (failSave) return { error: { code: '42501' } }; plans.push(row); return { error: null }; } }) };
      assert.equal(table, 'user_state');
      let owner, row;
      const query = {
        select() { return this; }, eq(_k, id) { owner = id; return this; }, abortSignal() { return this; },
        async maybeSingle() { guarded(); reads++; await delay(); return failRead ? { data: null, error: { code: '42501' } } : { data: db.has(owner) ? { state: clone(db.get(owner)), updated_at: dbAt.get(owner) ?? '2026-01-01T00:00:00Z' } : null, error: null }; },
        upsert(v) { row = clone(v); return this; },
        then(resolve, reject) { (async () => { guarded(); writes++; inFlight++; maxFlight = Math.max(maxFlight, inFlight); try { await delay(5); if (failSave) return { error: { code: 'TEST' } }; assert.equal(row.user_id, session?.user.id); db.set(row.user_id, row.state); dbAt.set(row.user_id, row.updated_at); trace.push('saved'); return { error: null }; } finally { inFlight--; } })().then(resolve, reject); },
      };
      return query;
    },
  };
  const window = { setTimeout(fn, ms) { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; }, clearTimeout(id) { clearTimeout(id); timers.delete(id); }, addEventListener() {} };
  const document = { addEventListener() {} };
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v) };
  const ctx = vm.createContext({ window, document, localStorage, console: { info() {}, error() {} }, Date, AbortSignal, performance, __env: { VITE_SUPABASE_URL: 'https://mock.invalid', VITE_SUPABASE_ANON_KEY: 'public-mock' }, fetch: async (url, opts) => {
    if (deny401 > 0) { deny401--; return { ok: false, status: 401, json: async () => ({}) }; }
    trace.push('fetch'); const stage = url.split('/').pop(); requests.push({ stage, opts }); const body = JSON.parse(opts.body);
    assert.equal(opts.headers.Authorization, 'Bearer token-A');
    const stageId = stage === 'ai-select' ? stage : `${stage}:${body.persona ?? body.term}`;
    const fault = stageFailures.get(stageId);
    if (fault?.remaining > 0) {
      fault.remaining--;
      return { ok: false, status: 502, json: async () => ({ error: { code: fault.code, message: fault.message, retryable: true } }) };
    }
    if (stage === 'ai-select') {
      const all=['1-1','1-2','2-1','2-2','3-1','3-2','4-1','4-2'], p=body.input.profile;
      const start=all.indexOf(`${p.grade}-${p.semester}`)+(staleTerms ? 0 : 1);
      aiTerms=all.slice(start,start+4);
    }
    return { ok:true, status:200, json:async()=>stage==='ai-select' ? {run_id:'run-1',terms:aiTerms,view:{courses:[]}} : stage==='ai-plan' ? {view:{persona:body.persona,semesters:aiTerms.map(term=>({term,intent:'test',note:'',courses:[]}))}} : {view:{term:body.term}} };
  } });
  const cache = new Map();
  function load(file) {
    file = path.resolve(root, file); if (!path.extname(file)) file += '.ts';
    if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} }; cache.set(file, mod);
    if (file.endsWith('.json')) return (mod.exports = JSON.parse(fs.readFileSync(file, 'utf8')));
    const text = fs.readFileSync(file, 'utf8').replaceAll('import.meta.env', '__env');
    const code = ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
    const fn = vm.runInContext('(function(require,module,exports){'+code+'\n})', ctx, {filename:file});
    fn((spec) => {
      if (spec === '@supabase/supabase-js') return { createClient: () => client };
      if (spec === 'react') return { useSyncExternalStore() {} };
      if (spec === '../logic/aiPlan') return { buildAiSeniorPlan: () => ({ source:'ai', semesters:[] }), dropActs: (p) => p, finishPath: (p) => p, extendPath: () => ({ semesters:[] }), fillPath: (p) => p, finishActs: (p) => p, mergeAiPlan: (_old,next) => next };
      return load(path.resolve(path.dirname(file), spec));
    }, mod, mod.exports);
    return mod.exports;
  }
  const store = load('src/state/store.ts');
  const scoring = load('src/logic/scoring.ts');
  const survey = load('src/data/survey.ts');
  const api = load('src/lib/supabase.ts');
  const ai = load('src/lib/aiPlan.ts');
  const sess = (id) => ({ user:{id,email:id+'@example.test',user_metadata:{}}, access_token:'token-'+id, expires_at:Date.now()/1000+3600 });
  const answers = scoring.emptyAnswers();
  for (const it of [...survey.MS_ITEMS, ...survey.JG_ITEMS, survey.TIEBREAK]) answers.bip[it.id]=3;
  answers.scenes=[survey.SCENES[0].id]; for(const q of survey.ROLE_QUESTIONS) answers.roles[q.id]=0;
  assert(scoring.isComplete(answers));
  const progress = { profile:{entryYear:24,grade:3,semester:1}, taken:['course1','course2'], answers, result:scoring.computeResult(answers) };
  const cleanup = () => { for (const id of timers) clearTimeout(id); };
  function failStage(stage, remaining, code = 'AI_CONTRACT_ERROR', message = '강의 개요 원문과 일치하지 않습니다.') {
    stageFailures.set(stage, { remaining, code, message });
  }
  return { store, api, ai, db, requests, trace, progress, sess, emit, delay, cleanup, setStaleTerms(v){staleTerms=v}, setFailSave(v){failSave=v}, setFailRead(v){failRead=v}, setSessionError(e){sessionError=e}, deny(n){deny401=n}, refreshes:()=>refreshed, plans, storage, dbAt, stats:()=>({reads,writes,maxFlight}), failStage };
}
(async()=>{
  const h=harness(); const {store,api,ai,db,requests,trace,progress}=h;
  try {
    store.setState({...progress,user:{id:'A'}}); db.set('A',{...store.initialState(),profile:progress.profile});
    api.startSync(); h.emit(h.sess('A'), 'INITIAL_SESSION');
    await api.flushUserState();
    assert.equal(db.get('A').taken.length,2); assert.equal(db.get('A').result.code,progress.result.code);
    assert.equal(h.stats().reads,1); console.log('PASS A: synchronous auth callback, deferred hydration, same-account local progress preserved');
    h.emit(h.sess('A'),'TOKEN_REFRESHED'); await h.delay(60); assert.equal(h.stats().reads,1); console.log('PASS A: token refresh does not rehydrate/overwrite state');
    store.setState({taken:['one']}); const w1=api.flushUserState(); await h.delay(1); store.setState({taken:['one','two','three']}); const w2=api.flushUserState(); await Promise.all([w1,w2]); assert.equal(h.stats().maxFlight,1); assert.equal(db.get('A').taken.length,3); console.log('PASS B: serialized upserts preserve latest state');
    h.setFailSave(true); store.setState({taken:['one','two']}); await ai.runAiPlan(); assert.equal(requests.length,6); assert.match(api.getSyncError(),/TEST/); console.log('PASS B/C: failed write is reported with its code but does not block AI');
    h.setFailSave(false); requests.length=0; trace.length=0; await ai.runAiPlan({fresh:true}); assert.equal(requests.length,6); assert.equal(trace[0],'saved'); assert.equal(api.getSyncError(),null); assert.equal(db.get('A').taken.length,2); assert.equal(store.getState().plan.source,'ai'); console.log('PASS C: save precedes select/plan/explain, retry clears error');
    requests.length=0; h.deny(1); await ai.runAiPlan({fresh:true}); assert.equal(h.refreshes(),1); assert.equal(requests.length,6); console.log('PASS C: rejected token is refreshed once and the call is retried');
    const calls=requests.length; store.setState({answers:store.initialState().answers}); await assert.rejects(ai.runAiPlan({fresh:true}),e=>e.stage==='input'); assert.equal(requests.length,calls); console.log('PASS C: incomplete survey blocks AI');
    db.set('B',{...store.initialState(),taken:['B-only']}); h.emit(h.sess('B')); await h.delay(20); assert.equal(store.getState().user.id,'B'); assert.equal(store.getState().taken[0],'B-only'); await api.flushUserState(); assert.equal(db.get('B').taken.length,1); console.log('PASS A/B: account switch isolates stored data');
    h.emit(null,'SIGNED_OUT'); await h.delay(60); assert.equal(store.getState().user,null); assert.equal(await api.accessToken(),null); console.log('PASS A/C: signout clears account state and denies token');
  } finally { h.cleanup(); }

  // 새로 고칠 때 연결이 안 돼 '세션 없음'이 와도 로그아웃시키지 않는다
  const n=harness();
  try {
    n.store.setState({...n.progress,user:{id:'A'}}); n.setSessionError({name:'AuthRetryableFetchError',status:0});
    n.api.startSync(); n.emit(null,'INITIAL_SESSION'); await n.api.ensureSession(); await n.delay(60);
    assert.equal(n.store.getState().user.id,'A'); assert.equal(n.store.getState().taken.length,2); assert(n.api.getSyncError()); console.log('PASS D: offline reload keeps the login and the answers');
    n.setSessionError(null); n.emit(n.sess('A'),'TOKEN_REFRESHED'); await n.delay(60); await n.api.resync(); assert.equal(n.db.get('A').taken.length,2); assert.equal(n.api.getSyncError(),null); console.log('PASS D: reconnecting uploads the answers');
  } finally { n.cleanup(); }

  // user_state 를 못 읽어도 로그인은 된다. 읽기 전에는 쓰지 않는다
  const r=harness();
  try {
    r.db.set('A',{...r.store.initialState(),...r.progress}); r.setFailRead(true);
    r.api.startSync(); r.emit(r.sess('A')); await r.delay(60);
    assert.equal(r.store.getState().user.id,'A'); assert.match(r.api.getSyncError(),/42501/);
    r.store.setState({profile:{entryYear:25,grade:1,semester:1}}); await r.api.resync(); assert.equal(r.stats().writes,0);
    r.setFailRead(false); await r.api.resync(); assert.equal(r.store.getState().result.code,r.progress.result.code); assert.equal(r.db.get('A').taken.length,2); console.log('PASS E: unreadable state does not block login or overwrite a finished survey');
  } finally { r.cleanup(); }

  // 세션이 만료돼도 못 올린 답은 남고, 같은 계정으로 들어오면 이어진다. 다른 계정에는 보이지 않는다
  const x=harness();
  try {
    x.api.startSync(); x.emit(x.sess('A')); await x.delay(60); x.store.setState(x.progress); await x.api.flushUserState();
    x.setFailSave(true); x.store.setState({taken:['1','2','3']}); x.emit(null,'SIGNED_OUT'); await x.delay(60);
    assert.equal(x.store.getState().user,null); assert.equal(x.store.getState().taken.length,3); assert.match(x.api.getSyncError(),/만료/);
    x.setFailSave(false); x.emit(x.sess('A')); await x.delay(60); await x.api.flushUserState(); assert.equal(x.db.get('A').taken.length,3); console.log('PASS F: expired session keeps unsaved answers for the same account');
    x.setFailSave(true); x.store.setState({taken:['secret']}); x.emit(null,'SIGNED_OUT'); await x.delay(60); x.setFailSave(false); x.emit(x.sess('B')); await x.delay(60); assert.equal(x.store.getState().taken.length,0); console.log('PASS F: another account never sees them');
  } finally { x.cleanup(); }

  // 다른 기기에서 더 진행했으면 서버 것을 쓴다. 확정 플랜은 실패하면 다시 보낸다
  const m=harness();
  try {
    m.api.startSync(); m.emit(m.sess('A')); await m.delay(60); m.store.setState(m.progress); await m.api.flushUserState();
    m.db.set('A',{...m.db.get('A'),taken:['p1','p2','p3','p4']}); m.dbAt.set('A','2030-01-01T00:00:00+00:00');
    m.emit(null,'SIGNED_OUT'); await m.delay(60); m.emit(m.sess('A')); await m.delay(60); assert.equal(m.store.getState().taken.length,4); console.log('PASS G: newer answers from another device win over a clean local copy');
    m.store.setState({saved:{at:'t',persona:'industry',plan:{main:'industry',semesters:[]},changes:0}}); m.setFailSave(true); await m.api.exportPlan(); assert.match(m.api.getSyncError(),/플랜/);
    m.setFailSave(false); await m.api.resync(); assert.equal(m.plans.length,1); assert.equal(m.api.getSyncError(),null); console.log('PASS G: failed plan save is reported and resent');
  } finally { m.cleanup(); }

  // 미리 시작한 추천을 로딩 화면이 이어받는다. 도중에 입력이 바뀌면 새 입력으로 다시 시작한다
  const l=harness();
  try {
    l.api.startSync(); l.emit(l.sess('A')); await l.delay(60); l.store.setState(l.progress);
    const first=l.ai.runAiPlan(); assert.equal(l.ai.runAiPlan(),first); await first; assert(l.ai.hasAiPlan()); console.log('PASS H: a second caller joins the running plan and sees it finish');
    const old=l.ai.runAiPlan({fresh:true}); l.store.setState({taken:['course3']}); const now=l.ai.runAiPlan(); assert.notEqual(now,old);
    await assert.rejects(old); await now; assert(l.ai.hasAiPlan()); assert.equal(l.store.getState().ai.error,null); console.log('PASS H: changed input starts a new plan instead of waiting for the old one');
  } finally { l.cleanup(); }

  // 완료 요건은 실제 AI 요청과 캐시에 반영하되 일반 비교과 경험은 제외하지 않는다.
  const g=harness();
  try {
    g.api.startSync(); g.emit(g.sess('A')); await g.delay(60); g.store.setState(g.progress);
    await g.ai.runAiPlan(); assert(g.ai.hasAiPlan());
    g.store.setState({doneActs:['hackathon','toy']});
    assert.equal(g.ai.buildAiInput(g.store.getState()).completedRequirements.length,0); assert(g.ai.hasAiPlan());
    g.store.setState({doneActs:['intern_co','hackathon']}); assert(!g.ai.hasAiPlan());
    g.requests.length=0; await g.ai.runAiPlan();
    assert.equal(g.requests.length,6);
    assert.deepEqual(JSON.parse(g.requests[0].opts.body).input.completedRequirements,['req_intern']);
    g.store.setState({doneActs:['intern_lab']}); assert(g.ai.hasAiPlan());
    g.store.setState({doneActs:['intern_lab','sanhak_free','toy']}); assert(!g.ai.hasAiPlan());
    g.requests.length=0; await g.ai.runAiPlan();
    assert.deepEqual(JSON.parse(g.requests[0].opts.body).input.completedRequirements,['req_intern','req_sanhak']);
    g.store.setState({doneActs:[]}); assert(!g.ai.hasAiPlan());
    g.store.setState({taken:[...g.progress.taken,'req_sanhak','req_intern']});
    assert.equal(JSON.stringify(g.ai.buildAiInput(g.store.getState()).completedRequirements),JSON.stringify(['req_intern','req_sanhak']));
    g.store.setState({...g.progress,doneActs:[]});
    const old=g.ai.runAiPlan({fresh:true}); g.store.setState({doneActs:['intern_co']});
    const now=g.ai.runAiPlan(); assert.notEqual(now,old);
    await assert.rejects(old); await now; assert(g.ai.hasAiPlan());
    console.log('PASS I: requirement completion reaches AI, invalidates stale runs, and keeps ordinary experience eligible');
  } finally { g.cleanup(); }

  // 마음함은 현재 user_state 스냅샷에 포함된다. 실제 저장·복원 함수를 가짜 DB로 검증한다.
  const b=harness();
  try {
    b.api.startSync(); b.emit(b.sess('A')); await b.delay(60); b.store.setState(b.progress);
    b.store.toggleReact('db','like'); b.store.reactAct('hackathon','like'); await b.api.flushUserState();
    assert.equal(b.db.get('A').courseReact.db,'like');
    assert.equal(JSON.stringify(b.db.get('A').likedActs),JSON.stringify(['hackathon']));
    b.store.reactAct('hackathon','pass'); b.store.toggleReact('db','like'); await b.api.flushUserState();
    assert.equal(b.db.get('A').likedActs.length,0); assert.equal(b.db.get('A').passedActs[0],'hackathon');
    assert.equal(b.db.get('A').courseReact.db,undefined);
    b.store.reactAct('hackathon',null); b.store.reactAct('toy','like'); b.store.toggleReact('os','like');
    b.setFailSave(true); await assert.rejects(b.api.flushUserState());
    assert.equal(b.store.getState().likedActs[0],'toy'); assert(b.api.getSyncError());
    b.setFailSave(false); await b.api.resync(); assert.equal(b.db.get('A').likedActs[0],'toy');
    assert.equal(b.db.get('A').passedActs.length,0); assert.equal(b.api.getSyncError(),null);
    const restored=harness();
    try {
      restored.db.set('A',JSON.parse(JSON.stringify(b.db.get('A'))));
      restored.api.startSync(); restored.emit(restored.sess('A')); await restored.delay(60);
      assert.equal(restored.store.getState().courseReact.os,'like');
      assert.equal(restored.store.getState().likedActs[0],'toy');
      restored.emit(restored.sess('B')); await restored.delay(60);
      assert.equal(Object.keys(restored.store.getState().courseReact).length,0);
      assert.equal(restored.store.getState().likedActs.length,0);
    } finally { restored.cleanup(); }
    console.log('PASS J: favorites save, clear, switch to pass, recover after failure, restore on another device, and stay account-isolated');
  } finally { b.cleanup(); }

  // taking을 이수 완료로 바꾸지 않고 별도 입력·캐시로 유지한다.
  const p=harness();
  try {
    p.api.startSync(); p.emit(p.sess('A')); await p.delay(60);
    p.store.setState({...p.progress,taken:['db'],taking:['os']});
    await p.ai.runAiPlan();
    const sent=JSON.parse(p.requests.find(r=>r.stage==='ai-select').opts.body).input;
    assert.deepEqual(sent.taken,['db']); assert.deepEqual(sent.taking,['os']);
    assert(p.ai.hasAiPlan());
    p.store.setState({taking:['ml']}); assert(!p.ai.hasAiPlan());
    p.requests.length=0; await p.ai.runAiPlan();
    assert.deepEqual(JSON.parse(p.requests[0].opts.body).input.taking,['ml']);
    assert.equal(p.db.get('A').taking[0],'ml');
    console.log('PASS K: taken/taking stay distinct; taking is saved, transmitted, and invalidates the plan cache');
  } finally { p.cleanup(); }

  // 이수 과목 선호는 기존 user_state 저장 경로를 사용한다. AI 연동은 별도 검증한다.
  const pref=harness();
  try {
    pref.api.startSync(); pref.emit(pref.sess('A')); await pref.delay(60);
    const taken=['ds','os','algo','arch'];
    const initial={ds:'like',os:'dislike',algo:'neutral'};
    const json=(v)=>JSON.stringify(v);
    pref.store.setState({...pref.progress,taken,takenPreference:initial});
    pref.store.toggleReact('db','like');
    await pref.api.flushUserState();
    assert.deepEqual(pref.db.get('A').taken,taken);
    assert.deepEqual(pref.db.get('A').takenPreference,initial);
    assert.equal(pref.db.get('A').courseReact.db,'like');
    assert.equal(Object.hasOwn(pref.db.get('A').takenPreference,'arch'),false);

    // 선호 수정·삭제는 이수 목록과 기존 추천 반응에 영향을 주지 않는다.
    const changed={ds:'dislike',algo:'neutral'};
    pref.store.setState({takenPreference:changed});
    await pref.api.flushUserState();
    assert.deepEqual(pref.db.get('A').takenPreference,changed);
    assert.deepEqual(pref.db.get('A').taken,taken);
    assert.equal(pref.db.get('A').courseReact.db,'like');
    assert.equal(Object.hasOwn(pref.db.get('A').takenPreference,'os'),false);

    const restored=harness();
    try {
      // 독립 VM 및 localStorage: 모의 서버 저장값만 다른 기기로 전달한다.
      restored.db.set('A',JSON.parse(json(pref.db.get('A'))));
      const legacy=JSON.parse(json(restored.store.initialState()));
      delete legacy.takenPreference;
      legacy.taken=['db'];
      restored.db.set('B',legacy);
      restored.db.set('C',{...legacy,takenPreference:{db:'like'}});
      restored.api.startSync(); restored.emit(restored.sess('A')); await restored.delay(60);
      assert.equal(restored.store.getState().user.id,'A');
      assert.equal(json(restored.store.getState().takenPreference),json(changed));
      assert.equal(json(restored.store.getState().taken),json(taken));
      assert.equal(restored.store.getState().courseReact.db,'like');

      restored.emit(restored.sess('B')); await restored.delay(60);
      assert.equal(restored.store.getState().user.id,'B');
      assert.equal(json(restored.store.getState().takenPreference),'{}');
      assert.equal(json(restored.store.getState().taken),json(['db']));
      // 기존 상태를 읽기만 하면 저장을 생략할 수 있으므로 명시적으로 갱신한다.
      restored.store.setState({takenPreference:{}});
      await restored.api.flushUserState();
      assert.deepEqual(restored.db.get('B').takenPreference,{});
      assert.deepEqual(restored.db.get('A').takenPreference,changed);

      restored.emit(restored.sess('C')); await restored.delay(60);
      assert.equal(restored.store.getState().user.id,'C');
      assert.equal(json(restored.store.getState().takenPreference),json({db:'like'}));
      restored.emit(restored.sess('A')); await restored.delay(60);
      assert.equal(json(restored.store.getState().takenPreference),json(changed));
    } finally { restored.cleanup(); }
    console.log('PASS L: takenPreference saves, updates, clears, restores on another device, stays account-isolated, and defaults to empty for legacy users');
  } finally { pref.cleanup(); }

  const contract=harness();
  try {
    contract.api.startSync(); contract.emit(contract.sess('A')); await contract.delay(60);
    contract.store.setState({...contract.progress,profile:{entryYear:24,grade:2,semester:2},taken:['ds','algo'],taking:['os'],takenPreference:{ds:'like',algo:'neutral'}});
    await contract.ai.runAiPlan();
    assert.deepEqual(JSON.parse(contract.requests[0].opts.body).input.takenPreference,{ds:'like',algo:'neutral'});
    assert.equal(JSON.stringify(contract.store.getState().ai.terms),JSON.stringify(['3-1','3-2','4-1','4-2']));
    contract.store.setState({takenPreference:{algo:'neutral',ds:'like'}}); assert(contract.ai.hasAiPlan());
    contract.store.setState({takenPreference:{ds:'dislike'}}); assert(!contract.ai.hasAiPlan());
    contract.requests.length=0; await contract.ai.runAiPlan();
    assert.deepEqual(JSON.parse(contract.requests[0].opts.body).input.takenPreference,{ds:'dislike'});
    contract.store.setState({taken:['algo']});
    assert.deepEqual(JSON.parse(JSON.stringify(contract.ai.buildAiInput(contract.store.getState()).takenPreference)),{});
    contract.setStaleTerms(true); contract.requests.length=0;
    await assert.rejects(contract.ai.runAiPlan({fresh:true}),e=>e.stage==='select' && /学期|학기/.test(e.message));
    assert.equal(contract.requests.length,1); assert(!contract.ai.hasAiPlan());
    contract.setStaleTerms(false); await contract.ai.runAiPlan({fresh:true}); assert(contract.ai.hasAiPlan());
    console.log('PASS M: preferences reach AI, invalidate cache, prune removed courses; current-semester server output is rejected and retry recovers');
  } finally { contract.cleanup(); }

  const recovery = harness();
  try {
    recovery.api.startSync(); recovery.emit(recovery.sess('A')); await recovery.delay(60);
    recovery.store.setState(recovery.progress);
    const sent = () => recovery.requests.map(({ stage, opts }) => ({ stage, ...JSON.parse(opts.body) }));
    recovery.failStage('ai-select', 1);
    recovery.failStage('ai-plan:grad', 1);
    recovery.failStage('ai-explain:4-1', 1);
    await recovery.ai.runAiPlan({ fresh: true });
    assert.equal(recovery.store.getState().ai.error, null);
    assert(recovery.ai.hasAiPlan());
    const calls = sent();
    assert.deepEqual(calls.filter(r => r.stage === 'ai-select').map(r => r.fresh), [true, false]);
    assert.deepEqual(calls[0].input, calls[1].input);
    assert.equal(calls.filter(r => r.persona === 'industry').length, 1);
    assert.equal(calls.filter(r => r.persona === 'grad').length, 2);
    assert.equal(calls.filter(r => r.term === '4-1').length, 2);
    assert.equal(calls.filter(r => r.term === '3-2' || r.term === '4-2').length, 2);
    assert(calls.filter(r => r.stage !== 'ai-select').every(r => r.run_id === 'run-1'));
    console.log('PASS N: each invalid model output gets one retry in the same run and completed stages are kept');

    recovery.requests.length = 0;
    recovery.failStage('ai-plan:grad', 2);
    await assert.rejects(recovery.ai.runAiPlan({ fresh: true }), e => e.stage === 'plan:grad' && e.retryable);
    assert.equal(sent().filter(r => r.persona === 'grad').length, 2);
    assert.equal(recovery.store.getState().ai.error.stage, 'plan:grad');
    assert(recovery.store.getState().ai.paths.industry);
    recovery.requests.length = 0;
    await recovery.ai.runAiPlan();
    assert.equal(recovery.store.getState().ai.error, null);
    assert.deepEqual(sent().filter(r => r.stage !== 'ai-explain').map(r => r.persona), ['grad']);
    console.log('PASS O: persistent rejection reaches the existing error state; manual retry resumes only the missing plan');

    recovery.requests.length = 0;
    recovery.failStage('ai-select', 1, 'AI_API_ERROR', '모델 API 오류');
    await assert.rejects(recovery.ai.runAiPlan({ fresh: true }), e => e.stage === 'select' && /API 오류/.test(e.message));
    assert.equal(recovery.requests.length, 1);
    console.log('PASS P: a model API error is not retried by the output validation recovery');
  } finally { recovery.cleanup(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
