import {connection,contents,commitConfig,keyURL,ApiError,offline,invalid} from './api.js'
import {draft,validate,previousPrices,resultState} from './model.js'
import {h,p,sub,button,row,label,select,link,icon,time,questionPanel} from './ui.js'
import {status,records} from './views.js'
import {settings,prices,blankTrip} from './editor.js'
import {example} from './demo.js'

const root=document.querySelector('main'),nav=document.querySelector('nav')
const notice=document.querySelector('#notice'),activity=document.querySelector('#activity')
const panel=questionPanel(notice,root,nav)
const dismiss=panel.close
const KEY='fare-app-v1', CACHE=KEY+'-snapshot'
const demo=new URLSearchParams(location.search).get('demo')==='1'
const repoHint=new URLSearchParams(location.hash.slice(1)).get('repo')||''
let auth,config,app,history,received,selected,tab='현황',dirty=false,saving=false
let epoch=0,busy=false,warning='',feedback='',timer,attempts=0,waiting,previous='현황'
let editSha,activityTimer,expired=false,connecting=false,typing=false
const editing=()=>tab==='설정'||tab==='가격'
function read(key){try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
function currentSession(){
  const saved=read(KEY)
  return !!auth && auth.repo===saved?.repo && auth.token===saved.token
}
function error(e){return e instanceof ApiError?e.message:invalid}
function announce(text,pending=false) {
  clearTimeout(activityTimer)
  root.setAttribute('aria-busy',String(pending))
  activity.textContent=text
  if(!pending) activityTimer=setTimeout(()=>activity.textContent='',2200)
}
function notify(text,...actions) {
  dismiss()
  notice.replaceChildren(p(text),row(...actions))
  notice.hidden=false
  notice.focus()
}
function ask(text,...actions) {
  if(!text) return dismiss()
  panel.open(document.activeElement,p(text),row(...actions))
}
const report=text=>notify(text,button('계속 편집',dismiss))
function guard(go) {
  if(saving) return
  if(!dirty) {dismiss();return go()}
  ask('저장하지 않은 변경 사항이 있습니다. 입력을 지우고 이동할까요?',
    button('계속 편집',dismiss),button('지우고 이동',()=>{dirty=false;dismiss();go()},'danger'))
}
function forget(local=true) {
  epoch++
  clearTimeout(timer)
  auth=config=app=history=received=selected=waiting=null
  dirty=saving=busy=connecting=typing=expired=false
  feedback=warning=''
  tab='현황'
  announce('')
  let failed=false
  try {
    if(local) localStorage.removeItem(KEY)
    if(local||!read(KEY)) localStorage.removeItem(CACHE)
  } catch {failed=true}
  if('caches' in window) caches.keys().then(keys=>Promise.all(
    keys.filter(k=>k.startsWith('fare-data-')).map(k=>caches.delete(k)))).catch(()=>{})
  connect()
  if(failed) notify('이 기기의 사이트 설정에서 저장된 자료를 삭제해 주세요.')
}
function disconnect() {
  guard(()=>demo?location.replace('./'):forget())
}
const createLink=()=>link(keyURL,'GitHub에서 접근 키 만들기')
const keyInput=()=>h('input',{type:'password',autocomplete:'off',placeholder:'여기에 붙여 넣으세요'})
function changeKey() {
  if(demo || !auth || saving) return
  const key=keyInput(),start=epoch
  const update=button('새 키로 연결',async()=>{
    update.disabled=true
    try {
      const candidate=connection(auth.repo,key.value.trim())
      await contents(candidate,'config')
      if(start!==epoch||!currentSession()||!key.isConnected) return
      localStorage.setItem(KEY,JSON.stringify(candidate))
      auth=candidate
      expired=false
      dismiss()
      announce('접근 키를 바꿨습니다.')
      refresh()
    } catch(e) {
      if(start===epoch) message.textContent=error(e)
    } finally {update.disabled=false}
  },'soft')
  const message=p(auth.repo+' 저장소에 연결할 새 키를 넣어 주세요.')
  panel.open(document.activeElement,message,createLink(),label('새 접근 키',key),row(button('취소',dismiss),update))
  key.focus()
}
const keyButton=()=>button('키 바꾸기',changeKey,'soft')
function connect() {
  dismiss()
  nav.hidden=true
  const repo=h('input',{value:auth?.repo||repoHint,autocapitalize:'off',spellcheck:false,placeholder:'owner/repository',autocomplete:'off'})
  const key=keyInput()
  repo.oninput=key.oninput=()=>typing=true
  const submit=button('연결하기',async()=>{
    submit.disabled=connecting=true
    const start=epoch
    dismiss()
    announce('연결을 확인하고 있습니다.',true)
    try {
      const candidate=connection(repo.value.trim(),key.value.trim())
      const file=await contents(candidate,'config')
      if(start!==epoch) return
      validate(file.data)
      try {localStorage.setItem(KEY,JSON.stringify(candidate))}
      catch {throw new ApiError('이 기기에서 사이트 저장 공간을 허용한 뒤 다시 연결해 주세요.')}
      auth=candidate
      config=file
      typing=false
      key.value=''
      render()
      refresh()
    } catch(e) {
      if(start===epoch) {
        announce('')
        notify(error(e),e.status===401&&button('키 바꾸기',()=>{dismiss();key.value='';key.focus()}))
      }
    } finally {submit.disabled=connecting=false}
  },'primary')
  root.replaceChildren(row(brand(),button('예시 화면 보기',()=>location.assign('?demo=1'),'soft')),
    h('h1',{},'내 여행 연결하기'),
    p('아이폰에서는 먼저 공유 메뉴에서 홈 화면에 추가해 주세요. 사파리와 저장 공간이 달라 설치한 앱에서 연결해야 합니다.','tip'),
    h('ol',{},h('li',{},createLink(),'를 열고 Only select repositories에서 여행 자료가 있는 비공개 저장소 하나만 선택하세요.'),
      h('li',{},'만료일 30일과 Contents 읽기·쓰기 권한을 확인한 뒤 키를 발급하고 복사하세요.')),
    label('GitHub 저장소',repo),label('접근 키',key),submit,
    sub('키는 이 기기에만 저장하며 GitHub에 직접 연결할 때 사용합니다. 같은 호스트의 다른 앱도 저장 공간에 접근할 수 있으니 개인 기기에서만 연결하세요.'))
}
const brand=()=>h('b',{className:'brand'},icon('항공권'),'항공권 알림')
function go(next,id=selected,add=false) {
  guard(()=>{
    dirty=false
    if(!waiting) feedback=''
    if(next==='가격') previous=tab
    tab=next;selected=id
    render(add)
    scrollTo(0,0)
  })
}
function warnings(t,trip) {
  const messages=[]
  const state=resultState(app,config.sha)
  if(app?.config_error) messages.push('설정 오류 · '+time(app.config_error.time)+' · '+
    (app.config_error.app_message||'설정의 날짜와 금액을 확인해 주세요.'))
  if(warning) messages.push(warning+(received?' 마지막 수신 시각은 '+time(received)+'입니다.':''))
  if(state==='pending'||state==='error') messages.push('바꾼 설정을 아직 반영하지 않은 결과입니다.')
  if(state==='unknown') messages.push('현재 설정을 반영한 결과인지 알 수 없습니다.')
  if(previousPrices(trip)) messages.push('이전 여행 조건에서 입력한 금액을 유지했습니다. 가격과 할증료를 다시 확인해 주세요.')
  if(Date.now()-Date.parse(app?.generated_at)>26*3600000) messages.push('확인한 지 26시간이 지났습니다. 구매 전에 가격을 다시 확인해 주세요.')
  if(t?.stale && !t.finished) messages.push('지난 자료가 포함되어 있습니다. 금액별 확인일을 살펴보세요.')
  if(t?.notices) messages.push(...t.notices.filter(n=>n.kind!=='manual').map(n=>n.text))
  else if(t?.notes?.length) messages.push('이전 형식의 확인 안내가 있습니다. 가격과 할증료를 다시 확인해 주세요.')
  return [...new Set(messages)].map(msg=>p(msg,'warn'))
}
// Keep the editor DOM and its original write SHA together for the entire edit.
function updateNotices(){
  if(!config) return
  const trip=config.data.trips.find(item=>item.id===selected)
  const nodes=trip?warnings(app?.trips.find(item=>item.id===selected),trip):[]
  if(expired) nodes.push(keyButton())
  if(feedback) nodes.push(p(feedback,'tip'))
  if(editing() && editSha!==config.sha) nodes.push(p('편집을 시작할 때와 저장소의 설정이 다릅니다. 저장 전에 최신 설정을 확인해 주세요.','warn'))
  root.querySelectorAll(':scope > .message').forEach(node=>node.remove())
  for(const node of nodes) {
    node.classList.add('message')
    root.insertBefore(node,root.querySelector('fieldset'))
  }
}
function render(add=false,position) {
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
  editSha=config.sha
  const outcome=app?.trips.find(item=>item.id===selected)
  const top=row(brand(),demo?button('예시 닫기',disconnect,'soft'):
    button('새로고침',()=>guard(()=>refresh(true)),'','새로고침'))
  const heading=cfg.trips.length>1&&!add?
    select(cfg.trips.map(t=>[t.id,t.title]),selected,id=>{
      heading.value=selected
      go(tab,id)
    }):h('strong',{},t.title)
  if(heading.tagName==='SELECT') heading.setAttribute('aria-label','여행 선택')
  const price=()=>go('가격')
  const pane=tab==='현황'?status(app,outcome,price,history,t):tab==='기록'?records(history,selected):
    tab==='가격'?prices(cfg,t,save,()=>go(previous),guard,()=>dirty=false,report,position,ask,outcome):
    settings(cfg,t,()=>dirty=true,save,()=>go('설정',selected,true),price,disconnect,add,demo?null:changeKey,ask)
  if(editing()) {
    const mark=e=>{if(!e.target.dataset.picker) dirty=true}
    pane.addEventListener('input',mark)
    pane.addEventListener('change',mark)
  }
  const area=h('fieldset',{},pane)
  root.replaceChildren(...[top,demo&&p('예시 화면입니다. 변경한 내용은 저장되지 않습니다.','tip'),
    !add&&h('div',{className:'trip'},heading,sub((outcome?.route||t.origin+' → '+t.destination)+' · '+time(app?.generated_at)+' 기준')),
    area].filter(Boolean))
  updateNotices()
  nav.hidden=false
  nav.replaceChildren(...['현황','기록','설정'].map(name=>{
    const item=button(name,()=>go(name),'',name)
    if(name===(tab==='가격'?previous:tab)) item.setAttribute('aria-current','page')
    return item
  }))
}
function cache() {
  if(demo||!config||!currentSession()) return
  try {localStorage.setItem(CACHE,JSON.stringify({repo:auth.repo,config,app,history,received}))}
  catch {warning='기기에 자료를 저장하지 못했습니다. 저장 공간을 확인해 주세요.'}
}
const overdue='아직 새 확인 결과가 없습니다. 잠시 후 새로고침해 주세요.'
function poll() {
  clearTimeout(timer)
  if(!waiting) return
  if(attempts>=8) {
    waiting=null
    feedback=overdue
    updateNotices()
    return
  }
  timer=setTimeout(()=>{attempts++;refresh()},30000)
}
async function refresh(force=false) {
  if(demo||!currentSession()||saving||(busy&&!force)) return
  if(force) {epoch++;dismiss()}
  const start=epoch
  busy=true
  if(force||!config) announce('새로고침하고 있습니다.',true)
  try {
    const [file,summary,log]=await Promise.allSettled(['config','app','history'].map(k=>contents(auth,k)))
    if(start!==epoch || !currentSession()) return
    warning=''
    expired=[file,summary,log].some(r=>r.reason?.status===401)
    if(file.status==='fulfilled') {
      try {validate(file.value.data);config=file.value}
      catch {warning=invalid}
    } else warning=error(file.reason)
    if(summary.status==='fulfilled') {
      const result=summary.value.data
      if(result?.schema===1 && Array.isArray(result.trips)) {
        app=result
        received=new Date().toISOString()
        if(feedback===overdue && ['current','error'].includes(resultState(app,config?.sha))) feedback=''
        if(waiting) {
          const state=resultState(app,waiting)
          if(state==='current'||state==='error') {
            feedback=state==='error'?'저장한 설정에 오류가 있습니다.':'저장한 설정의 확인 결과를 받았습니다.'
            waiting=null
          }
        }
      } else {app=null;warning=invalid}
    } else if(summary.reason.status===404) {app=null;received=null}
    else if(!warning) warning=error(summary.reason)
    if(log.status==='fulfilled' && log.value.data?.schema===1) history=log.value.data
    else if(!warning && log.reason?.status!==404) warning=error(log.reason)
    cache()
  } catch(e) {warning=error(e)}
  finally {
    if(start===epoch && currentSession()) {
      busy=false
      if(root.inert || (editing() && (!force||dirty))) updateNotices()
      else render()
      if(!config && !root.inert) notify(warning||invalid,expired&&keyButton(),button('연결 해제',disconnect))
      if(force||activity.textContent) announce(warning?'자료를 다시 확인해 주세요.':'새로고침했습니다.')
      poll()
    }
  }
}
async function save(data,id,adjusted='',position,verifyOnly=false) {
  if(demo) return notify('예시 화면에서는 저장할 수 없습니다.',button('닫기',dismiss))
  try {validate(data)} catch(e) {return report(e.message)}
  if(saving||!currentSession()) return
  const start=++epoch
  clearTimeout(timer)
  // A previous success message must not describe the next, possibly uncertain, write.
  feedback=''
  updateNotices()
  busy=false;saving=true
  dismiss()
  const trigger=document.activeElement
  const area=root.querySelector('fieldset')
  area.disabled=true
  announce(verifyOnly?'저장 여부를 확인하고 있습니다.':'저장하고 있습니다.',true)
  try {
    const file=await commitConfig(auth,{sha:editSha,data},verifyOnly)
    if(start!==epoch||!currentSession()) return
    config=file
    selected=id
    dirty=false
    if(!position) tab='현황'
    feedback='저장했습니다. 자동 확인이 시작됩니다. '+adjusted+
      (position?' 다른 날짜나 항공사도 이어서 입력할 수 있습니다.':'')
    waiting=config.sha
    attempts=0
    warning='';expired=false
    cache()
    poll()
    render(false,position)
    scrollTo(0,0)
    announce('저장했습니다.')
  } catch(e) {
    if(start!==epoch||!currentSession()) return
    announce('저장 결과를 확인해 주세요.')
    const conflict=[409,422].includes(e.status)&&!e.uncertain
    const actions=[button('계속 편집',dismiss),e.status===401&&keyButton(),
      e.uncertain&&button('다시 확인',()=>save(data,id,adjusted,position,true)),
      conflict&&button('최신 설정 불러오기',()=>guard(()=>refresh(true)))]
    if(e.uncertain||conflict) panel.open(trigger,p(error(e)),row(...actions))
    else notify(error(e),...actions)
    poll()
  } finally {
    if(start===epoch) {
      area.disabled=root.inert
      saving=false
    }
  }
}
addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=true}})
addEventListener('online',()=>refresh())
addEventListener('offline',()=>{warning=offline;if(config&&!demo) updateNotices()})
addEventListener('storage',e=>{
  if(demo||!auth||!(e.key===KEY||e.key===null)) return
  const saved=read(KEY)
  if(!saved || saved.repo!==auth.repo) return forget(false)
  auth=saved
  refresh()
})
document.addEventListener('visibilitychange',()=>{if(!document.hidden) refresh()})
if('serviceWorker' in navigator) {
  const controlled=!!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(controlled && !editing() && !typing && !connecting && !saving && notice.hidden) location.reload()
  })
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{})
}
if(demo) {
  const data=example()
  config={data:data.config,sha:'demo'};app={...data.app,config_sha:'demo'};history=data.history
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
