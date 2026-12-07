import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { SeniorPlan } from '../logic/plan';
import { getState, initialState, migrateLegacyFields, onPersist, setState, type AppState } from '../state/store';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Supabase 설정이 없으면 데모 모드 (브라우저에만 저장, 예시 선배 답변) */
export const LIVE = Boolean(url && anon);
export const supabase: SupabaseClient | null = LIVE ? createClient(url!, anon!, { auth: { persistSession: true, detectSessionInUrl: true, storageKey: 'seonbae:auth' } }) : null;
export const FUNCTIONS_URL = LIVE ? `${url}/functions/v1` : '';

// 인증 콜백은 동기적으로 끝내고, DB 작업은 다음 task에서 처리한다.
let currentSession: Session | null = null;
let authKnown = false;
let authEpoch = 0;
let hydratedOwner: string | null = null;
let hydrating: { owner: string; epoch: number; promise: Promise<void> } | null = null;
let started = false;
/** 이 탭에서 로그아웃을 눌렀는지. 아니면 세션이 만료된 것이다 */
let leaving = false;
/** 서버에 아직 못 올린 확정 플랜 */
let pendingPlan: Record<string, unknown> | null = null;
let revision = 0;
let savedRevision = -1;
let timer: number | undefined;
let retryCount = 0;
let writeTail: Promise<void> = Promise.resolve();
let syncError: string | null = null;
const syncListeners = new Set<() => void>();
export const getSyncError = () => syncError;
export function subscribeSyncError(listener: () => void) {
  syncListeners.add(listener);
  return () => { syncListeners.delete(listener); };
}
function reportSyncError(message: string | null) {
  if (syncError === message) return;
  syncError = message;
  syncListeners.forEach((listener) => listener());
}

// 이 기기의 진행이 누구 것이고 서버와 어디까지 맞았는지. 로그아웃되거나 새로 고쳐도 남는다.
interface SyncMark { owner: string; at: string | null; dirty: boolean }
const MARK = 'seonbae:sync';
function readMark(): SyncMark | null {
  try { return JSON.parse(localStorage.getItem(MARK) ?? 'null') as SyncMark | null; } catch { return null; }
}
function writeMark(mark: SyncMark) {
  try { localStorage.setItem(MARK, JSON.stringify(mark)); } catch { /* 저장소를 못 쓰면 이 탭에서만 유지 */ }
}
/** 서버에서 온 값이나 로그인 표시만 바꿀 때. 사용자가 고친 것으로 치지 않는다 */
let quiet = false;
function setQuietly(patch: Partial<AppState>) {
  quiet = true;
  try { setState(patch); } finally { quiet = false; }
}

/** 화면에 같이 보여 줄 오류 코드 (권한 오류 42501 처럼 원인을 바로 알 수 있게) */
const codeOf = (e: unknown) => { const c = (e as { code?: unknown } | null)?.code; return c ? ` (${String(c)})` : ''; };
const isOffline = (e: unknown) => (e as { name?: string } | null)?.name === 'AuthRetryableFetchError' || (e as { status?: number } | null)?.status === 0;

function withDeadline<T>(promise: Promise<T>, ms = 10000): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = window.setTimeout(() => reject(new Error('로그인 세션 확인 시간이 초과됐어요. 다시 시도해 주세요.')), ms);
    promise.then((value) => { window.clearTimeout(id); resolve(value); }, (error) => { window.clearTimeout(id); reject(error); });
  });
}

function acceptSession(session: Session | null) {
  const next = session && !session.user.is_anonymous ? session : null;
  const changed = !authKnown || currentSession?.user.id !== next?.user.id;
  currentSession = next;
  authKnown = true;
  if (changed) {
    authEpoch++;
    hydratedOwner = null;
    savedRevision = -1;
    retryCount = 0;
    window.clearTimeout(timer);
  }
  return authEpoch;
}

