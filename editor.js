import {h,p,sub,row,group,button,details,label,select} from './ui.js'
import {today,airlines,airline,dates,putFares,putCharge,reconcile,affectedPrices,amountOf,fareInputs,saveHint,chargeCurrency,chargeQuestion,fareQuestion} from './model.js'

function field(name,obj,key,type='text',extra={}) {
  const control=h('input',{type,value:obj[key]??'',autocomplete:'off',...extra,
    oninput:e=>{
      const value=e.target.value
      if(type==='number' && value==='' && key==='target_total' && !e.target.validity.badInput) delete obj[key]
      else obj[key]=type==='number'?(value===''?NaN:Number(value)):value
    }})
  return label(name,control)
}
function num(name,obj,key,decimal=false) {
  return field(name,obj,key,'number',{inputMode:decimal?'decimal':'numeric',step:decimal?'any':'1'})
}
function toggle(name,obj,key) {
  return h('label',{className:'toggle'},h('input',{type:'checkbox',checked:obj[key],
    onchange:e=>obj[key]=e.target.checked}),name)
}
function dateFields(name,obj,dirty) {
  const list=h('div')
  function render() {
    list.replaceChildren(...obj.flex.map((_,i)=>row(field(name+' 후보 '+(i+1),obj.flex,i,'date'),
      button('삭제',()=>{obj.flex.splice(i,1);dirty();render()},'danger'))))
  }
  render()
  return h('div',{},field('기본 '+name,obj,'primary','date'),list,
    button('+ '+name+' 후보 추가',()=>{obj.flex.push('');dirty();render()},'soft'))
}
const blankParty=()=>({label:'',adults:1,children:0,depart:{primary:'',flex:[]}})
export function blankTrip() {
  return {id:'trip-'+crypto.randomUUID(),title:'',status:'active',origin:'ICN',destination:'',
    city:'',airlines:[],nonstop:true,same_return:true,parties:[blankParty()],return_dates:{primary:'',flex:[]}}
}
function advanced(cfg) {
  const limit=cfg.monthly_search_limit??250
  for(const [key,v] of Object.entries({monthly_search_limit:250,reserve:Math.min(20,limit-1),
    change_percent:5,min_saving:100000,buy_days:14,fresh_days:3})) cfg[key]??=v
  cfg.prices??={}
  cfg.prices.primary_every_days??=1
  for(const k of ['flex_every_days','probe_every_days']) cfg.prices[k]??=3
  return details('고급 설정 · 모든 여행에 적용합니다',
    num('월 검색 한도(회)',cfg,'monthly_search_limit'),
    num('남길 검색 횟수',cfg,'reserve'),
    num('알림을 받을 가격 변동률(%)',cfg,'change_percent',true),
    num('기다릴 만한 최소 절약액(원)',cfg,'min_saving'),
    num('출발 며칠 전부터 구매를 권할까요?',cfg,'buy_days'),
    num('가격이 유효한 기간(일)',cfg,'fresh_days'),
    num('기본 날짜 조회 간격(일)',cfg.prices,'primary_every_days'),
    num('후보 날짜 조회 간격(일)',cfg.prices,'flex_every_days'),
    num('좌석 확인 간격(일)',cfg.prices,'probe_every_days'),
    label('자동 조회 가격 기준',select([['total','일행 전체'],['per_person','한 명']],
      cfg.prices.party_price_mode||'total',v=>cfg.prices.party_price_mode=v)))
}

