// 결과 화면에서 쓰는 분야 설명
import { SCENES, type Field } from './survey';

/** 결과 화면에서 쓰는 한두 문장 설명 */
export const FIELD_GUIDE: Record<Field, string> = {
  A: '데이터에서 규칙을 배우는 프로그램을 만들어요. 답을 직접 코드로 쓰지 않고, 예시를 보여 주며 학습시켜요.',
  S: '다른 프로그램이 돌아가는 바탕을 만들어요. 운영체제, 서버, 반도체 위의 소프트웨어가 모두 여기에 들어가요.',
  W: '사람이 직접 보고 누르는 웹, 앱, 게임을 만들어요. 화면부터 그 뒤의 서버와 데이터까지 이어서 다뤄요.',
  X: '서비스와 데이터를 공격에서 지켜요. 약점을 먼저 찾아내는 일과 막는 일을 함께 해요.',
};

/** 결과의 세부 분야를 키워드 이름과 설명으로. 같은 태그를 쓰는 키워드가 여럿이면 고른 것만 보여 준다 */
export const subsOf = (tags: string[], picked: string[]) =>
  tags.flatMap((tag) => {
    const all = SCENES.filter((s) => s.tag === tag);
    const mine = all.filter((s) => picked.includes(s.id));
    return mine.length ? mine : all.slice(0, 1);
  });
