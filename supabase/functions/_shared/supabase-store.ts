// RunStore 의 Supabase(Postgres) 구현. Edge(Deno)에서만 쓴다. service role 로 쓰므로 호출하는 쪽이 user_id 를 반드시 확인한다.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4';
import type { RunRecord, RunStore, StepRecord } from './store.ts';

export class SupabaseStore implements RunStore {
  constructor(private db: SupabaseClient) {}
  async findRun(userId: string, hash: string) {
    const { data, error } = await this.db.from('recommendation_runs').select('*').eq('user_id', userId).eq('input_hash', hash).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return (data as RunRecord | null) ?? null;
  }
  async getRun(id: string) {
    const { data, error } = await this.db.from('recommendation_runs').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return (data as RunRecord | null) ?? null;
  }
  async createRun(run: RunRecord) {
    const { error } = await this.db.from('recommendation_runs').insert(run);
    if (error) throw error;
  }
  async getSteps(runId: string) {
    const { data, error } = await this.db.from('recommendation_steps').select('*').eq('run_id', runId);
    if (error) throw error;
    return (data ?? []) as StepRecord[];
  }
  async saveStep(step: Omit<StepRecord, 'attempt'>) {
    const { data: prev } = await this.db.from('recommendation_steps').select('attempt').eq('run_id', step.run_id).eq('stage', step.stage).maybeSingle();
    const rec = { ...step, attempt: ((prev as { attempt: number } | null)?.attempt ?? 0) + 1 };
    const { error } = await this.db.from('recommendation_steps').upsert(rec, { onConflict: 'run_id,stage' });
    if (error) throw error;
    return rec;
  }
}
