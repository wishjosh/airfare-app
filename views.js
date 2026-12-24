import {h,svg,p,sub,button,row,details,link,won,money,time} from './ui.js'
import {airline,awaited,changes,unannounced} from './model.js'

const sentence={
  '지금 사기':['지금 구매를 권합니다.','buy'],
  '발표 대기':['할증료 발표를 기다려 주세요.','pending'],
  '직접 확인 필요':['결제 금액을 확인해 주세요.','check'],
  '자료 부족':['판단할 자료가 부족합니다.','short'],
  '다음 달까지 기다리기':['다음 달까지 기다려 보세요.','wait'],
}
const plain=name=>name.replace(/ ?\(\w{2}\)$/,'')
const amount=c=>typeof c==='string'?(unannounced(c)?'발표 전':c==='직접 확인 필요'?'확인 필요':c):c?.amount!=null?
  c.amount.toLocaleString('ko-KR')+(c.currency==='USD'?'달러':'원'):'확인 전'
const monthName=m=>Number(m.slice(5,7))+'월'
const short=d=>Number(d.slice(5,7))+'/'+Number(d.slice(8,10))
const date=d=>short(d)+'('+'일월화수목금토'[new Date(d+'T00:00Z').getUTCDay()]+')'
const section=(title,...items)=>h('section',{className:'card'},h('h2',{},title),...items)

function move(from,to,text) {
  if(from===to) return sub('변동 없음')
  return p((to<from?'▼ ':'▲ ')+text(Math.abs(to-from))+(to<from?' 내림':' 오름'),to<from?'down':'up')
}
function chargeMove(from,to) {
  return from?.amount!=null && to?.amount!=null && from.currency===to.currency &&
    move(from.amount,to.amount,n=>amount({currency:to.currency,amount:Number(n.toFixed(2))}))
}
const line=(name,...values)=>h('div',{className:'line'},h('b',{},name),h('div',{},...values))

// What to do for each possible announcement, relative to the amount charged now.
function choices(t) {
  const o=t.verdict==='발표 대기'&&awaited(t)
  if(!o || !t.best || o.code===t.best.code || !o.current?.currency) return null
  const drop=o.current.amount-o.even
  if(drop<=0) return null
  const step=o.current.currency==='USD'?1:100
  const cut=amount({currency:o.current.currency,amount:Math.ceil(drop/step)*step})
  const name=plain(o.name),month=monthName(t.months[1])
  return [p(name+'의 '+month+' 할증료가 나오면 결정하세요. 지금은 '+amount(o.current)+'입니다.'),
    line(cut+' 이상 내리면',h('b',{},name)),line('덜 내리거나 오르면',h('b',{},plain(t.best.name)))]
}
function advice(t) {
  const [title,cls]=sentence[t.verdict]||[t.verdict,'']
  return h('section',{className:'hero'},sub('지금 할 일'),h('h1',{className:cls},title),
    choices(t)||p(t.app_reason??t.reason),
    t.best&&line('지금 최저가',h('span',{className:'lowest'},plain(t.best.name)+' ',money(t.best.total))))
}

function changed(c) {
  const name=plain(airline(c.code))
  if(c.kind==='fare') return line(name+' 총액',won(c.from)+' → '+won(c.to),move(c.from,c.to,won))
  if(c.kind==='new') return line(name+' '+monthName(c.month)+' 할증료',amount(c.to),chargeMove(c.from,c.to))
  return line(name+' '+monthName(c.month)+' 할증료',amount(c.from)+' → '+amount(c.to),chargeMove(c.from,c.to))
}
function news(diff) {
  if(!diff) return section('달라진 점',sub('하루 더 확인하면 전날과 비교해 보여 드립니다.'))
  const now=diff.items.length
  return section('달라진 점',sub(short(diff.since)+' → '+short(diff.day)+' 확인 결과 비교'),
    now?diff.items.map(changed):p('총액과 할증료 모두 그대로입니다.'),
    !now&&diff.last&&details('마지막 변화 · '+short(diff.last.day),diff.last.items.map(changed)))
}

