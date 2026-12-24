import {test} from 'node:test'
import assert from 'node:assert/strict'
import {chargeCurrency,chargeQuestion,amountOf,fareQuestion,saveHint,draft,today} from '../model.js'
import {prices,settings} from '../editor.js'
import {questionPanel} from '../ui.js'
import {commitConfig,ApiError} from '../api.js'
import {example} from '../demo.js'

test('같은 항공사의 해당 월 입력, 결과, 다른 달 입력 순으로 통화를 고릅니다',()=>{
  const trip={surcharges:[
    {airline:'JL',month:'2032-02',currency:'KRW'},
    {airline:'NH',month:'2032-01',currency:'USD'}
  ]}
  const result={months:['2032-02','2032-03'],options:[
    {code:'JL',current:{currency:'USD'},upcoming:'미발표'},
    {code:'NH',current:{currency:'USD'},upcoming:{currency:'KRW'}}
  ]}
  assert.equal(chargeCurrency(trip,result,'JL','2032-02'),'KRW')
  assert.equal(chargeCurrency(trip,result,'JL','2032-03'),'USD')
  assert.equal(chargeCurrency(trip,result,'NH','2032-03'),'KRW')
  assert.equal(chargeCurrency(trip,null,'NH','2032-03'),'USD')
  assert.equal(chargeCurrency(trip,result,'OZ','2032-03'),'')
  assert.throws(()=>amountOf('200','OZ',true,''),/통화/)
})

test('할증료는 0과 경계값을 제외하고 통화 착오를 확인합니다',()=>{
  for(const n of [0,1000,45000]) assert.equal(chargeQuestion('JL','KRW',n),undefined)
  for(const n of [0,10.5,1000]) assert.equal(chargeQuestion('JL','USD',n),undefined)
  assert.match(chargeQuestion('JL','KRW',999),/999원/)
  assert.match(chargeQuestion('JL','USD',1000.01),/1,000.01달러/)
})

test('원화 기호와 모호한 점 표기, 인원별 왕복 총액을 구분합니다',()=>{
  assert.equal(amountOf('₩ 456,700','JL'),456700)
  assert.equal(amountOf('₩40,500','JL',true),40500)
  for(const charge of [true,false]) assert.throws(()=>amountOf('3.000','JL',charge),/천 단위/)
  assert.throws(()=>amountOf('₩120','JL',true,'USD'))
  assert.equal(fareQuestion({JL:30000,NH:'none'},3),undefined)
  assert.match(fareQuestion({JL:29999,NH:30000},3),/JL/)
  assert.doesNotMatch(fareQuestion({JL:29999,NH:30000},3),/NH/)
})

test('도시 또는 공항이 바뀌면 PC 확인 시점을 안내합니다',async()=>{
  const t=example().config.trips[0]
  for(const field of ['city','origin','destination']) assert.match(saveHint(t,{...t,[field]:'XYZ'}),/PC/)
  await assert.rejects(commitConfig({},{data:{changed:true},sha:'same'},false,async(a,k,edit)=>{
    if(edit) throw new ApiError('끊김')
    return {data:{},sha:'same'}
  }),/저장되지 않았습니다/)
})

// Minimal controls for exercising the actual editor callbacks without browser dependencies.
class Control {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={}}
  append(...items){this.children.push(...items.map(x=>typeof x==='string'?{textContent:x}:x))}
  replaceChildren(...items){this.children=[];this.append(...items)}
  get firstChild(){return this.children[0]}
  get lastChild(){return this.children.at(-1)}
  addEventListener(){}
  setAttribute(){}
  removeAttribute(){}
  focus(){document.activeElement=this}
  all(tag){return [this,...this.children.flatMap(x=>x.all?.(tag)||[])].filter(el=>el.tag===tag)}
  field(name){return this.all('label').find(l=>l.firstChild.textContent?.startsWith(name)).lastChild}
  click(name){this.all('button').find(b=>b.lastChild.textContent===name).onclick()}
  change(value){this.value=value; (this.oninput||this.onchange)({target:this})}
}
globalThis.document={createElement:tag=>new Control(tag),createElementNS:(_,tag)=>new Control(tag)}

