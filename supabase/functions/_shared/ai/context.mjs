// Pure JSON adapter; reusable outside the MVP backend.
export function buildStudentContext({survey,profile,catalog,definition,interests}){
  const s=survey.student,field=definition.fields[s.field],type=survey.type_info;
  const selected=survey.scenes.map(scene=>({...scene,field_name:definition.fields[scene.field].name,meaning:interests.tags[scene.tag]||null}));
  const primaryMeanings=selected.filter(x=>x.field===s.field).map(x=>x.meaning).filter(Boolean);
  const fallback={industry:`${field.name} 분야의 개발·적용 역량`,grad:`${field.name} 분야의 원리와 방법에 관한 연구 질문`};
  const goals=Object.fromEntries(['industry','grad'].map(p=>[p,{text:profile.goals?.[p]||[...new Set(primaryMeanings.map(x=>x[p]))].join(' / ')||fallback[p],source:profile.goals?.[p]?'student':'derived',note:profile.goals?.[p]?'학생이 직접 작성한 목표':'선택 관심에서 도출한 제안 목표이며 확정된 진로가 아닙니다.'}]));
  const axes=Object.fromEntries(Object.entries(definition.axes).map(([key,meaning])=>[key,{...s[key],name:meaning.name,positive:meaning.positive,negative:meaning.negative,interpretation:s[key].clarity_level===1?'경계 선호이므로 양쪽 가능성을 함께 고려합니다.':'자기보고 선호이며 능력·경험을 판정하지 않습니다.'}]));
  const evidence=[{id:'axis.approach',text:`문제 접근 ${s.approach.label}, ${s.approach.sum}점, ${s.approach.clarity}`},{id:'axis.career',text:`진로 ${s.career.label}, ${s.career.sum}점, ${s.career.clarity}`},{id:'field.primary',text:`주 관심 분야 ${field.name}`},{id:'profile.semester',text:`${profile.semester}부터 학습 계획`}];
  for(const scene of selected)evidence.push({id:`scene.${scene.id}`,text:scene.text});
  const roles=s.roles.map((code,index)=>({code,rank:index+1,...definition.roles[code]}));
  for(const role of roles)evidence.push({id:`role.${role.code}`,text:`관심 직무 ${role.rank}순위 ${role.name}: ${role.description}`});
  const completed=s.completed_courses.map(id=>{const c=catalog.find(c=>c.course_id===id);return {course_id:id,course_name:c?.course_name||id,official_code:c?.official_code||null};});
  for(const c of completed)evidence.push({id:`completed.${c.course_id}`,text:`이수 과목 ${c.course_name}`});
  const courseInfo=id=>{const c=catalog.find(c=>c.course_id===id);return {course_id:id,course_name:c?.course_name||id,field:c?.field_main||null,description:c?.description||null};};
  const taking=(s.taking_courses||[]).map(courseInfo);
  for(const c of taking)evidence.push({id:`taking.${c.course_id}`,text:`현재 수강 중 ${c.course_name}: 추천 시작 시점에는 이수 예정이나 현재 완료는 아님`});
  const learning_background={taken:s.completed_courses.map(courseInfo),taking,assumption:'taken은 이수 완료, taking은 다음 학기 시작 전 이수 예정인 배경이다. 수강 중인 내용을 이미 숙달했다고 단정하지 않는다.'};
  const course_preferences=(profile.taken_preferences||[]).filter(p=>s.completed_courses.includes(p.course_id)).map(p=>({...courseInfo(p.course_id),value:p.value}));
  for(const p of course_preferences)if(p.value!=='neutral')evidence.push({id:`preference.${p.course_id}`,text:`이수 교과 학습 선호: ${p.course_name} ${p.value==='like'?'좋아요':'별로예요'} (능력·성적·난이도 근거 아님)`});
  const secondary=survey.secondary_fields.map(code=>({code,...definition.fields[code]}));
  for(const f of secondary)evidence.push({id:`field.secondary.${f.code}`,text:`추가 관심 분야 ${f.name}`});
  evidence.push({id:`type.${survey.type}`,text:`유형 ${type.name}: ${type.description}`});
  for(const p of ['industry','grad'])evidence.push({id:`goal.${p}`,text:`${goals[p].source==='student'?'직접 작성한':'관심에서 제안한'} 목표: ${goals[p].text}`});
  const raw=definition.questions.filter(q=>q.kind!=='role'||s.career.label==='J').map(q=>({question_id:q.id,question:q.kind==='bipolar'?{left:q.left,right:q.right,left_label:q.left_label}:q.text,answer:q.kind==='bipolar'?{value:survey.answers[q.id],text:definition.scale.find(v=>v.value===survey.answers[q.id])?.text}:q.kind==='role'?{code:survey.answers[q.id],text:q.options.find(v=>v.id===survey.answers[q.id])?.text}:{ids:survey.answers[q.id],texts:survey.scenes.map(s=>s.text)}}));
  return {context_version:'student-context-v5',survey_version:survey.survey_version,student:structuredClone(s),axes,primary_field:{code:s.field,...field},roles,type:{code:survey.type,...type,caution_policy:'주의할 점은 유형 설명의 가정이며 이 학생이 실제 겪은 결함이나 경험으로 단정하지 않습니다.'},selected_scenes:selected,secondary_fields:secondary,completed_courses:completed,learning_background,course_preferences,goals,constraints:{planning_start:profile.semester,current_semester:profile.current_semester,horizon:profile.horizon,double_major:profile.double_major,other_major:undefined,credit_cap:profile.credit_cap,activity_load:profile.activity_load,difficulty_data:'not_provided'},evidence,raw_questionnaire:raw};
}
export function contextForMode(context,mode='rich'){
  const {raw_questionnaire,...rich}=context;
  if(mode==='raw')return context;
  if(mode==='rich')return rich;
  if(mode!=='axes')throw new Error('알 수 없는 입력 실험 조건');
  return {context_version:context.context_version,survey_version:context.survey_version,student:context.student,axes:context.axes,primary_field:context.primary_field,roles:context.roles,goals:context.goals,constraints:context.constraints,evidence:context.evidence.filter(e=>!e.id.startsWith('scene.')&&!e.id.startsWith('type.')&&!e.id.startsWith('field.secondary.')&&!e.id.startsWith('completed.'))};
}
