import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import fixture from './validation.json' with {type:'json'}
import {amountOf,checkObserved,putFares,putCharge,affectedPrices,previousPrices,saveHint,
  resultState,fareInputs,validate,draft,changes,awaited} from '../model.js'
import {commitConfig,ApiError,keyURL,connection} from '../api.js'
import {example} from '../demo.js'

const trip=()=>draft(fixture.base).trips[0]
const file=path=>readFile(new URL('../'+path,import.meta.url),'utf8')
const main=await file('main.js'),editor=await file('editor.js'),views=await file('views.js')
const past='2021-03-02'

test('판단과 오류는 날짜가 아닌 설정 버전에 대응합니다',()=>{
  const last={config_sha:'old',generated_at:'2099-01-01'}
  assert.equal(resultState(last,'new'),'pending')
  assert.equal(resultState(last,'old'),'current')
  assert.equal(resultState({...last,config_error:{config_sha:'new'}},'new'),'error')
  assert.equal(resultState({},'new'),'unknown')
  assert.equal(resultState({config_sha:null},'new'),'unknown')
})
test('가격과 설정은 배경 갱신 때 편집기를 유지합니다',()=>{
  assert.match(main,/editing\(\) && \(!force\|\|dirty\)/)
  assert.doesNotMatch(main.split("addEventListener('offline'")[1].split('\n')[0],/render\(/)
})
test('한국 자정과 미래 확인일을 검사하고 기존 값을 보존합니다',()=>{
  checkObserved('2031-05-12',Date.parse('2031-05-11T15:00Z'))
  assert.throws(()=>checkObserved('2031-05-12',Date.parse('2031-05-11T14:59Z')),/오늘/)
  const t=trip(),before=structuredClone(t)
  assert.throws(()=>putFares(t,'함께','2032-04-10','2032-04-17','9999-12-31',{JL:8}),/오늘/)
  assert.throws(()=>putCharge(t,{...t.surcharges[0],observed:'9999-12-31'}),/오늘/)
  assert.deepEqual(t,before)
  assert.equal(editor.match(/max:today\(\)/g).length,2)
})
test('항공사 한 곳이라도 금액이 잘못되면 전체를 거부합니다',()=>{
  for(const amount of ['35e','1,2','-1','원','1.5','+5','0']) {
    assert.throws(()=>fareInputs({JL:{amount:100},NH:{amount}}),/전일본공수/)
  }
  assert.deepEqual(fareInputs({JL:{amount:'1,234,500 원'},NH:{amount:' '},OZ:{none:true}}),{JL:1234500,OZ:'none'})
  assert.equal(amountOf(' 1,234.50원','JL',true),1234.5)
  assert.throws(()=>amountOf('18원','NH',true,'USD'),/전일본공수/)
  assert.throws(()=>amountOf('3e','JL',true),/일본항공/)
})
test('수동 가격 안내를 판단 아래에 구분합니다',()=>{
  assert.match(views,/kind==='manual'.*sub\(n.text\)/)
  assert.match(main,/kind!=='manual'/)
})
test('새 여행과 항공사에는 PC 확인 시점을 설명합니다',()=>{
  const t=trip()
  assert.match(saveHint(null,t),/PC/)
  assert.match(saveHint(t,{...t,airlines:['NH']}),/PC/)
  assert.equal(saveHint(t,t),'')
})
test('도시 표기 예와 여행의 도착 공항이 맞습니다',()=>{
  assert.match(editor,/나리타나 하네다/)
  assert.equal(example().config.trips[0].city,'하네다')
})
test('조건을 바꾸면 관련 가격만 지우거나 이전 가격으로 표시합니다',()=>{
  for(const field of ['origin','destination','nonstop','adults','children']) {
    for(const keep of [true,false]) {
      const t=trip(),old=structuredClone(t),party=t.parties[0]
      if(field in party) party[field]++
      else t[field]=field==='nonstop'?false:'XYZ'
      affectedPrices(old,t,new Map([[party,party.label]]))(keep)
      assert.equal(t.manual.length,keep?1:0)
      assert.equal(!!previousPrices(t),keep)
      assert.equal(t.surcharges.length,!keep&&['origin','destination'].includes(field)?0:1)
      if(keep) {
        putFares(t,party.label,'2032-04-10','2032-04-17',past,{JL:22,'7C':'none'})
        putCharge(t,{...t.surcharges[0],observed:past})
        assert.ok(!previousPrices(t))
      }
      validate({trips:[t]})
    }
  }
})
test('응답 유실과 충돌은 한 번만 다시 읽고, 재확인은 쓰지 않습니다',async()=>{
  const edit={sha:'a',data:{b:1,a:['여행']}}
  for(const status of [0,409,-1,502]) {
    const calls=[]
    const file=await commitConfig({},edit,false,async(a,k,v)=>{
      calls.push(v?'put':'get')
      if(v) throw new ApiError('오류',status)
      return {sha:'b',data:{a:['여행'],b:1}}
    })
    assert.deepEqual(calls,['put','get'])
    assert.equal(file.sha,'b')
  }
  await assert.rejects(commitConfig({},edit,false,async()=>{throw new ApiError('오류')}),{uncertain:true})
  await assert.rejects(commitConfig({},edit,true,async(a,k,v)=>{
    assert.equal(v,undefined)
    return {sha:'b',data:{other:true}}
  }),{status:409})
})
test('세분화된 키와 키 만들기 주소의 권한 및 만료일을 확인합니다',()=>{
  for(const token of ['example','gho_'+'example','ghp_'+'example','github_pat_']) assert.throws(()=>connection('sample/travel',token))
  const query=new URL(keyURL).searchParams
  assert.deepEqual(Object.fromEntries(query),{name:'항공권 알림',expires_in:'30',contents:'write'})
  assert.match(main,/키 바꾸기/)
})
test('첫 확인 전에는 빈 현황을 안내합니다',()=>{
  assert.equal(resultState(null,'b'),'missing')
  assert.match(views,/아직 확인 결과가 없습니다/)
  assert.match(main,/summary.reason.status===404/)
})
test('저장과 새로고침 진행 상태를 알립니다',async()=>{
  assert.match(await file('index.html'),/aria-live="polite"/)
  for(const text of ['저장하고 있습니다','저장했습니다','새로고침하고 있습니다','새로고침했습니다']) assert.ok(main.includes(text))
})
test('손익분기점과 최소 절약액을 구분합니다',()=>{
  assert.match(views,/o\.break_even/)
  assert.match(views,/최소 절약액/)
})
test('변경한 금액과 확인일의 메모만 지웁니다',()=>{
  const t=trip(),s=t.surcharges[0]
  s.observed=past;s.note='금액 근거'
  putCharge(t,{...s})
  assert.equal(t.surcharges[0].note,s.note)
  putCharge(t,{...s,observed:'2021-03-03'})
  assert.equal(t.surcharges[0].note,undefined)
  const m=t.manual[0],r=m.rows[0]
  m.observed=past;r.note='공동 메모'
  putFares(t,m.party,r.depart,m.return,past,{JL:42})
  assert.equal(r.note,'공동 메모')
  assert.equal(m.rows.find(row=>row.fares.JL).note,undefined)
  putFares(t,m.party,r.depart,m.return,past,{JL:43})
  assert.equal(m.rows.filter(row=>row.fares.JL).length,1)
})
test('연속 저장은 선택을 유지합니다',()=>{
  assert.match(editor,/mode,party:party.label,depart,back,code,month/)
  assert.match(main,/render\(false,position\)/)
})
test('현황 형식이 달라도 설정 파일을 먼저 반영합니다',()=>{
  assert.ok(main.indexOf('config=file.value')<main.indexOf('result?.schema'))
})
test('키 입력 중 업데이트와 다른 탭의 해제를 구분합니다',()=>{
  assert.match(main,/!typing && !connecting/)
  assert.match(main,/if\(demo\|\|!config\|\|!currentSession\(\)\) return/)
  assert.match(main,/return forget\(false\)/)
})

const usd=amount=>({currency:'USD',amount,observed:null})
const entry=(day,totals,now,next)=>({day,totals,charges:{JL:[now,next]}})
test('할증료 발표와 총액 변동을 전날과 비교합니다',()=>{
  const c=changes([entry('2021-03-02',{JL:100},usd(50),'미발표'),entry('2021-03-03',{JL:90},usd(50),usd(30))])
  assert.equal(c.since,'2021-03-02')
  assert.deepEqual(c.items.map(x=>x.kind),['new','fare'])
  assert.deepEqual([c.items[0].month,c.items[0].from.amount,c.items[0].to.amount],['2021-04',50,30])
})
test('달이 바뀌어도 같은 발권 월의 할증료끼리 비교합니다',()=>{
  const c=changes([entry('2021-03-31',{JL:100},usd(50),usd(30)),entry('2021-04-01',{JL:100},usd(30),'미발표')])
  assert.deepEqual(c.items,[])
  const y=changes([entry('2021-12-31',{},usd(50),usd(30)),entry('2022-01-01',{},usd(31),'미발표')])
  assert.deepEqual(y.items.map(x=>[x.kind,x.month]),[['charge','2022-01']])
})
test('빈 금액은 변동으로 보지 않고 마지막 변화를 남깁니다',()=>{
  assert.equal(changes([]),undefined)
  assert.equal(changes([entry('2021-03-01',{JL:1},usd(1),'미발표')]),undefined)
  const c=changes([entry('2021-03-01',{JL:1},usd(1),'미발표'),entry('2021-03-02',{JL:2},usd(1),'미발표'),
    entry('2021-03-03',{JL:null},'확인 실패','미발표'),{day:'2021-03-04',totals:{JL:null}}])
  assert.deepEqual([c.items.length,c.last.day],[0,'2021-03-02'])
})
test('발표를 기다리는 항공사는 판단과 같은 순서로 고릅니다',()=>{
  const o=(code,upcoming,even,stale='')=>({code,upcoming,even,stale})
  const t=(code,...options)=>({best:{code},options})
  assert.equal(awaited(t('JL',o('NH','미발표',3),o('JL','미발표',5))).code,'JL')
  assert.equal(awaited(t('JL',o('JL','직접 확인 필요',5),o('KE','미발표',null),o('OZ','미발표',-1),o('NH','미발표(게시 전)',0))).code,'NH')
  assert.equal(awaited(t('JL',o('NH','미발표',3,'가격이 오래됨'))),undefined)
})
