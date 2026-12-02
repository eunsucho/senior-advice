// 학기 카드 안내 문구. 규칙 엔진(src/logic/plan.ts)과 AI 후처리(Edge)가 같은 문구를 쓰도록 여기 한 곳에 둔다.
// plan.ts 가 이 파일에서 다시 내보낸다. 의존성 없는 순수 모듈이어야 한다 (웹·Deno 공용).

/** 다음 학기부터의 학기 카드에 한 번 보여 주는 안내 (현재 학기는 개설 확인 과목만 추천하므로 붙이지 않는다) */
export const OFFER_UNCERTAIN_NOTICE = '이 학기에 열릴지는 아직 몰라요. 수강신청 전에 학사정보에서 직접 확인해 주세요.';

/** 미이수 선수과목 안내 문구 */
const josaEul = (w: string) => {
  const c = w.charCodeAt(w.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '을' : '를';
};
export const prereqNoticeText = (names: string[]) =>
  `교수님이 이 과목의 선이수과목으로 ${names.join(', ')}${josaEul(names[names.length - 1] ?? '')} 안내하고 있어요. 수업을 따라가기 어렵다면 청강하거나 자습·전공 스터디로 보완해 보세요.`;
