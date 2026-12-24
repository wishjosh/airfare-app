import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {readFile} from 'node:fs/promises'
import {resultState} from '../model.js'

// Run the save and refresh handlers with a controllable clock and file responses.
const main=await readFile(new URL('../main.js',import.meta.url),'utf8')
const handlers=main.slice(main.indexOf('const overdue='),main.indexOf("addEventListener('beforeunload'"))

function session(){
  const noop=()=>{},area={},file={sha:'one',data:{}}
  let pending
  const s={
    timer:null,auth:{},config:file,app:{schema:1,trips:[],config_sha:'old'},activity:{},demo:false,
    root:{inert:false,querySelector:()=>area},document:{},epoch:0,saving:false,busy:false,dirty:false,
    editSha:'old',currentSession:()=>true,editing:()=>true,resultState,
    setTimeout(fn){pending=fn;return fn},
    clearTimeout(fn){if(pending===fn) pending=undefined},
    async tick(){assert.ok(pending);pending();await new Promise(resolve=>setImmediate(resolve))},
    contents:async(_,key)=>key==='config'?file:{data:s.app},
    commitConfig:async()=>file,error:e=>e.message,validate:noop,announce:noop,
    dismiss:noop,cache:noop,render:noop,scrollTo:noop,notify:noop,button:noop,updateNotices:noop
  }
  runInNewContext(handlers,s)
  return s
}

test('자동 확인이 끝난 뒤 같은 설정 버전이 도착하면 재시도 안내를 지웁니다',async()=>{
  const s=session()
  await s.save({},'id')
  for(let i=0;i<8;i++) await s.tick()
  assert.match(s.feedback,/새로고침/)
  await s.refresh(true)
  assert.match(s.feedback,/새로고침/)
  s.app.config_sha='one'
  await s.refresh(true)
  assert.equal(s.feedback,'')
})

test('자동 확인이 끝난 뒤 설정 오류가 도착해도 재시도 안내를 지웁니다',async()=>{
  const s=session()
  await s.save({},'id')
  for(let i=0;i<8;i++) await s.tick()
  s.app.config_error={config_sha:'one'}
  await s.refresh(true)
  assert.equal(s.feedback,'')
})

test('두 번째 저장이 실패해도 앞서 저장한 버전의 확인을 재개합니다',async()=>{
  const s=session()
  await s.save({},'id')
  s.commitConfig=async()=>{throw Object.assign(Error('권한 부족'),{status:403})}
  await s.save({},'id')
  assert.equal(s.waiting,'one')
  assert.equal(s.feedback,'')
  s.app.config_sha='one'
  await s.tick()
  assert.equal(s.waiting,null)
  assert.match(s.feedback,/확인 결과를 받았습니다/)
})
