import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cta, Icon, Progress, Sheet, TopBar } from '../components/ui';
import { Wheel } from '../components/Wheel';
import { getState, setState } from '../state/store';

// 학번 선택지: 16(=16학번 이전) ~ 26. 졸업요건은 학번 구간(~16 / 17~21 / 22~23 / 24~)별로 Supabase graduation_summary 에서 온다
const MIN_YEAR = 16;
const MAX_YEAR = 26;
const yearLabel = (y: number) => (y <= MIN_YEAR ? `${MIN_YEAR}학번 이전` : `${y}학번`);
const YEARS = Array.from({ length: MAX_YEAR - MIN_YEAR + 1 }, (_, i) => MIN_YEAR + i).map((y) => ({ value: y, label: yearLabel(y) }));
const TERMS = [
  ...[1, 2, 3, 4].flatMap((g) => [1, 2].map((s) => ({ value: `${g}-${s}`, label: `${g}학년 ${s}학기` }))),
  { value: '5-1', label: '5학년 이상' },
];
const termLabel = (v: string) => TERMS.find((t) => t.value === v)?.label ?? '';

type Step = 'year' | 'term' | 'done';

/** 03 학년·학기 — 토스식으로 한 항목씩 묻고, 값은 휠을 돌려서 고른다. 답한 항목은 아래로 쌓여 다시 누르면 고칠 수 있다 */
export default function Grade() {
  const nav = useNavigate();
  const p = getState().profile;
  // 16 보다 작은 값은 '16학번 이전'으로 본다. 선택지보다 큰 값만 다시 고르게 한다
  const legacyYear = !!p && p.entryYear > MAX_YEAR;
  const [entryYear, setYear] = useState(p ? Math.min(MAX_YEAR, Math.max(MIN_YEAR, p.entryYear)) : 24);
  const [term, setTerm] = useState(p ? `${Math.min(p.grade, 5)}-${p.grade >= 5 ? 1 : p.semester}` : '3-1');
  const [step, setStep] = useState<Step>(p && !legacyYear ? 'done' : 'year');
  const [sheet, setSheet] = useState<'year' | 'term' | null>(p && !legacyYear ? null : 'year');

  const title = step === 'year' ? '몇 학번인가요?' : step === 'term' ? '지금 몇 학년\n몇 학기인가요?' : '이 정보가 맞나요?';

  const confirm = () => {
    if (sheet === 'year') {
      setSheet(null);
      if (step === 'year') {
        setStep('term');
        window.setTimeout(() => setSheet('term'), 280);
      }
    } else if (sheet === 'term') {
      setSheet(null);
      setStep('done');
    }
  };

  const save = () => {
    const [g, s] = term.split('-').map(Number);
    setState({ profile: { entryYear, grade: g, semester: (g >= 5 ? 1 : s) as 1 | 2 } });
    nav('/onboard/taken');
  };

  return (
    <div className="screen flush">
      <TopBar right="기본 정보 1 / 3" rightInk />
      <Progress value={step === 'year' ? 0.1 : step === 'term' ? 0.2 : 0.33} />
      <div className="screen">
        <h1 key={title} className="h1 pd-title" style={{ marginTop: 40 }}>{title}</h1>
        {legacyYear && step === 'year' && <p className="sub">학번을 다시 골라 주세요.</p>}
        <div className="pd-fields">
          {/* 새로 묻는 항목이 위에, 이미 답한 항목은 아래로 쌓인다 */}
          {step !== 'year' && (
            <button className="pd-field pd-in" onClick={() => setSheet('term')}>
              <span className="pd-l">학년 · 학기</span>
              <span className="pd-v">{step === 'term' && sheet === 'term' ? '고르는 중…' : termLabel(term)}</span>
              {Icon.down}
            </button>
          )}
          <button className="pd-field" onClick={() => setSheet('year')}>
            <span className="pd-l">학번</span>
            <span className="pd-v">{step === 'year' && sheet === 'year' ? '고르는 중…' : yearLabel(entryYear)}</span>
            {Icon.down}
          </button>
        </div>
        <Cta flush>
          {step === 'done' ? (
            <button className="btn btn-primary" onClick={save}>
              다음
            </button>
          ) : (
            <button className="btn btn-primary" onClick={() => setSheet(step === 'year' ? 'year' : 'term')}>
              {step === 'year' ? '학번 고르기' : '학년·학기 고르기'}
            </button>
          )}
        </Cta>
      </div>

      {sheet && (
        <Sheet onClose={() => setSheet(null)}>
          <h2 className="h2" style={{ marginTop: 6 }}>{sheet === 'year' ? '학번' : '학년 · 학기'}</h2>
          <p className="sub" style={{ marginTop: 4 }}>{sheet === 'year' ? '입학한 해를 골라 주세요' : '이번 학기 기준으로 골라 주세요'}</p>
          {sheet === 'year' ? (
            <Wheel label="학번" options={YEARS} value={entryYear} onChange={setYear} />
          ) : (
            <Wheel label="학년 학기" options={TERMS} value={term} onChange={setTerm} />
          )}
          <button className="btn btn-primary" onClick={confirm}>
            확인
          </button>
        </Sheet>
      )}
    </div>
  );
}