function assertOwner(owner: string, epoch: number) {
  if (epoch !== authEpoch || currentSession?.user.id !== owner || getState().user?.id !== owner) {
    throw new Error('로그인 계정이 바뀌었어요. 다시 로그인한 뒤 시도해 주세요.');
  }
}

/** getSession은 인증 콜백 밖에서만 호출한다. anon key로 인증 실패를 숨기지 않는다. */
export async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  const owner = getState().user?.id;
  if (!owner || getState().user?.demo) return null;
  // 이미 받은 유효한 토큰을 재사용해 병렬 AI 단계의 세션 잠금 경쟁을 줄인다.
  if (currentSession?.user.id === owner && (currentSession.expires_at ?? 0) > Date.now() / 1000 + 60) return currentSession.access_token;
  const epoch = authEpoch;
  const { data, error } = await withDeadline(supabase.auth.getSession());
  if (error) throw new Error(isOffline(error) ? '서버에 연결하지 못했어요. 네트워크를 확인해 주세요.' : '로그인이 만료됐어요. 다시 로그인해 주세요.');
  if ((epoch !== authEpoch && currentSession?.user.id !== owner) || getState().user?.id !== owner) throw new Error('로그인 계정이 바뀌었어요.');
  if (!data.session || data.session.user.is_anonymous || data.session.user.id !== owner) return null;
  acceptSession(data.session);
  return data.session.access_token;
}

export async function requireAccessToken(): Promise<string> {
  const token = await accessToken();
  if (!token) throw new Error('로그인 세션이 없거나 만료됐어요. 다시 로그인해 주세요.');
  return token;
}