test('안내를 교체하거나 취소해도 모든 잠금을 풀고 처음의 초점으로 돌아갑니다',()=>{
  const trigger=new Control(),notice=new Control(),area={},refresh={},item={}
  const root={querySelector:()=>area,querySelectorAll:()=>[refresh]}
  const nav={querySelectorAll:()=>[item]}
  const panel=questionPanel(notice,root,nav)
  for(const close of [panel.close,()=>notice.onkeydown({key:'Escape'})]) {
    panel.open(trigger,new Control())
    assert.ok(root.inert && nav.inert && area.disabled && refresh.disabled && item.disabled)
    assert.equal(document.activeElement,notice)
    panel.open(new Control(),new Control())
    close()
    assert.ok(!root.inert && !nav.inert && !area.disabled && !refresh.disabled && !item.disabled)
    assert.equal(document.activeElement,trigger)
  }
})

function editor(){
  const {config,app}=example(),cfg=draft(config),t=cfg.trips[0]
  const date='2023-02-04'
  t.manual=[{party:t.parties[0].label,observed:date,return:t.return_dates.primary,
    rows:[{depart:t.parties[0].depart.primary,fares:{JL:764300},previous_conditions:true}]}]
  t.surcharges=[{airline:'NH',currency:'USD',month:today().slice(0,7),amount:83,observed:date,previous_conditions:true}]
  let pane,question,saved
  const show=position=>pane=prices(cfg,t,save,null,go=>go(),()=>{},assert.fail,position,
    (...args)=>question=args,app.trips[0])
  function save(data,id,hint,position){saved=data.trips[0];show(position)}
  show()
  return {show,get pane(){return pane},get saved(){return saved},get question(){return question}}
}

test('연속 저장은 확인일을 지키고 가격 입력을 새로 열면 오늘로 돌아옵니다',()=>{
  const e=editor(),past='2023-03-04'
  e.pane.field('확인일').change(past)
  e.pane.field('일본항공').change('₩457,800')
  e.pane.click('가격 저장')
  assert.equal(e.pane.field('확인일').value,past)
  e.pane.field('출국일').change('2032-04-11')
  e.pane.field('일본항공').change('454000')
  e.pane.click('가격 저장')
  assert.equal(e.saved.manual.at(-1).observed,past)
  e.pane.field('입력 항목').change('charge')
  assert.equal(e.pane.field('확인일').value,today())
  e.pane.field('한 명의 편도').change('23000')
  e.pane.click('할증료 저장')
  assert.equal(e.saved.surcharges.at(-1).observed,today())
  e.show()
  assert.equal(e.pane.field('확인일').value,today())
})

test('저장하지 않은 확인일은 버리고 자정이 지나면 새 날짜로 시작합니다',t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2030-05-01T23:58:00+09:00')})
  const e=editor()
  e.pane.field('확인일').change('')
  e.pane.field('출국일').change('2032-04-11')
  assert.equal(e.pane.field('확인일').value,'2030-05-01')
  t.mock.timers.setTime(Date.parse('2030-05-02T00:02:00+09:00'))
  e.pane.field('출국일').change('2032-04-10')
  assert.equal(e.pane.field('확인일').value,'2030-05-02')
})

test('이전 조건의 두 금액에 표시하고 항공사·통화 변경에 단위를 맞춥니다',()=>{
  const e=editor()
  const marked=()=>e.pane.all('p').some(p=>p.firstChild?.textContent?.includes('이전 조건'))
  assert.ok(marked())
  e.pane.field('입력 항목').change('charge')
  assert.equal(e.pane.field('통화').value,'KRW')
  e.pane.field('항공사').change('NH')
  assert.equal(e.pane.field('통화').value,'USD')
  assert.ok(marked())
  assert.ok(e.pane.field('한 명의 편도 할증료(달러)'))
  e.pane.field('통화').change('KRW')
  assert.ok(e.pane.field('한 명의 편도 할증료(원)'))
  e.pane.click('할증료 저장')
  assert.equal(e.saved,undefined)
  e.question[2].onclick()
  assert.equal(e.saved.surcharges.at(-1).currency,'KRW')
})

test('소액 질문에서 계속 편집을 선택하면 쓰지 않고 입력을 남깁니다',()=>{
  const e=editor()
  e.pane.field('일본항공').change('8590')
  e.pane.click('가격 저장')
  e.question[1].onclick()
  assert.equal(e.saved,undefined)
  assert.equal(e.pane.field('일본항공').value,'8590')
})

test('예시 설정에서는 키를 바꾸는 단추를 숨깁니다',()=>{
  const cfg=draft(example().config)
  for(const change of [null,()=>{}]){
    const pane=settings(cfg,cfg.trips[0],null,null,null,null,null,false,change)
    assert.equal(pane.all('button').some(b=>b.lastChild.textContent==='키 바꾸기'),!!change)
  }
})
