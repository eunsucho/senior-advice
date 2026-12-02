// 추천 실행(run)과 단계(step) 저장소 인터페이스. 운영은 supabase-store.ts(Deno), 테스트는 MemoryStore.
import type { AiInput } from './types.ts';

export interface RunRecord {
  id: string;
  user_id: string;
  participant_code: string | null;
  input_hash: string;
  input: AiInput;
  model: string;
  effort: string;
  created_at: string;
}
export interface StepRecord {
  run_id: string;
  user_id: string;
  participant_code: string | null;
  stage: string;
  status: 'ok' | 'failed';
  output: unknown | null;
  error: { code: string; message: string } | null;
  usage: unknown[];
  latency_ms: number;
  attempt: number;
  model: string;
  effort: string;
  updated_at: string;
}
export interface RunStore {
  findRun(userId: string, inputHash: string): Promise<RunRecord | null>;
  getRun(id: string): Promise<RunRecord | null>;
  createRun(run: RunRecord): Promise<void>;
  getSteps(runId: string): Promise<StepRecord[]>;
  /** (run_id, stage) 당 한 줄. 같은 단계를 다시 저장하면 덮어쓰고 attempt 를 올린다 */
  saveStep(step: Omit<StepRecord, 'attempt'>): Promise<StepRecord>;
}

export class MemoryStore implements RunStore {
  runs: RunRecord[] = [];
  steps: StepRecord[] = [];
  async findRun(userId: string, hash: string) {
    return [...this.runs].reverse().find((r) => r.user_id === userId && r.input_hash === hash) ?? null;
  }
  async getRun(id: string) {
    return this.runs.find((r) => r.id === id) ?? null;
  }
  async createRun(run: RunRecord) {
    this.runs.push(run);
  }
  async getSteps(runId: string) {
    return this.steps.filter((s) => s.run_id === runId);
  }
  async saveStep(step: Omit<StepRecord, 'attempt'>) {
    const i = this.steps.findIndex((s) => s.run_id === step.run_id && s.stage === step.stage);
    const rec = { ...step, attempt: i >= 0 ? this.steps[i].attempt + 1 : 1 };
    if (i >= 0) this.steps[i] = rec;
    else this.steps.push(rec);
    return rec;
  }
}
