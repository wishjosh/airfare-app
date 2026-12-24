export const airlines = {
  KE:'대한항공', OZ:'아시아나항공', '7C':'제주항공', LJ:'진에어', ZE:'이스타항공',
  BX:'에어부산', RS:'에어서울', YP:'에어프레미아', UA:'유나이티드', RF:'에어로케이',
  WE:'파라타항공', JL:'일본항공', NH:'전일본공수', QF:'콴타스항공', TW:'티웨이항공',
}
export const airline = code => airlines[code] ? airlines[code] + ' (' + code + ')' : code
export const today = (now = Date.now()) => new Date(+now + 9*3600000).toISOString().slice(0,10)
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const unique = a => new Set(a).size === a.length
function check(ok, name) {
  if (!ok) throw new Error(name + ' 항목을 확인해 주세요.')
}
function number(n, name, min=1, decimal=false) {
  check((decimal ? Number.isFinite(n) : Number.isSafeInteger(n)) && n >= min, name)
  return n
}
function text(v, name, pattern=/^.+$/) {
  check(typeof v === 'string' && v.trim() && pattern.test(v) && !v.includes('\n'), name)
}
function day(v, name) {
  text(v,name,/^\d{4}-\d\d-\d\d$/)
  const d = new Date(v+'T00:00:00Z')
  check(!v.startsWith('0000') && Number.isFinite(+d) && d.toISOString().startsWith(v),name)
}
function tables(a=[], name) {
  check(Array.isArray(a) && a.every(object),name)
  return a
}
export function dates(value) {
  return object(value) ? [value.primary,...(value.flex ?? [])] : [value]
}
function validDates(value,name) {
  if (object(value) && 'flex' in value) check(Array.isArray(value.flex),name)
  const list = dates(value)
  list.forEach(d => day(d,name))
  check(unique(list),name+' 중복')
  return list
}

