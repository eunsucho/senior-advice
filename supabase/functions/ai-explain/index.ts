// ai-explain: AI 추천 단계 (로직은 ../_shared/handler.ts, 설명은 CHANGES_ai_integration.md)
import { serveStage } from '../_shared/serve.ts';

Deno.serve(serveStage('explain'));
