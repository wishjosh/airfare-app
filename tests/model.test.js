import test from 'node:test'
import assert from 'node:assert/strict'
import fixture from './validation.json' with {type:'json'}
import {draft,validate,today,reconcile,putFares,putCharge} from '../model.js'
import {example} from '../demo.js'
import {encode,decode,connection,contents,message} from '../api.js'
import {mock} from '../tools/mock.js'

for(const [ok,path,value] of fixture.cases) test(path+' '+(ok?'허용':'거부'),()=>{
  const cfg=structuredClone(fixture.base)
  const keys=path.split('.'),last=keys.pop()
  const obj=keys.reduce((v,k)=>v[k]??={},cfg)
  obj[last]=value
  if(ok) validate(cfg)
  else assert.throws(()=>validate(cfg))
})

test('한국 시각과 예시 설정',()=>{
  assert.equal(today(Date.parse('2031-05-11T15:00Z')),'2031-05-12')
  validate(example().config)
})
test('가격을 고쳐도 다른 항공사 확인일과 메모는 유지합니다',()=>{
  const cfg=draft(fixture.base),t=cfg.trips[0]
  const m=t.manual[0],date=m.observed,depart=m.rows[0].depart
  m.rows[0].note='메모'
  for(const v of [543200,554200]) putFares(t,m.party,depart,m.return,'2021-03-22',{JL:v})
  assert.equal(t.manual.length,2)
  assert.equal(m.observed,date)
  assert.equal(m.rows[0].note,'메모')
  assert.deepEqual(m.rows[0].fares,{'7C':'none'})
  assert.equal(t.manual[1].rows[0].note,undefined)
  assert.equal(t.manual[1].rows[0].fares.JL,554200)
  t.surcharges[0].extra=true
  t.surcharges[0].observed='2021-03-22'
  putCharge(t,{...t.surcharges[0],amount:99})
  assert.equal(t.surcharges.length,1)
  assert.equal(t.surcharges[0].extra,true)
  validate(cfg)
})
test('이름 변경과 날짜·항공사 삭제를 가격에 반영합니다',()=>{
  const cfg=draft(fixture.base),t=cfg.trips[0],p=t.parties[0]
  const names=new Map([[p,p.label]])
  p.label='가족'
  t.airlines=['7C']
  assert.equal(reconcile(t,names),true)
  assert.equal(t.manual[0].party,p.label)
  assert.equal(t.surcharges.length,0)
  validate(cfg)
  p.depart.primary='2032-04-09'
  reconcile(t,new Map([[p,p.label]]))
  assert.deepEqual(t.manual,[])
  validate(cfg)
})
test('한글 파일과 긴 문자열을 보존합니다',()=>{
  const obj={...fixture.base,note:'여행'.repeat(60000)}
  assert.deepEqual(decode(encode(obj)),obj)
})
test('기존 키, 경로 조작, 요청 한도를 구분합니다',()=>{
  assert.throws(()=>connection('sample/travel','ghp_'+'example'))
  assert.throws(()=>connection('sample/..','example'))
  assert.match(message(403,new Headers({'x-ratelimit-remaining':'0'})),/한도/)
})
test('모의 서버에서 저장, 충돌, 오류 응답을 확인합니다',async t=>{
  const server=mock()
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const origin='http://127.0.0.1:'+server.address().port
  globalThis.location=new URL(origin)
  globalThis.document={querySelector:()=>true}
  const auth=connection('sample/travel','github_pat_'+'example')
  const file=await contents(auth,'config')
  file.data.extra='두 번째 여행'
  await contents(auth,'config',file)
  assert.equal((await contents(auth,'config')).data.extra,file.data.extra)
  await assert.rejects(contents(auth,'config',file),{status:409})
  for(const [token,status] of [['bad',401],['denied',403],['missing',404],['limit',429],['reject',422]]) {
    await assert.rejects(contents({...auth,token:'github_pat_'+token},'config',file),{status})
  }
})
