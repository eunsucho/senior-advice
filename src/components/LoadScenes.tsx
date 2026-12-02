// 로딩 이야기: 노트북을 든 새싹이 고민하다가 길을 나서 선배를 만난다.
// 검사 분석 → 교과목 준비 → 학기 플랜 준비, 세 번의 로딩이 한 이야기로 이어진다.
import { SENIORS, type Persona } from '../data/profiles';
import type { SceneStep } from './SceneLoop';

export const analyzeSteps = (): SceneStep[] => [
  { text: '나는 어떤 개발자일까 고민하고 있어요', scene: 'think' },
  { text: '골라 준 답을 하나씩 읽고 있어요', scene: 'work' },
];

export const courseSteps = (): SceneStep[] => [
  { text: '들은 과목을 챙겨서 길을 나섰어요', scene: 'walk' },
  { text: '어느 과목으로 갈지 살펴보고 있어요', scene: 'sign' },
  { text: '먼저 들을 순서대로 올라가고 있어요', scene: 'climb' },
];

export function seniorSteps(main: Persona): SceneStep[] {
  const other: Persona = main === 'industry' ? 'grad' : 'industry';
  const pic = (p: Persona, s: string) => `${p === 'industry' ? 'J' : 'G'}-${s}`;
  return [
    { text: '선배를 찾아왔어요', scene: 'door' },
    { text: `${SENIORS[main].name}를 만났어요`, scene: pic(main, 'meet') },
    { text: `${SENIORS[other].name}에게도 물어보고 있어요`, scene: pic(other, 'meet') },
    { text: '학기마다 무엇을 할지 같이 정하고 있어요', scene: pic(main, 'sit') },
  ];
}

// 장면이 늦게 뜨지 않게 미리 받아 둔다
if (typeof window !== 'undefined')
  window.setTimeout(() => {
    for (const s of ['think', 'work', 'walk', 'sign', 'climb', 'door', 'J-meet', 'J-sit', 'G-meet', 'G-sit']) new Image().src = `img/story/${s}.webp`;
  }, 2500);
