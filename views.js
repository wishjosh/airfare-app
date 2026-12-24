import {h,svg,p,sub,button,row,group,details,link,won,money,time} from './ui.js'
import {airline} from './model.js'

const sentence={
  '지금 사기':['지금 구매를 권합니다.','buy'],
  '발표 대기':['할증료 발표를 기다려 주세요.','pending'],
  '직접 확인 필요':['결제 금액을 확인해 주세요.','check'],
  '자료 부족':['판단할 자료가 부족합니다.','short'],
  '다음 달까지 기다리기':['다음 달까지 기다려 보세요.','wait'],
}
const amount=c=>typeof c==='string'?c:c?.amount!=null?
  c.amount.toLocaleString('ko-KR')+(c.currency==='USD'?'달러':'원'):'확인 전'
const fee=c=>h('span',{className:'money'},amount(c))

function gauge(o,visible) {
  if(!visible) return sub('출발 전에 다음 달 할증료를 적용받기 어렵습니다.')
  if(o.even==null) return sub('가격이나 할증료 자료가 부족해 손익분기점을 알 수 없습니다.')
  if(o.even<0) return sub(o.break_even)
  const unit=o.current.currency
  const next=o.upcoming_mark ?? (o.upcoming?.currency===unit?o.upcoming.amount:null)
  const now=o.current.amount
  const x=n=>5+n/Math.max(1,now,next,o.even)*244
  const mark=(n,y,shape)=>svg('g',{transform:'translate('+x(n)+' '+y+')',class:shape},
    svg('path',{d:shape==='now'?'M-5 -6h10L0 1Z':'M-5 6h10L0 -1Z'}))
  const scale=svg('svg',{viewBox:'0 0 254 30',class:'scale','aria-hidden':true},
    svg('rect',{x:5,y:12,width:244,height:6,rx:3,class:'track'}),
    svg('rect',{x:5,y:12,width:x(o.even)-5,height:6,rx:3,class:'region'}),
    svg('line',{x1:x(o.even),x2:x(o.even),y1:8,y2:22,stroke:'currentColor','stroke-width':2}),
    mark(now,9,'now'))
  if(next!=null) scale.append(mark(next,21,'next'))
  return h('div',{className:'gauge'},scale,
    h('div',{className:'keys'},
      h('span',{},'▼ 이번 달'),h('span',{},'│ 분기점 ',fee({currency:unit,amount:Math.round(o.even)})),
      next!=null&&h('span',{},'▲ 다음 달')),
    o.even>0&&p('지금 최저가보다 싸지는 구간','region-label'),
    o.even>0&&sub('기다리기를 권할 때는 설정한 최소 절약액도 고려합니다.'),
    sub(o.even===0?'할증료가 없어야 최저가와 같아집니다.':o.break_even))
}

function carrier(o,t) {
  const visible=!!t.assumption
  const months=t.months.map(m=>Number(m.slice(-2))+'월')
  return h('article',{},h('h3',{},o.name),
    o.stale&&p((o.reference||o.stale)+' · 이전 총액은 '+won(o.previous)+'입니다.','warn'),
    group(h('div',{},sub('현재 총액'),money(o.total)),
      visible&&h('div',{},sub(months[1]+' 예상 총액'),money(o.projected))),
    h('div',{className:'charge'},'편도 할증료 ',fee(o.current),visible&&' → ',visible&&fee(o.upcoming)),
    gauge(o,visible),
    details('일행별 왕복 가격과 확인일',p('기본 날짜 총액 · '+won(o.primary)),
      !o.legs.length&&sub('비교할 왕복 가격이 없습니다.'),
      o.legs.map(f=>h('section',{},row(h('b',{},f.party+' '+f.size+'명'),money(f.amount)),
        p(f.depart+' 출국 → '+f.back+' 귀국'),sub(f.source+' · '+f.observed))),
      [o.current,o.upcoming].map((c,i)=>c?.observed&&sub(months[i]+' 편도 할증료 직접 확인일 · '+c.observed))))
}

export function status(app,t,editPrice) {
  if(!t) return h('div',{},p('아직 확인 결과가 없습니다. 잠시 후 새로고침해 주세요.'),button('가격 입력',editPrice,'soft','입력'))
  if(t.finished) return h('h1',{},t.finished)
  const [title,cls]=sentence[t.verdict]||[t.verdict,'']
  const issue=app.issues?.find(i=>i.id===t.id)
  return h('div',{},h('section',{className:'hero'},
    h('h1',{className:cls},title),p(t.app_reason??t.reason),
    (t.notices||[]).filter(n=>n.kind==='manual').map(n=>sub(n.text)),
    t.best&&h('div',{className:'best'},sub((t.best.provisional?'재확인 전':'현재')+' 최저 총액 · '+t.best.name),money(t.best.total))),
    row(h('h2',{},'항공사별 왕복가'),button('가격 입력',editPrice,'soft','입력')),
    t.historical&&p(t.historical+' 기준의 지난 할증료를 표시합니다.','warn'),
    [...t.options].sort((a,b)=>(a.total??Infinity)-(b.total??Infinity)).map(o=>carrier(o,t)),
    sub('귀국편은 다른 항공사일 수 있습니다. '+t.assumption),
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