export function settings(cfg,t,dirty,save,add,price,disconnect,isNew,changeKey,ask) {
  const before=structuredClone(t)
  const original=new Map(t.parties.map(p=>[p,p.label]))
  const parties=h('div')
  function render() {
    parties.replaceChildren(...t.parties.map((party,i)=>h('section',{},
      row(h('h3',{},'일행 '+(i+1)),row(button('복제',()=>{
        const copy=structuredClone(party)
        copy.label+=' 복사본'
        t.parties.splice(i+1,0,copy)
        dirty();render()
      }),t.parties.length>1&&button('삭제',()=>{t.parties.splice(i,1);dirty();render()},'danger'))),
      field('일행 이름',party,'label'),group(num('성인(명)',party,'adults'),num('소아(명)',party,'children')),
      dateFields('출국일',party.depart,dirty))))
  }
  render()
  const codes=h('input',{value:t.airlines.join(', '),placeholder:'JL, NH',autocapitalize:'characters',
    oninput:e=>{t.airlines=e.target.value.toUpperCase().split(/[,\s]+/).filter(Boolean);names()}})
  const desc=sub('')
  function names(){desc.textContent=t.airlines.map(airline).join(' · ')}
  names()
  const remove=h('div')
  const removeBtn=button('여행 삭제',()=>{
    ask('이 여행과 직접 입력한 가격을 삭제할까요? 이전 이슈와 기록은 남습니다.',
      button('취소',()=>ask()),button('삭제하고 저장',()=>{
        const copy=structuredClone(cfg)
        copy.trips=copy.trips.filter(trip=>trip.id!==t.id)
        save(copy,copy.trips[0].id)
      },'danger'))
  },'danger')
  if(!isNew && cfg.trips.length>1) remove.append(removeBtn)
  const saveSettings=()=>{
    const copy=structuredClone(cfg)
    const trip=copy.trips.find(item=>item.id===t.id)
    trip.origin=trip.origin.toUpperCase()
    trip.destination=trip.destination.toUpperCase()
    const labels=new Map(trip.parties.map((p,i)=>[p,original.get(t.parties[i])]))
    const adjusted=reconcile(trip,labels)
    const hint=saveHint(isNew?null:before,trip)
    const submit=()=>save(copy,t.id,(adjusted?'일행 이름과 날짜, 항공사 변경을 입력한 가격에 반영했습니다. ':'')+hint)
    const decide=affectedPrices(before,trip,labels)
    if(!decide) return submit()
    ask('인원, 공항 또는 직항 여부가 바뀌었습니다. 해당 일행의 기존 가격을 지울까요? 공항을 바꿨다면 직접 입력한 할증료도 함께 지우거나 유지합니다.',
      button('지우고 저장(권장)',()=>{decide(false);submit()},'soft'),
      button('유지하고 저장',()=>{decide(true);submit()}),
      button('취소',()=>ask()))
  }
  const route=details('여행 이름, 노선과 항공사',
    field('여행 이름',t,'title'),label('확인 상태',select([['active','확인 중'],['paused','일시 중단'],['bought','구매 완료']],t.status,v=>t.status=v)),
    group(field('출발 공항',t,'origin','text',{autocapitalize:'characters',placeholder:'GMP'}),
      field('도착 공항',t,'destination','text',{autocapitalize:'characters',placeholder:'HND'})),
    field('할증료 표의 도시 이름',t,'city'),sub('할증료 표와 같은 이름으로 적어 주세요. 도쿄는 도착 공항에 따라 나리타나 하네다로 적습니다.'),label('항공사 코드 · 쉼표로 구분하세요',codes),desc,
    details('항공사 코드 보기',Object.entries(airlines).map(([code,name])=>p(code+' · '+name))),
    num('전원 왕복 목표가(원) · 선택',t,'target_total'),
    toggle('직항만 확인합니다.',t,'nonstop'),toggle('모두 같은 날 돌아옵니다.',t,'same_return'))
  route.open=isNew
  return h('div',{},row(h('h1',{},isNew?'여행 추가':'여행 설정'),!isNew&&button('가격 입력',price,'soft','입력')),
    isNew&&route,
    h('h2',{},'일행과 출국일'),sub('실명 대신 일행을 구분할 별칭을 써 주세요.'),parties,
    button('+ 일행 추가',()=>{t.parties.push(blankParty());dirty();render()},'soft'),
    h('h2',{},'귀국일'),dateFields('귀국일',t.return_dates,dirty),
    !isNew&&route,advanced(cfg),
    sub('일행 이름을 바꾸면 입력한 가격도 함께 옮깁니다. 일행이나 날짜, 항공사를 빼면 관련 금액도 지웁니다. 인원과 노선을 바꿨다면 금액을 다시 확인해 주세요.'),
    h('div',{className:'savebar'},button('설정 저장',saveSettings,'primary')),remove,!isNew&&button('+ 여행 추가',add,'wide'),
    changeKey&&button('키 바꾸기',changeKey,'wide'),button('연결 해제',disconnect,'wide'))
}