/** Edge Function 호출. 서버가 토큰을 거절하면(401) 한 번만 새로 받아 다시 보낸다 */
export async function callFunction(name: string, init: { body: string; signal?: AbortSignal }): Promise<Response> {
  const send = (token: string) =>
    fetch(`${FUNCTIONS_URL}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: anon! },
      ...init,
    });
  const owner = getState().user?.id;
  const res = await send(await requireAccessToken());
  if (res.status !== 401 || !supabase) return res;
  const { data } = await withDeadline(supabase.auth.refreshSession()).catch(() => ({ data: { session: null } }));
  if (!data.session || data.session.user.id !== owner) return res;
  acceptSession(data.session);
  return send(data.session.access_token);
}

/** 현재 앱은 로그인 필수. 시작 시 익명 세션을 새로 만들지 않는다. */
export async function ensureSession() {
  if (!supabase) return;
  const epoch = authEpoch;
  try {
    // 만료된 토큰이면 여기서 새로 받는다. 연결이 나쁘면 라이브러리가 30초쯤 되풀이한다
    const { data, error } = await withDeadline(supabase.auth.getSession(), 60000);
    if (epoch !== authEpoch) return;
    if (error && isOffline(error)) throw error;
    // 연결 문제가 아니라면 세션이 정말 없는 것이다
    acceptSession(data.session);
    await reconcileSession(authEpoch);
  } catch {
    // 연결이 안 된다고 로그아웃시키거나 진행을 지우지 않는다. 다시 연결되면 resync 가 이어 간다
    if (epoch === authEpoch && getState().user) reportSyncError('서버에 연결하지 못했어요. 답은 이 기기에 남아 있어요.');
  }
}

/** 학교(구글) 로그인이 서버에서 켜져 있는지. 꺼져 있으면 버튼을 보여 주지 않는다 */
export async function googleEnabled(): Promise<boolean> {
  if (!LIVE) return true;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anon! }, signal: AbortSignal.timeout(8000) });
    return ((await res.json()) as { external?: { google?: boolean } }).external?.google === true;
  } catch {
    return false;
  }
}

/** 가입·로그인 오류를 화면 문구로 */
function authMessage(error: unknown): string {
  const e = error as { code?: string; status?: number; message?: string };
  const msg = e.message ?? '';
  if (isOffline(error) || msg.includes('초과')) return '서버에 연결하지 못했어요. 네트워크를 확인하고 다시 눌러 주세요.';
  if (e.code === 'invalid_credentials' || msg.includes('Invalid login')) return '이메일 또는 비밀번호가 맞지 않아요.';
  if (e.code === 'user_already_exists' || e.code === 'email_exists' || msg.includes('registered')) return '이미 가입한 이메일이에요. 로그인해 주세요.';
  if (e.code === 'email_not_confirmed') return '가입 확인 메일의 링크를 먼저 눌러 주세요.';
  if (e.code === 'weak_password') return '비밀번호가 너무 쉬워요. 더 길게 정해 주세요.';
  if (e.code === 'email_address_invalid' || e.code === 'validation_failed') return '쓸 수 없는 이메일 주소예요.';
  if (e.status === 429) return '요청이 너무 많아요. 잠시 뒤에 다시 눌러 주세요.';
  return `처리하지 못했어요. 다시 눌러 주세요.${codeOf(error)}`;
}

export async function signInWithGoogle() {
  if (!supabase) {
    setState({ user: { id: 'demo', email: 'demo@skku.edu', name: '데모', demo: true } });
    return;
  }
  const redirectTo = window.location.href.split('#')[0];
  await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, queryParams: { hd: 'skku.edu' } } });
}

export async function signInWithEmail(email: string): Promise<string | null> {
  if (!supabase) {
    setState({ user: { id: 'demo', email, demo: true } });
    return null;
  }
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.href.split('#')[0] } });
  return error ? error.message : null;
}

// ── 이메일 회원가입 · 로그인 ──
// 데모 모드에서는 이 브라우저에만 계정을 둔다 (비밀번호는 SHA-256으로만 보관)
const DEMO_USERS = 'sw-mbti:demo-users';
type DemoUsers = Record<string, { name: string; hash: string; id: string }>;
const readDemo = (): DemoUsers => {
  try {
    return JSON.parse(localStorage.getItem(DEMO_USERS) ?? '{}');
  } catch {
    return {};
  }
};
async function sha(text: string) {
  // http로 연 휴대폰 확인용 주소에서는 브라우저가 crypto.subtle을 막는다. 데모 계정에만 쓰는 간단한 해시로 대신한다
  if (!crypto.subtle) {
    let h = 0x811c9dc5;
    for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193);
    return `f${(h >>> 0).toString(16)}`;
  }
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 성공하면 null, 메일 확인이 필요하면 'confirm', 실패하면 안내 문구 */
export async function signUpWithEmail(name: string, email: string, password: string): Promise<string | null> {
  const key = email.toLowerCase();
  if (!supabase) {
    const users = readDemo();
    if (users[key]) return '이미 가입한 이메일이에요. 로그인해 주세요.';
    const id = `demo-${Math.random().toString(36).slice(2, 10)}`;
    users[key] = { name, hash: await sha(password), id };
    localStorage.setItem(DEMO_USERS, JSON.stringify(users));
    setState({ user: { id, email: key, name, demo: true } });
    return null;
  }
  try {
    const { data, error } = await withDeadline(supabase.auth.signUp({ email: key, password, options: { data: { name }, emailRedirectTo: window.location.href.split('#')[0] } }), 20000);
    if (error) return authMessage(error);
    if (!data.session) return 'confirm';
    await enter(data.session);
    return null;
  } catch (error) {
    return authMessage(error);
  }
}

export async function signInWithPassword(email: string, password: string): Promise<string | null> {
  const key = email.toLowerCase();
  if (!supabase) {
    const u = readDemo()[key];
    if (!u || u.hash !== (await sha(password))) return '이메일 또는 비밀번호가 맞지 않아요.';
    setState({ user: { id: u.id, email: key, name: u.name, demo: true } });
    return null;
  }
  try {
    const { data, error } = await withDeadline(supabase.auth.signInWithPassword({ email: key, password }), 20000);
    if (error) return authMessage(error);
    await enter(data.session);
    return null;
  } catch (error) {
    return authMessage(error);
  }
}

/** 로그인은 됐다. 저장된 정보를 못 읽어도 로그인까지 실패로 돌리지 않는다 (안내는 위쪽 띠로 나간다) */
async function enter(session: Session) {
  acceptSession(session);
  await reconcileSession(authEpoch).catch(() => undefined);
}

export async function signOut() {
  if (supabase) {
    // 로그아웃 전에 저장을 시도하되 실패 시에도 로그아웃은 가능해야 한다. 못 올린 답은 같은 계정으로 다시 들어오면 이어진다.
    if (getState().user && !getState().user?.demo) await withDeadline(flushUserState(), 5000).catch(() => undefined);
    leaving = true;
    try {
      // 이 기기만 로그아웃한다. 기본값(global)은 다른 기기의 로그인까지 끊는다
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) { reportSyncError('로그아웃하지 못했어요. 다시 시도해 주세요.'); return; }
      acceptSession(null);
      await reconcileSession(authEpoch);
    } finally {
      leaving = false;
    }
  } else setState({ user: null });
}

// ── 계정 상태 동기화 ──
function snapshot(s: AppState) {
  const { user: _u, ...rest } = s;
  return rest;
}

function hasLocalProgress(s: AppState) {
  return !!(s.profile || s.result || s.plan || s.taken.length || (s.taking?.length ?? 0) > 0 || Object.keys(s.answers.bip).length || s.answers.scenes.length || Object.keys(s.answers.roles).length);
}

/** 이 기기의 답과 서버의 답 중 무엇을 쓸지. 안 올린 답이 있으면 이 기기, 없으면 서버(다른 기기에서 이어 했을 수 있다) */
function keepsLocal(local: AppState, mark: SyncMark | null, remote: Partial<AppState> | null, remoteAt: string | null) {
  if (!remote) return true;
  if (!hasLocalProgress(local)) return false;
  // 표시가 없는 예전 기기는 안 올린 답이 있는 것으로 본다
  const dirty = mark ? mark.dirty : true;
  if (!dirty) return !!mark?.at && !!remoteAt && Date.parse(mark.at) === Date.parse(remoteAt);
  const based = !!mark?.at && !!remoteAt && Date.parse(mark.at) === Date.parse(remoteAt);
  // 서버 것을 못 본 채 새로 시작한 답이 끝낸 검사를 덮지 않게 한다
  return based || !(remote.result && !local.result);
}

function reconcileSession(epoch: number): Promise<void> {
  if (!supabase || epoch !== authEpoch) return Promise.resolve();
  const session = currentSession;
  if (!session) {
    const had = getState().user;
    if (had) {
      // 서버에 못 올린 답이 있으면 지우지 않고 로그인 표시만 뗀다
      const mark = readMark();
      const unsaved = !had.demo && (!mark || mark.owner !== had.id || mark.dirty) && hasLocalProgress(getState());
      if (unsaved) writeMark({ owner: had.id, at: mark?.owner === had.id ? mark.at : null, dirty: true });
      setQuietly(unsaved ? { user: null } : initialState());
    }
    reportSyncError(had && !had.demo && !leaving ? '로그인이 만료됐어요. 다시 로그인하면 이어서 할 수 있어요.' : null);
    return Promise.resolve();
  }
  const owner = session.user.id;
  if (hydratedOwner === owner && getState().user?.id === owner) return Promise.resolve();
  if (hydrating?.owner === owner && hydrating.epoch === epoch) return hydrating.promise;
  const client = supabase;
  const promise = (async () => {
    const u = session.user;
    const meta = u.user_metadata ?? {};
    const user = { id: owner, email: u.email ?? undefined, name: (meta.name ?? meta.full_name ?? meta.given_name) as string | undefined };
    // 다른 계정의 로컬 자료가 새 계정으로 저장되지 않도록 분리한다.
    const mark = readMark();
    const localOwner = getState().user?.id ?? mark?.owner ?? null;
    const mine = localOwner === owner;
    if (mine) setQuietly({ user });
    else {
      writeMark({ owner, at: null, dirty: false });
      setQuietly(initialState());
    }
    const { data, error } = await client.from('user_state').select('state, updated_at').eq('user_id', owner).abortSignal(AbortSignal.timeout(10000)).maybeSingle();
    if (epoch !== authEpoch || currentSession?.user.id !== owner) throw new Error('로그인 계정이 바뀌었어요.');
    if (error) {
      console.error('[state load failed]', error.code, error.message);
      // 로그인은 유효하므로 들여보낸다. 읽기에 성공하기 전에는 서버에 쓰지 않는다.
      if (getState().user?.id !== owner) setQuietly({ user });
      throw new Error(`저장된 정보를 불러오지 못했어요. 지금 쓰는 답은 이 기기에 남아요.${codeOf(error)}`);
    }
    const remote = data?.state && typeof data.state === 'object' ? migrateLegacyFields(data.state as Partial<AppState>) : null;
    const remoteAt = (data?.updated_at as string | undefined) ?? null;
    const now = readMark()?.owner === owner ? readMark() : null;
    const local = keepsLocal(getState(), now, remote, remoteAt);
    setQuietly(local ? { user } : { ...initialState(), ...remote, user });
    const upToDate = !local || (!!now && !now.dirty) || !hasLocalProgress(getState());
    writeMark({ owner, at: remoteAt, dirty: !upToDate });
    hydratedOwner = owner;
    savedRevision = upToDate ? revision : -1;
    reportSyncError(null);
    if (!upToDate) scheduleSave();
  })().catch((error: unknown) => {
    if (epoch === authEpoch) reportSyncError((error as Error).message || '계정 정보를 불러오지 못했어요.');
    throw error;
  }).finally(() => {
    if (hydrating?.epoch === epoch && hydrating.owner === owner) hydrating = null;
  });
  hydrating = { owner, epoch, promise };
  return promise;
}

function scheduleSave(delay = 800) {
  window.clearTimeout(timer);
  if (!supabase || !hydratedOwner || getState().user?.id !== hydratedOwner) return;
  timer = window.setTimeout(() => {
    void flushUserState().catch(() => {
      // 무한 재시도는 하지 않는다. 사용자 입력이나 수동 재시도로 다시 저장 가능.
      if (retryCount < 2) { retryCount++; scheduleSave(1000 * 2 ** retryCount); }
    });
  }, delay);
}

/** 저장을 직렬화하고 최신 snapshot의 성공 응답을 기다린다. 실패는 호출자에게 전달한다. */
export async function flushUserState(): Promise<void> {
  if (!supabase) return;
  const owner = getState().user?.id;
  if (!owner || getState().user?.demo) throw new Error('로그인 후 정보를 저장해 주세요.');
  const startingEpoch = authEpoch;
  try { await requireAccessToken(); } catch (error) {
    if (startingEpoch === authEpoch) reportSyncError((error as Error).message);
    throw error;
  }
  const epoch = authEpoch;
  await reconcileSession(epoch);
  assertOwner(owner, epoch);
  window.clearTimeout(timer);
  const client = supabase;
  const write = writeTail.catch(() => undefined).then(async () => {
    assertOwner(owner, epoch);
    if (hydratedOwner !== owner) throw new Error('계정 정보를 아직 불러오지 못했어요.');
    if (savedRevision === revision) return;
    const version = revision;
    const payload = snapshot(getState());
    const at = new Date().toISOString();
    const { error } = await client.from('user_state').upsert({ user_id: owner, state: payload, updated_at: at }).abortSignal(AbortSignal.timeout(15000));
    assertOwner(owner, epoch);
    if (error) {
      console.error('[state save failed]', error.code, error.message);
      throw new Error(`서버에 저장하지 못했어요. 답은 이 기기에 남아 있어요.${codeOf(error)}`);
    }
    savedRevision = version;
    writeMark({ owner, at, dirty: revision !== version });
    retryCount = 0;
    reportSyncError(null);
    console.info('[state save success]');
    if (revision !== version) scheduleSave();
  });
  writeTail = write;
  try { await write; }
  catch (error) {
    if (epoch === authEpoch) reportSyncError((error as Error).message || '서버 저장에 실패했어요.');
    throw error;
  }
}

export function startSync() {
  if (!supabase || started) return;
  started = true;
  supabase.auth.onAuthStateChange((event, session) => {
    // 새로 고칠 때 연결이 안 돼도 '세션 없음'으로 온다. 정말 없는지는 ensureSession 이 오류를 보고 정한다.
    if (event === 'INITIAL_SESSION' && !session) return;
    const epoch = acceptSession(session);
    // 콜백 안에서 Supabase API/await/setState(persist hook)를 실행하지 않는다.
    window.setTimeout(() => { void reconcileSession(epoch).catch(() => undefined); }, 0);
  });
  onPersist((s) => {
    if (quiet) return;
    revision++;
    if (!s.user || s.user.demo) return;
    const mark = readMark();
    writeMark({ owner: s.user.id, at: mark?.owner === s.user.id ? mark.at : null, dirty: true });
    if (s.user.id !== hydratedOwner) return;
    retryCount = 0;
    scheduleSave();
  });
  window.addEventListener('online', () => void resync());
  // 탭을 닫거나 다른 앱으로 가기 전에 바로 올리고, 돌아오면 못 올린 것을 다시 올린다
  document.addEventListener('visibilitychange', () => void resync());
}

/** 못 맞춘 것이 있으면 다시 맞춘다: 로그인 확인 → 불러오기 → 저장 → 확정 플랜 */
export async function resync(): Promise<void> {
  const user = getState().user;
  if (!supabase || !user || user.demo) return;
  if (!authKnown) await ensureSession();
  if (!currentSession) return;
  if (hydratedOwner !== user.id || savedRevision !== revision) await flushUserState().catch(() => undefined);
  if (pendingPlan) await sendPlan();
}

/** 22 저장(export): 최종 플랜을 plans 테이블에 남긴다 */
/** 지금 계획을 내 플랜으로 저장한다. 서버 저장은 뒤에서 하고, 실패하면 위쪽 띠로 알린다 */
export function savePlan() {
  setState((s) => ({ saved: { at: new Date().toISOString(), persona: s.plan!.main, plan: s.plan!, changes: s.changes.length } }));
  void exportPlan();
}

export async function exportPlan() {
  const s = getState();
  if (!supabase || !s.user || s.user.demo || !s.saved) return;
  pendingPlan = {
    user_id: s.user.id,
    type_code: s.result?.code,
    persona: s.saved.persona,
    plan: s.saved.plan,
    changes: s.changes,
    saved_at: s.saved.at,
  };
  await sendPlan();
}

async function sendPlan() {
  const row = pendingPlan;
  if (!supabase || !row) return;
  if (row.user_id !== getState().user?.id) { pendingPlan = null; return; }
  const { error } = await supabase.from('plans').insert(row).abortSignal(AbortSignal.timeout(10000));
  if (error) {
    console.error('[plan save failed]', error.code, error.message);
    reportSyncError(`플랜을 서버에 저장하지 못했어요. 이 기기에는 저장됐어요.${codeOf(error)}`);
  } else if (pendingPlan === row) {
    pendingPlan = null;
    if (savedRevision === revision) reportSyncError(null);
  }
}

/** 저장한 플랜을 DB에서 다시 불러온다 (선배와 플랜 이야기 다시 시작용). 데모 모드면 null */
export async function loadSavedPlan(): Promise<SeniorPlan | null> {
  const s = getState();
  if (!supabase || !s.user || s.user.demo) return null;
  const { data } = await supabase.from('plans').select('plan').eq('user_id', s.user.id).order('saved_at', { ascending: false }).limit(1).maybeSingle();
  return data?.plan ? migrateLegacyFields(data.plan as SeniorPlan) : null;
}
