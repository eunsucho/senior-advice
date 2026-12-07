import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ACTIVITIES, COURSE_BY_ID } from '../data/catalog';
import { checkinTerm, nextProfile } from '../lib/term';
import { currentTerm, termLabel, type PlanItem, type SeniorPlan } from '../logic/plan';
import { CoursePicker, PickGrid, toggleIn } from '../screens/Taken';
import { getState, setState, useApp } from '../state/store';
import { Sheet } from './ui';

/** 새 학기 점검을 물을 때인지. 이미 새 학기로 적어 둔 사람에게는 묻지 않는다 */
export function useCheckinDue() {
  const checkin = useApp((s) => s.checkin);
  const profile = useApp((s) => s.profile);
  const now = checkinTerm();
  return now && profile && checkin !== now.id && profile.semester !== now.semester ? now : null;
}

/** 수강신청 무렵 뜨는 창: 지난 학기에 들은 과목과 활동을 받아 다음 학기로 넘긴다 */
export function TermCheckin({ plan, onClose }: { plan: SeniorPlan; onClose: () => void }) {
  const nav = useNavigate();
  const due = useCheckinDue();
  const [term] = useState(() => currentTerm(getState().profile!));
  const [id] = useState(() => due?.id ?? '');
  const last = plan.semesters.find((s) => s.term === term);
  const planned = (kind: PlanItem['kind']) => (last?.items ?? []).filter((i) => i.kind === kind);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  // 지난 학기에 수강 중이던 과목(taking)은 끝났을 테니 들은 과목으로 미리 골라 둔다
  const [taken, setTaken] = useState(() => [...new Set([...getState().taken, ...getState().taking, ...planned('course').map((i) => i.id)])]);
  const [before] = useState(() => getState().taken);
  const [acts, setActs] = useState(() => getState().doneActs);

  const save = () => {
    const items = last?.items ?? [];
    setState((s) => ({
      taken,
      // 새 학기에 듣는 과목은 아직 모르므로 비운다
      taking: [],
      doneActs: acts,
      checks: { ...s.checks, ...Object.fromEntries(items.map((i) => [i.key, (i.kind === 'course' ? taken : acts).includes(i.id)])) },
      profile: nextProfile(s.profile!),
      checkin: id,
    }));
    setStep(2);
  };

  const plannedCourses = planned('course').filter((i) => COURSE_BY_ID[i.id]);
  const plannedActs = planned('activity');
  return (
    <Sheet onClose={onClose}>
      {step === 0 && (
        <>
          <h2 className="h2">{termLabel(term)}에 무엇을 들었나요?</h2>
          <p className="tk-sub">안 들은 과목은 눌러서 빼고, 따로 들은 과목은 더해 주세요.</p>
          {plannedCourses.length > 0 && (
            <>
              <h3 className="tk-h">플랜에 있던 과목</h3>
              <PickGrid items={plannedCourses} sel={taken} onToggle={(x) => setTaken((p) => toggleIn(p, x))} />
            </>
          )}
          <CoursePicker hide={[...before, ...plannedCourses.map((i) => i.id)]} sel={taken} onToggle={(x) => setTaken((p) => toggleIn(p, x))} />
          <div className="tc-b">
            <button className="btn btn-primary" onClick={() => setStep(1)}>
              다음
            </button>
            <button className="btn-link" onClick={onClose}>
              나중에 할게요
            </button>
          </div>
        </>
      )}
      {step === 1 && (
        <>
          <h2 className="h2">해 본 활동도 골라 주세요</h2>
          <p className="tk-sub">끝낸 졸업 요건만 추천에서 빠져요.</p>
          {plannedActs.length > 0 && (
            <>
              <h3 className="tk-h">플랜에 있던 활동</h3>
              <PickGrid items={plannedActs} sel={acts} onToggle={(x) => setActs((p) => toggleIn(p, x))} />
            </>
          )}
          <h3 className="tk-h">그 밖의 활동</h3>
          <PickGrid items={ACTIVITIES.filter((a) => !plannedActs.some((i) => i.id === a.id))} sel={acts} onToggle={(x) => setActs((p) => toggleIn(p, x))} />
          <div className="tc-b">
            <button className="btn btn-primary" onClick={save}>
              저장
            </button>
            <button className="btn-link" onClick={() => setStep(0)}>
              이전
            </button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <h2 className="h2">{termLabel(currentTerm(getState().profile!))}로 넘어왔어요</h2>
          <p className="tk-sub">홈에는 이번 학기에 할 것이 보여요.</p>
          <div className="tc-b">
            <button className="btn btn-primary" onClick={() => nav('/plan')}>
              지난 학기 되짚어 보기
            </button>
            <button className="btn-link" onClick={onClose}>
              홈으로
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
