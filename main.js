import {connection,contents,ApiError,offline,invalid} from './api.js'
import {draft,validate} from './model.js'
import {h,p,sub,button,row,label,select,link,icon,time} from './ui.js'
import {status,records} from './views.js'
import {settings,prices,blankTrip} from './editor.js'
import {example} from './demo.js'

const root=document.querySelector('main'),nav=document.querySelector('nav')
const notice=document.querySelector('#notice')
const KEY='fare-app-v1', CACHE=KEY+'-snapshot'
const demo=new URLSearchParams(location.search).get('demo')==='1'
const repoHint=new URLSearchParams(location.hash.slice(1)).get('repo')||''
let auth,config,app,history,received,selected,tab='현황',dirty=false,saving=false
let epoch=0,busy=false,warning='',feedback='',timer,attempts=0,waiting,previous='현황'
function read(key){try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
function error(e){return e instanceof ApiError?e.message:invalid}
function notify(text,...actions) {
  notice.replaceChildren(p(text),row(...actions))
  notice.hidden=false
  notice.focus()
}
function dismiss(){notice.hidden=true;notice.replaceChildren()}
function guard(go) {
  if(saving) return
  if(!dirty) {dismiss();return go()}
  notify('저장하지 않은 변경 사항이 있습니다. 입력을 지우고 이동할까요?',
    button('계속 편집',dismiss),button('지우고 이동',()=>{dirty=false;dismiss();go()},'danger'))
}
function forget() {
  epoch++
  clearTimeout(timer)
  auth=config=app=history=received=selected=waiting=null
  dirty=saving=busy=false
  feedback=warning=''
  tab='현황'
  let failed=false
  try {
    localStorage.removeItem(KEY);localStorage.removeItem(CACHE)
  } catch {failed=true}
  if('caches' in window) caches.keys().then(keys=>Promise.all(
    keys.filter(k=>k.startsWith('fare-data-')).map(k=>caches.delete(k)))).catch(()=>{})
  connect()
  if(failed) notify('이 기기의 사이트 설정에서 저장된 자료를 삭제해 주세요.')
}
function disconnect() {
  guard(()=>demo?location.replace('./'):forget())
}
function connect() {
  dismiss()
  nav.hidden=true
  const repo=h('input',{value:repoHint,autocapitalize:'off',spellcheck:false,placeholder:'owner/repository',autocomplete:'off'})
  const key=h('input',{type:'password',autocomplete:'off',placeholder:'여기에 붙여 넣으세요'})
  const submit=button('연결하기',async()=>{
    submit.disabled=true
    dismiss()
    try {
      const candidate=connection(repo.value.trim(),key.value.trim())
      const file=await contents(candidate,'config')
      validate(file.data)
      try {localStorage.setItem(KEY,JSON.stringify(candidate))}
      catch {throw new ApiError('이 기기에서 사이트 저장 공간을 허용한 뒤 다시 연결해 주세요.')}
      auth=candidate
      config=file
      key.value=''
      render()
      refresh()
    } catch(e) {notify(error(e))}
    finally {submit.disabled=false}
  },'primary')
  root.replaceChildren(row(brand(),button('예시 화면 보기',()=>location.assign('?demo=1'),'soft')),
    h('h1',{},'내 여행 연결하기'),
    p('아이폰에서는 먼저 공유 메뉴에서 홈 화면에 추가해 주세요. 사파리와 저장 공간이 달라 설치한 앱에서 연결해야 합니다.','tip'),
    h('ol',{},h('li',{},link('https://github.com/settings/personal-access-tokens/new','GitHub에서 세분화된 접근 키 만들기'),'를 열고 이름과 만료일을 정하세요. 30일을 권합니다.'),
      h('li',{},'Only select repositories에서 여행 자료가 있는 비공개 저장소 하나만 선택하세요.'),
      h('li',{},'Permissions에서 Contents를 Read and write로 정한 뒤 키를 발급하고 복사하세요.')),
    label('GitHub 저장소',repo),label('접근 키',key),submit,
    sub('키는 이 기기에만 저장하며 GitHub에 직접 연결할 때 사용합니다. 같은 호스트의 다른 앱도 저장 공간에 접근할 수 있으니 개인 기기에서만 연결하세요.'))
}
const brand=()=>h('b',{className:'brand'},icon('항공권'),'항공권 알림')
function go(next,id=selected,add=false) {
  guard(()=>{
    dismiss()
    dirty=false
    if(!waiting) feedback=''
    if(next==='가격') previous=tab
    tab=next;selected=id
    render(add)
    scrollTo(0,0)
  })
}
function warnings(t) {
  const messages=[]
  if(app?.config_error) messages.push('설정 오류 · '+time(app.config_error.time)+' · '+app.config_error.message)
  if(warning) messages.push(warning+(received?' 마지막 수신 시각은 '+time(received)+'입니다.':''))
  if(Date.now()-Date.parse(app?.generated_at)>26*3600000) messages.push('확인한 지 26시간이 지났습니다. 구매 전에 가격을 다시 확인해 주세요.')
  if(t?.stale && !t.finished) messages.push('지난 자료가 포함되어 있습니다. 금액별 확인일을 살펴보세요.')
  return [...new Set([...messages,...(t?.notes||[])])].map(msg=>p(msg,'warn'))
}
function render(add=false) {
  if(!config) return connect()
  const cfg=draft(config.data)
  if(add) {
    const trip=blankTrip()
    cfg.trips.push(trip)
    selected=trip.id
    dirty=true
  }
  const t=cfg.trips.find(t=>t.id===selected)||cfg.trips[0]
  selected=t.id
  const outcome=app?.trips.find(item=>item.id===selected)
  const top=row(brand(),demo?button('예시 닫기',disconnect,'soft'):
    button('새로고침',()=>guard(()=>{dirty=false;refresh(true)}),'','새로고침'))
  const heading=cfg.trips.length>1&&!add?
    select(cfg.trips.map(t=>[t.id,t.title]),selected,id=>{
      heading.value=selected
      go(tab,id)
    }):h('strong',{},t.title)
  if(heading.tagName==='SELECT') heading.setAttribute('aria-label','여행 선택')
  const price=()=>go('가격')
  const pane=tab==='현황'?status(app,outcome,price):tab==='기록'?records(history,selected):
    tab==='가격'?prices(cfg,t,save,()=>go(previous),guard,()=>dirty=false):
    settings(cfg,t,()=>dirty=true,save,()=>go('설정',selected,true),price,disconnect,add)
  if(tab==='가격'||tab==='설정') {
    const mark=e=>{if(!e.target.dataset.picker) dirty=true}
    pane.addEventListener('input',mark)
    pane.addEventListener('change',mark)
  }
  const area=h('fieldset',{},pane)
  root.replaceChildren(...[top,demo&&p('예시 화면입니다. 변경한 내용은 저장되지 않습니다.','tip'),
    !add&&h('div',{className:'trip'},heading,sub((outcome?.route||t.origin+' → '+t.destination)+' · '+time(app?.generated_at)+' 기준')),
    ...warnings(outcome),feedback&&p(feedback,'tip'),area].filter(Boolean))
  nav.hidden=false
  nav.replaceChildren(...['현황','기록','설정'].map(name=>{
    const item=button(name,()=>go(name),'',name)
    if(name===(tab==='가격'?previous:tab)) item.setAttribute('aria-current','page')
    return item
  }))
}
function cache() {
  if(!auth||demo||!config) return
  try {localStorage.setItem(CACHE,JSON.stringify({repo:auth.repo,config,app,history,received}))}
  catch {warning='기기에 자료를 저장하지 못했습니다. 저장 공간을 확인해 주세요.'}
}
function poll() {
  clearTimeout(timer)
  if(!waiting) return
  if(++attempts>8) {
    waiting=null
    feedback='아직 새 확인 결과가 없습니다. 잠시 후 새로고침해 주세요.'
    if(!dirty && tab==='현황') render()
    return
  }
  timer=setTimeout(()=>refresh(),30000)
}

async function refresh(force=false) {
  if(demo||!auth||saving||(busy&&!force)) return
  if(force) epoch++
  if(force) dismiss()
  const start=epoch
  busy=true
  try {
    const [file,summary,log]=await Promise.allSettled(['config','app','history'].map(k=>contents(auth,k)))
    if(start!==epoch) return
    warning=''
    if(summary.status==='fulfilled') {
      if(summary.value.data?.schema!==1 || !Array.isArray(summary.value.data.trips)) throw new ApiError(invalid,-1)
      app=summary.value.data
      received=new Date().toISOString()
      if(waiting && Date.parse(app.generated_at)>waiting) {
        waiting=null;feedback='새 확인 결과를 받았습니다.'
      }
    } else warning=error(summary.reason)
    if(log.status==='fulfilled' && log.value.data?.schema===1) history=log.value.data
    else if(!warning && log.reason?.status!==404) warning=error(log.reason)
    if(file.status==='fulfilled') {
      try {
        validate(file.value.data)
        if(!dirty && (force||!['설정','가격'].includes(tab)||!config)) config=file.value
      } catch {warning=invalid}
    } else warning=error(file.reason)
    cache()
  } catch(e) {warning=error(e)}
  finally {
    if(start===epoch) {
      busy=false
      if(!dirty && (force||!['설정','가격'].includes(tab))) render()
      if(!config) notify(warning||invalid,button('연결 해제',disconnect))
      poll()
    }
  }
}
async function save(data,id,adjusted='') {
  if(!data) return notify('왕복 총액을 입력하거나 운항 없음을 선택해 주세요.',button('계속 편집',dismiss))
  if(demo) return notify('예시 화면에서는 저장할 수 없습니다.',button('닫기',dismiss))
  try {validate(data)} catch(e) {return notify(e.message,button('계속 편집',dismiss))}
  if(saving) return
  epoch++;busy=false;saving=true
  const area=root.querySelector('fieldset')
  area.disabled=true
  dismiss()
  try {
    config=await contents(auth,'config',{sha:config.sha,data})
    selected=id
    dirty=false
    tab='현황'
    feedback=adjusted+'저장했습니다. 자동 확인이 시작되며 몇 분 뒤 결과가 표시됩니다. 지금은 이전 결과입니다.'
    waiting=Date.parse(app?.generated_at)||Date.now()
    attempts=0
    cache()
    poll()
    render()
    scrollTo(0,0)
  } catch(e) {
    const conflict=[409,422].includes(e.status)
    notify(error(e),button('계속 편집',dismiss),conflict&&button('최신 설정 불러오기',()=>guard(()=>refresh(true))))
  } finally {area.disabled=false;saving=false}
}
addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=true}})
addEventListener('online',()=>refresh())
addEventListener('offline',()=>{warning=offline;if(!dirty&&config&&!demo) render()})
addEventListener('storage',e=>{if(!demo && e.key===KEY && !e.newValue) location.reload()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden) refresh()})
if('serviceWorker' in navigator) {
  const controlled=!!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(controlled && !dirty && !saving) location.reload()
  })
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{})
}
if(demo) {
  const data=example()
  config={data:data.config};app=data.app;history=data.history
  render()
} else {
  auth=read(KEY)
  const cached=read(CACHE)
  if(auth && cached?.repo===auth.repo) {
    ;({config,app,history,received}=cached)
    if(!navigator.onLine) warning=offline
  }
  if(config||!auth) render()
  else root.append(p('저장소에 연결하고 있습니다.'))
  if(auth) refresh()
}
