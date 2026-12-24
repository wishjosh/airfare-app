import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'

test('공개 화면은 정적 파일만 사용하고 API와 로컬 테스트를 분리합니다',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8')
  assert.match(html,/default-src 'none'/)
  assert.match(html,/connect-src https:\/\/api.github.com;/)
  assert.doesNotMatch(html,/local-mock|unsafe-inline|unsafe-eval/)
  assert.match(html,/name="referrer" content="no-referrer"/)
  for(const file of ['main','ui','views','editor','api']) {
    const code=await readFile(new URL('../'+file+'.js',import.meta.url),'utf8')
    assert.doesNotMatch(code,/innerHTML|insertAdjacentHTML|console\./)
  }
})
test('오프라인 캐시에는 앱 파일만 넣고 인증 요청을 무시합니다',async()=>{
  const handlers={},scope='https://example.org/app/'
  let saved
  const cache={addAll:r=>saved=r.map(i=>i.url),match:url=>saved.find(u=>u===url)}
  const self={registration:{scope},addEventListener:(k,f)=>handlers[k]=f,skipWaiting(){}}
  runInNewContext(await readFile(new URL('../sw.js',import.meta.url),'utf8'),
    {URL,Request,self,caches:{open:()=>cache}})
  let task
  handlers.install({waitUntil:p=>task=p})
  await task
  assert.ok(saved.every(url=>url.startsWith(scope)))
  for(const path of saved) {
    const file=path.slice(scope.length)||'index.html'
    await readFile(new URL('../'+file,import.meta.url))
  }
  async function get(url,headers={}) {
    let promise
    handlers.fetch({request:{url,mode:'navigate',method:'GET',headers:new Headers(headers)},
      respondWith:p=>promise=p})
    return promise
  }
  assert.equal(await get(scope+'?demo=1#repo=sample/travel'),scope)
  assert.equal(await get(scope+'#repo=sample/travel'),scope)
  assert.equal(await get(scope,{Authorization:'example'}),undefined)
  assert.equal(await get(scope+'data/app.json'),undefined)
  assert.equal(await get('https://api.github.com/'),undefined)
})