export function validate(cfg) {
  check(object(cfg),'설정')
  check(!('timezone' in cfg) || cfg.timezone==='KST','시간대')
  if ('app_url' in cfg) text(cfg.app_url,'앱 주소',/^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?(?:\/[^\s()<>]*)?$/)
  const {monthly_search_limit:limit=250, reserve=Math.min(20,limit-1),
    change_percent:percent=5, min_saving:saving=100000, buy_days:buy=14,
    fresh_days:fresh=3, prices={}, trips} = cfg
  number(limit,'월 검색 한도')
  check(number(reserve,'남길 횟수',0)<limit,'월 검색 한도와 남길 횟수')
  number(percent,'변동률',0.01,true)
  number(saving,'최소 절약액')
  number(buy,'구매 기한',0)
  number(fresh,'가격 유효 기간',0)
  check(object(prices),'가격 조회')
  const {party_price_mode:mode='total',flex_every_days:flex=3,probe_every_days:probe=3,primary_every_days:primary=1}=prices
  check(['total','per_person'].includes(mode),'가격 단위')
  number(primary,'기본 날짜 조회 간격')
  number(flex,'후보 조회 간격')
  number(probe,'좌석 확인 간격')
  check(tables(trips,'여행').length && unique(trips.map(t=>t.id)),'여행 목록과 식별자')
  for (const t of trips) {
    const {id,title=id,status='active',origin='ICN',destination,city,nonstop=true,
      same_return:same=true,currency='KRW',airlines:codes,return_dates:back=t.return,
      parties=[{label:'일행',adults:t.adults,children:t.children,depart:t.depart}]} = t
    text(id,'여행 식별자',/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    text(title,'여행 이름')
    check(['active','paused','bought'].includes(status),'여행 상태')
    text(origin,'출발 공항',/^[A-Z]{3}$/)
    text(destination,'도착 공항',/^[A-Z]{3}$/)
    text(city,'도시')
    check(typeof nonstop==='boolean' && typeof same==='boolean' && currency==='KRW','여행 조건')
    check(Array.isArray(codes) && codes.length && unique(codes),'항공사 목록과 중복')
    codes.forEach(c=>text(c,'항공사 코드',/^[A-Z0-9]{2}$/))
    if ('target_total' in t) number(t.target_total,'목표가')
    const returns=validDates(back,'귀국일')
    const labels=new Map()
    check(tables(parties,'일행').length,'일행')
    for(const {label,adults=1,children=0,depart} of parties) {
      text(label,'일행 이름')
      check(!labels.has(label),'일행 이름 중복')
      check(number(adults,'성인')+number(children,'소아',0)<=9,'일행별 인원(최대 9명)')
      const ds=validDates(depart,'출국일')
      check(ds.every(d=>returns.every(r=>d<r)),'출국일과 귀국일 순서')
      labels.set(label,ds)
    }
    for(const s of tables(t.surcharges,'할증료')) {
      check(codes.includes(s.airline) && ['KRW','USD'].includes(s.currency),'할증료 항공사와 통화')
      number(s.amount,'할증료',0,true)
      text(s.month,'발권 월')
      day(s.month+'-01','발권 월')
      day(s.observed,'할증료 확인일')
    }
    for(const m of tables(t.manual,'직접 입력 가격')) {
      check(labels.has(m.party) && returns.includes(m.return),'가격의 일행과 귀국일')
      day(m.observed,'가격 확인일')
      check(tables(m.rows,'가격 목록').length,'가격 목록')
      for(const row of m.rows) {
        check(labels.get(m.party).includes(row.depart),'가격의 출국일')
        check(object(row.fares) && Object.keys(row.fares).length,'가격')
        for(const [code,fare] of Object.entries(row.fares)) {
          check(codes.includes(code),'가격의 항공사')
          if(fare!=='none') number(fare,'왕복 총액')
        }
      }
    }
  }
}

// Expand shorthand for the editor without altering the received file.
export function draft(config) {
  const copy=structuredClone(config)
  for(const t of copy.trips) {
    t.title ??= t.id
    t.origin ??= 'ICN'
    t.status ??= 'active'
    t.same_return ??= true
    t.nonstop ??= true
    t.return_dates ??= t.return
    t.parties ??= [{label:'일행',adults:t.adults,children:t.children,depart:t.depart}]
    for(const p of t.parties) {
      p.adults ??= 1
      p.children ??= 0
    }
    for(const [obj,k] of [[t,'return_dates'],...t.parties.map(p=>[p,'depart'])]) {
      if(typeof obj[k]==='string') obj[k]={primary:obj[k]}
      obj[k].flex ??= []
    }
  }
  return copy
}

// Match parties by identity, including simultaneous renames and label swaps.
export function reconcile(t, originalLabels) {
  const byName=new Map(t.parties.map(p=>[originalLabels.get(p),p]))
  const before=JSON.stringify([t.manual,t.surcharges])
  if(t.manual) t.manual=t.manual.filter(m=>{
    const p=byName.get(m.party)
    if(!p || !dates(t.return_dates).includes(m.return)) return false
    m.party=p.label
    m.rows=m.rows.filter(row=>{
      for(const code in row.fares) if(!t.airlines.includes(code)) delete row.fares[code]
      return dates(p.depart).includes(row.depart) && Object.keys(row.fares).length
    })
    return m.rows.length
  })
  if(t.surcharges) t.surcharges=t.surcharges.filter(s=>t.airlines.includes(s.airline))
  return before!==JSON.stringify([t.manual,t.surcharges])
}

export function checkObserved(value,now=Date.now()) {
  day(value,'확인일')
  if(value>today(now)) throw Error('확인일은 한국 시각으로 오늘 또는 지난 날짜를 선택해 주세요.')
}
export function amountOf(raw,code,charge=false,currency='KRW') {
  const value=String(raw??'').replace(/\s/g,'')
  if(!value && !charge) return null
  if(!currency) throw Error('할증료 통화를 선택해 주세요.')
  const numeric=currency==='KRW'?value.replace(/^₩/,'').replace(/원$/,''):value
  if(currency==='KRW' && numeric.includes('.') && (!charge || /\.\d{3}$/.test(numeric)))
    throw Error(airline(code)+' 금액의 점을 소수점과 천 단위 구분 중 어느 뜻으로 썼는지 알 수 없습니다. 천 단위는 쉼표로 구분해 주세요.')
  const n=Number(numeric.replaceAll(',',''))
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(numeric) ||
      !(charge ? Number.isFinite(n)&&n>=0 : Number.isSafeInteger(n)&&n>0))
    throw Error(airline(code)+' 금액을 읽을 수 없습니다. '+(charge?'0 이상의 숫자를 입력해 주세요.':'왕복 총액을 원 단위로 입력해 주세요.'))
  return n
}