function charges(t) {
  const visible=!!t.assumption
  const [now,next]=t.months.map(monthName)
  const stamp=t.successes['유류할증료']
  return section('할증료 발표',
    sub('1인 편도 · '+(visible?now+' → '+next:now)+(stamp?' · '+stamp.slice(5).replace('-','/')+' 확인':'')),
    !visible&&sub('출발 전에 다음 달 할증료를 적용받기 어렵습니다.'),
    t.historical&&p(t.historical+' 기준의 지난 할증료를 표시합니다.','warn'),
    t.options.slice().sort((a,b)=>visible&&(unannounced(b.upcoming)-unannounced(a.upcoming))).map(o=>line(plain(o.name),
      visible?[amount(o.current)+' → ',h('span',{className:unannounced(o.upcoming)?'pending':''},amount(o.upcoming))]:amount(o.current),
      visible&&chargeMove(o.current,o.upcoming))))
}

function cheapest(t,trip,editPrice) {
  const o=t.options.find(o=>o.code===t.best?.code)
  const observed=o?.legs.map(f=>f.observed).sort()[0]
  return h('section',{className:'card'},row(h('h2',{},'지금 가장 싼 항공권'),button('가격 입력',editPrice,'soft','입력')),
    o?[h('div',{className:'best'},h('b',{},plain(o.name)+(trip?.nonstop?' 직항':'')+(t.best.provisional?' · 재확인 전':'')),money(t.best.total)),
      o.legs.map(f=>line(f.party+' '+f.size+'명',date(f.depart)+' → '+date(f.back),money(f.amount))),
      observed&&sub(short(observed)+'에 확인한 가격입니다. 그 뒤 좌석이 남아 있는지는 결제 화면에서 확인해 주세요.')]:
      p('최신 가격이 없습니다. 항공사별 총액을 다시 확인해 주세요.'))
}

function carrier(o,t) {
  const visible=!!t.assumption
  const months=t.months.map(monthName)
  const gap=o.total!=null&&t.best?o.total-t.best.total:null
  return h('details',{className:'carrier'},
    h('summary',{},h('b',{},plain(o.name)),h('span',{className:'money'},o.total==null&&o.previous!=null?'지난 가격':won(o.total)),
      visible&&h('span',{className:'money'},o.projected!=null?won(o.projected):typeof o.upcoming==='string'?amount(o.upcoming):'—')),
    o.stale&&p((o.reference||o.stale)+' · 이전 총액은 '+won(o.previous)+'입니다.','warn'),
    gap!=null&&p(gap?'지금 최저가보다 '+won(gap)+' 비쌉니다.':'지금 가장 저렴합니다.'),
    visible&&p(o.break_even||'가격이나 할증료 자료가 부족해 손익분기점을 알 수 없습니다.'),
    !o.legs.length&&sub('비교할 왕복 가격이 없습니다.'),
    o.legs.map(f=>[line(f.party+' '+f.size+'명',date(f.depart)+' → '+date(f.back),money(f.amount)),sub(f.source+' · '+f.observed)]),
    o.primary!==o.total&&sub('기본 날짜 총액 · '+won(o.primary)),
    [o.current,o.upcoming].map((c,i)=>c?.observed&&sub(months[i]+' 편도 할증료 직접 확인일 · '+c.observed)))
}
function compare(t) {
  const next=t.assumption&&monthName(t.months[1])
  return h('section',{className:'card compare'+(next?'':' single')},h('h2',{},'항공사 비교'),
    h('div',{className:'head sub','aria-hidden':true},h('span',{},'눌러서 자세히'),h('span',{},'지금 총액'),next&&h('span',{},next+' 예상')),
    [...t.options].sort((a,b)=>(a.total??Infinity)-(b.total??Infinity)).map(o=>carrier(o,t)),
    sub('모두 같은 항공사로 왕복하고 같은 날 돌아오는 가격입니다. 귀국편이 여러 대면 결제할 때 같은 편을 골라 주세요. '+t.assumption+(next?' 기다리기를 권할 때는 설정한 최소 절약액도 고려합니다.':'')),
    (t.notices||[]).filter(n=>n.kind==='manual').map(n=>sub(n.text)))
}

