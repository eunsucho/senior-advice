import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Steps, TopBar } from '../components/ui';
import { ROLE_QUESTIONS, TOTAL_QUESTIONS } from '../data/survey';
import { setRole, useApp } from '../state/store';
import { answeredCount } from './SurveyScale';

/** Q12 · Q13 버튼 문항 — 누르면 바로 다음 */
export default function SurveyRole() {
  const { q } = useParams();
  const nav = useNavigate();
  const answers = useApp((s) => s.answers);
  const qi = ROLE_QUESTIONS.findIndex((x) => x.id === q);
  if (qi < 0) return <Navigate to="/survey/role/Q12" replace />;
  const question = ROLE_QUESTIONS[qi];
  const sel = answers.roles[question.id];
  return (
    <div className="screen flush">
      <TopBar right={`${qi + 12} / ${TOTAL_QUESTIONS}`} />
      <Steps step={1} value={answeredCount(answers) / TOTAL_QUESTIONS} />
      <div className="screen">
        <div className="qnum sv-num">{question.id}</div>
        <h1 className="h1">{question.title}</h1>
        <div className="sv-opts">
          {question.order.map((i) => (
            <button
              key={i}
              className={`opt${sel === i ? ' on' : ''}`}
              onClick={() => {
                setRole(question.id, i);
                window.setTimeout(() => nav(qi === 0 ? '/survey/role/Q13' : '/analyzing'), 180);
              }}
            >
              <span className="t">{question.options[i].text}</span>
              <span className="radio" />
            </button>
          ))}
        </div>
        <button className="btn-link sub" onClick={() => nav(-1)}>
          이전 문항
        </button>
      </div>
    </div>
  );
}