export function chargeCurrency(trip,result,code,month) {
  const entries=(trip.surcharges||[]).filter(s=>s.airline===code)
  const option=result?.options?.find(o=>o.code===code)
  const current=option?.current?.currency,next=option?.upcoming?.currency
  return entries.find(s=>s.month===month)?.currency ||
    (month===result?.months?.[1]?next:current) || current || next ||
    entries.sort((a,b)=>b.month.localeCompare(a.month))[0]?.currency || ''
}

export function chargeQuestion(code,currency,amount) {
  if(currency==='KRW' ? amount>0 && amount<1000 : amount>1000)
    return airline(code)+'의 편도 할증료가 '+amount.toLocaleString('ko-KR',{maximumFractionDigits:20})+
      (currency==='KRW'?'원':'달러')+'입니다. 통화가 맞나요?'
}

export function fareQuestion(fares,size) {
  const low=Object.entries(fares).filter(([,n])=>Number.isFinite(n) && n<10000*size)
  if(low.length) return size+'명 기준으로 한 명당 10,000원 미만입니다. '+
    low.map(([code,n])=>airline(code)+' '+n.toLocaleString('ko-KR')+'원').join(', ')+
    '이 왕복 총액이 맞나요?'
}

export function fareInputs(entries) {
  const fares={}
  for(const [code,v] of Object.entries(entries)) {
    const value=v.none?'none':amountOf(v.amount,code)
    if(value!==null) fares[code]=value
  }
  return fares
}

// Metadata stays with untouched observations. Split rows when only some prices change.
export function putFares(t, party, depart, back, observed, fares) {
  checkObserved(observed)
  let oldGroup,oldRow
  const pending={...fares}
  t.manual=(t.manual||[]).filter(m=>{
    if(m.party!==party || m.return!==back) return true
    m.rows=m.rows.filter(row=>{
      if(row.depart!==depart) return true
      for(const code of Object.keys(fares)) {
        if(!(code in row.fares)) continue
        if(m.observed===observed && row.fares[code]===fares[code] && !row.previous_conditions && code in pending) {
          delete pending[code]
          continue
        }
        oldGroup=m
        oldRow=row
        delete row.fares[code]
      }
      return Object.keys(row.fares).length
    })
    return m.rows.length
  })
  if(!Object.keys(pending).length) return
  let group=t.manual.find(m=>m.party===party && m.return===back && m.observed===observed && !m.note)
  if(!group) {
    group={...oldGroup,party,return:back,observed,rows:[]}
    delete group.note
    t.manual.push(group)
  }
  const row=group.rows.find(r=>r.depart===depart && !r.note && !r.previous_conditions)
  if(row) Object.assign(row.fares,pending)
  else {
    const updated={...oldRow,depart,fares:pending}
    delete updated.note
    delete updated.previous_conditions
    group.rows.push(updated)
  }
}

