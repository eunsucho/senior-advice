import { defineConfig } from 'vite';
export default defineConfig({ test: { environment: 'node', include: ['eval/activity-ai/*.eval.ts'], testTimeout: 3_600_000, hookTimeout: 3_600_000 } } as any);