export function status(app,t,editPrice,history,trip) {
  if(!t) return h('div',{},p('아직 확인 결과가 없습니다. 잠시 후 새로고침해 주세요.'),button('가격 입력',editPrice,'soft','입력'))
  if(t.finished) return h('h1',{},t.finished)
  const issue=app.issues?.find(i=>i.id===t.id)
  const days=history?.trips?.[t.id]
  const diff=changes(Array.isArray(days)?days:[])
  const update=news(diff)
  if(diff?.items.length) update.classList.add('fresh')
  const cards=[charges(t),cheapest(t,trip,editPrice)]
  return h('div',{className:'home'},advice(t),
    ...(diff?.items.length?[update,...cards]:[...cards,update]),compare(t),
    details('자료 출처와 확인 시각',sub('모든 시각은 한국 시각입니다.'),
      Object.entries(app.checks||{}).map(([k,v])=>h('section',{},h('b',{},k),p('마지막 시도 · '+v),p('마지막 성공 · '+(t.successes[k]||'기록 없음')))),
      app.fx&&p(app.fx.name+' · '+app.fx.day+' 기준 1달러당 '+won(app.fx.value)),
      link(t.url,'월별 할증료 표 보기'),issue&&link(issue.url,'알림 이슈 보기')))
}

function chart(days) {
  const codes=[...new Set(days.flatMap(d=>Object.keys(d.totals)))]
  const values=days.flatMap(d=>Object.values(d.totals)).filter(Number.isFinite)
  if(!values.length) return sub('가격을 확인하면 날짜별 총액을 여기에 표시합니다.')
  const low=Math.min(...values),high=Math.max(...values)
  const y=n=>high===low?67:113-(n-low)/(high-low)*89
  const x=i=>8+(Date.parse(days[i].day)-Date.parse(days[0].day))/
    Math.max(1,Date.parse(days.at(-1).day)-Date.parse(days[0].day))*264
  const plot=svg('svg',{viewBox:'0 0 280 138',class:'plot',role:'img','aria-label':'항공사별 왕복 총액 추이입니다. 아래에서 날짜별 금액을 확인할 수 있습니다.'})
  const legend=[]
  const patterns=['none','6 3','2 3','7 3 2 3']
  codes.forEach((code,i)=>{
    const attrs={class:'series'+(i%4),fill:'none',stroke:'currentColor','stroke-width':2,
      'stroke-dasharray':patterns[i%patterns.length]}
    const label=svg('svg',{width:30,height:12,'aria-hidden':true},svg('path',{...attrs,d:'M0 6H30'}))
    legend.push(h('span',{},label,airline(code)))
    let points='',prev=false
    days.forEach((day,j)=>{
      const v=day.totals[code]
      if(v!=null) {
        points+=(prev?'L':'M')+x(j)+' '+y(v)
        plot.append(svg('circle',{cx:x(j),cy:y(v),r:2.2,class:attrs.class,fill:'currentColor'}))
      }
      prev=v!=null
    })
    plot.append(svg('path',{...attrs,d:points}))
  })
  for(const v of new Set([low,high])) {
    plot.prepend(svg('path',{d:'M8 '+y(v)+'h264',class:'gridline'}))
    plot.append(svg('text',{x:8,y:y(v)+(v===high?-9:18),fill:'currentColor'},won(v)))
  }
  const table=days.slice().reverse().map(d=>h('section',{},h('b',{},d.day),
    Object.entries(d.totals).map(([k,v])=>row(airline(k),money(v)))))
  return h('div',{},days.filter(d=>Object.values(d.totals).some(Number.isFinite)).length>1?
    h('div',{},plot,row(h('span',{},days[0].day),h('span',{},days.at(-1).day)),h('div',{className:'legend'},legend),details('날짜별 총액 보기',table)):
    h('div',{},sub('가격을 하루 더 확인하면 그래프가 나타납니다.'),table))
}
export function records(history,id) {
  const entries=history?.trips?.[id]
  const days=Array.isArray(entries)?entries:[]
  const alerts=history?.alerts.filter(a=>a.id===id).reverse()||[]
  return h('div',{},h('h1',{},'왕복 총액의 변화'),chart(days),h('h2',{},'지난 알림'),
    alerts.length?alerts.map(a=>h('article',{},sub(time(a.time)),p(a.app_text??a.text,'alert'))):sub('아직 받은 알림이 없습니다.'))
}