export function putCharge(t,value) {
  checkObserved(value.observed)
  const match=s=>s.airline===value.airline && s.month===value.month
  const list=t.surcharges||[]
  const old=list.find(match)
  const updated={...old,...value}
  if(old && ['amount','currency','observed'].some(k=>old[k]!==value[k])) delete updated.note
  delete updated.previous_conditions
  t.surcharges=[...list.filter(s=>!match(s)),updated]
}

export function affectedPrices(previous,trip,labels) {
  const route=previous.origin!==trip.origin || previous.destination!==trip.destination
  const changed=new Set(trip.parties.filter(p=>{
    const old=previous.parties.find(x=>x.label===labels.get(p))
    return old && (route || previous.nonstop!==trip.nonstop || old.adults!==p.adults || old.children!==p.children)
  }).map(p=>p.label))
  const groups=(trip.manual||[]).filter(m=>changed.has(m.party))
  const charges=route && trip.surcharges?.length
  if(!groups.length && !charges) return null
  return keep=>{
    if(keep) {
      for(const group of groups) for(const r of group.rows) r.previous_conditions=true
      if(charges) for(const s of trip.surcharges) s.previous_conditions=true
    } else {
      if(groups.length) trip.manual=trip.manual.filter(m=>!groups.includes(m))
      if(charges) trip.surcharges=[]
    }
  }
}
export const previousPrices=t=>t.manual?.some(m=>m.rows.some(r=>r.previous_conditions)) ||
  t.surcharges?.some(s=>s.previous_conditions)

export function resultState(app,sha) {
  if(!app) return 'missing'
  if(sha && app.config_error?.config_sha===sha) return 'error'
  if(!sha || !app.config_sha) return 'unknown'
  return app.config_sha===sha?'current':'pending'
}

export function saveHint(previous,trip) {
  return !previous || ['origin','destination','city'].some(k=>trip[k]!==previous[k]) ||
    trip.airlines.some(code=>!previous.airlines.includes(code)) ?
    '새 여행이나 변경한 노선·항공사의 할증료는 PC가 다음에 확인한 뒤에 나옵니다. 그전에는 자료가 부족할 수 있습니다.' : ''
}

const monthsOf=day=>{
  const next=new Date(day.slice(0,7)+'-01T00:00Z')
  next.setUTCMonth(next.getUTCMonth()+1)
  return [day.slice(0,7),next.toISOString().slice(0,7)]
}
// Charges are matched by ticketing month, so a new month does not look like a price change.
function difference(before,after) {
  const list=[]
  const old=monthsOf(before.day)
  for(const [code,pair] of Object.entries(after.charges||{})) {
    const past=before.charges?.[code]
    if(past) monthsOf(after.day).forEach((month,i)=>{
      const to=pair[i],j=old.indexOf(month),from=past[j]
      if(j<0 || to?.amount==null) return
      if(from?.amount==null) list.push({kind:'new',code,month,to,from:i?pair[0]:null})
      else if(from.currency!==to.currency || from.amount!==to.amount) list.push({kind:'charge',code,month,from,to})
    })
  }
  for(const [code,to] of Object.entries(after.totals)) {
    const from=before.totals[code]
    if(from!=null && to!=null && from!==to) list.push({kind:'fare',code,from,to})
  }
  return list
}
export function changes(days=[]) {
  const pairs=days.slice(1).map((day,i)=>({day:day.day,since:days[i].day,items:difference(days[i],day)}))
  const latest=pairs.pop()
  return latest && {...latest,last:pairs.reverse().find(p=>p.items.length)}
}

export const unannounced=c=>c==='미발표'||c==='미발표(게시 전)'
// Follows the engine: the current best carrier first, then the configured order.
export function awaited(t) {
  const list=[...t.options].sort((a,b)=>(b.code===t.best?.code)-(a.code===t.best?.code))
  return list.find(o=>!o.stale && unannounced(o.upcoming) && o.even!=null && o.even>=0)
}