export function prices(cfg,t,save,leave,guard,resetDirty,report,position={},ask,result) {
  const scope=h('div')
  let party=t.parties.find(p=>p.label===position.party)||t.parties[0]
  let {mode='fare',depart=dates(party.depart)[0],back=dates(t.return_dates)[0],
    code=t.airlines[0],month=today().slice(0,7)}=position
  // Keep only a date the user picked. Defaults are read again, so midnight and other inputs start from today.
  let kept=position.observed,auto
  const observed={}
  const resetDate=()=>{auto=today();observed.day=kept??auto}
  resetDate()
  function submit(edit) {
    const copy=structuredClone(cfg)
    let question
    try {question=edit(copy.trips.find(item=>item.id===t.id))}
    catch(e) {return report(e.message)}
    const commit=()=>save(copy,t.id,'',{mode,party:party.label,depart,back,code,month,observed:observed.day===auto?undefined:observed.day})
    if(!question) return commit()
    ask(question,button('계속 편집',()=>ask()),button('확인하고 저장',commit,'soft'))
  }
  function picker(name,values,value,change,format=v=>v) {
    const control=select(values.map(v=>[v,format(v)]),value,v=>{
      control.value=value
      guard(()=>{change(v);resetDirty();resetDate();render()})
    })
    control.dataset.picker='true'
    return label(name,control)
  }
  function render() {
    scope.replaceChildren(picker('입력 항목',['fare','charge'],mode,v=>{mode=v;kept=undefined},v=>v==='fare'?'왕복 총액':'편도 유류할증료'))
    if(mode==='charge') {
      const old=t.surcharges?.find(s=>s.airline===code && s.month===month)
      const value={airline:code,month,currency:chargeCurrency(t,result,code,month),amount:old?.amount}
      const amount=field('한 명의 편도 할증료',value,'amount','text',{inputMode:'decimal'})
      const units={KRW:'원',USD:'달러'}
      function currency(unit) {
        value.currency=unit
        amount.firstChild.textContent='한 명의 편도 할증료'+(unit?'('+units[unit]+')':'')
      }
      currency(value.currency)
      const monthField=h('input',{type:'month',value:month,onchange:e=>{
        const m=e.target.value
        e.target.value=month
        if(m) guard(()=>{month=m;resetDirty();resetDate();render()})
      }})
      monthField.dataset.picker='true'
      scope.append(picker('항공사',t.airlines,code,v=>code=v,airline),label('발권 월',monthField),
        label('통화',select([['','통화 선택'],['KRW','원(KRW)'],['USD','달러(USD)']],value.currency,currency)),
        amount,field('확인일',observed,'day','date',{max:today()}),
        old?sub('기존 확인일 · '+old.observed+(old.previous_conditions?' · 이전 조건':'')):sub('새로 확인한 금액을 입력해 주세요.'),
        button('할증료 저장',()=>submit(trip=>{
          const n=amountOf(value.amount,code,true,value.currency)
          putCharge(trip,{...value,observed:observed.day,amount:n})
          return chargeQuestion(code,value.currency,n)
        }),'primary'))
      return
    }
    const entries={}
    scope.append(picker('일행',t.parties.map(p=>p.label),party.label,v=>{
      party=t.parties.find(p=>p.label===v)
      depart=dates(party.depart)[0]
    }),picker('출국일',dates(party.depart),depart,v=>depart=v),
      picker('귀국일',dates(t.return_dates),back,v=>back=v),field('확인일',observed,'day','date',{max:today()}),
      p('선택한 일행 '+(party.adults+party.children)+'명의 왕복 총액을 입력해 주세요. 빈칸은 기존 가격을 유지합니다.'))
    for(const c of t.airlines) {
      const entry=entries[c]={}
      const old=t.manual?.filter(m=>m.party===party.label && m.return===back)
        .flatMap(m=>m.rows.filter(r=>r.depart===depart && c in r.fares).map(r=>[m.observed,r.fares[c],r.previous_conditions]))
        .sort((a,b)=>a[0].localeCompare(b[0])).at(-1)
      const input=field(airline(c)+' 총액(원)',entry,'amount','text',{inputMode:'numeric'})
      const none=toggle('운항 없음',entry,'none')
      none.addEventListener('change',()=>input.lastChild.disabled=entry.none)
      scope.append(h('section',{},input,old&&sub(old[0]+' · '+(old[1]==='none'?'운항 없음':old[1].toLocaleString('ko-KR')+'원')+(old[2]?' · 이전 조건':'')),none))
    }
    scope.append(button('가격 저장',()=>submit(trip=>{
      const fares=fareInputs(entries)
      if(!Object.keys(fares).length) throw Error('왕복 총액을 입력하거나 운항 없음을 선택해 주세요.')
      putFares(trip,party.label,depart,back,observed.day,fares)
      return fareQuestion(fares,party.adults+party.children)
    }),'primary'))
  }
  render()
  return h('div',{},row(h('h1',{},'가격 입력'),button('닫기',leave)),scope)
}
