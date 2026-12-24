export const paths = {config:'config/trips.json',app:'data/app.json',history:'data/history.json'}
export const offline='인터넷 연결을 확인한 뒤 새로고침해 주세요.'
export const invalid='자료 형식을 읽을 수 없습니다. 저장소의 파일을 확인해 주세요.'
export class ApiError extends Error {
  constructor(message,status=0){super(message);this.status=status}
}
export function connection(repo,token) {
  if(!/^[\w-]+\/[\w.-]+$/.test(repo) || /^\.+$/.test(repo.split('/')[1]))
    throw new ApiError('저장소를 소유자/저장소 형식으로 입력해 주세요.')
  if(token.startsWith('ghp_')) throw new ApiError('기존 방식의 키는 모든 저장소에 접근할 수 있습니다. 저장소 하나만 선택한 세분화된 키를 만들어 주세요.')
  if(!/^github_pat_[A-Za-z0-9_]+$/.test(token) || /\s/.test(token) || repo.includes(token) || /github_pat_|ghp_/i.test(repo))
    throw new ApiError('세분화된 접근 키만 사용할 수 있습니다. 키 종류와 저장소 이름을 확인해 주세요.')
  return {repo,token}
}
export function encode(data) {
  const bytes=new TextEncoder().encode(JSON.stringify(data,null,2)+'\n')
  let out=''
  for(let i=0;i<bytes.length;i+=8192) out+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(out)
}
export function decode(blob) {
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(blob),c=>c.charCodeAt(0))))
}
export function message(status,headers) {
  if(status===429 || status===403 && (headers.get('x-ratelimit-remaining')==='0' || headers.has('retry-after')))
    return '요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.'
  return ({
    401:'접근 키가 만료되었거나 올바르지 않습니다. 새 키로 다시 연결해 주세요.',
    403:'접근 권한이 없습니다. 저장소 선택과 Contents 읽기·쓰기 권한을 확인해 주세요.',
    404:'저장소나 파일을 찾지 못했습니다. 저장소 이름, 접근 권한과 main 브랜치를 확인해 주세요.',
    409:'다른 곳에서 먼저 저장했습니다. 입력한 내용을 확인한 뒤 최신 설정을 불러와 주세요.',
    422:'저장할 버전이 달라졌거나 변경을 거부했습니다. 최신 설정을 불러와 다시 확인해 주세요.',
  })[status] || 'GitHub에서 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'
}
export const keyURL='https://github.com/settings/personal-access-tokens/new?name='+encodeURIComponent('항공권 알림')+'&expires_in=30&contents=write'

function same(a,b) {
  if(a===b) return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)) return false
  return Object.keys(a).length===Object.keys(b).length &&
    Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))
}

// After an ambiguous PUT, only read back. Never retry a write implicitly.
export async function commitConfig(auth,edit,verifyOnly=false,request=contents) {
  let conflict=false
  if(!verifyOnly) {
    try {return await request(auth,'config',edit)}
    catch(e) {
      if(![0,-1,409].includes(e.status) && !(e.status>=500)) throw e
      conflict=e.status===409
    }
  }
  let file
  try {file=await request(auth,'config')}
  catch(e) {
    const uncertain=new ApiError('저장됐는지 확인하지 못했습니다. 연결을 확인하고 다시 확인해 주세요.',e.status)
    uncertain.uncertain=true
    throw uncertain
  }
  if(same(file.data,edit.data)) return file
  if(conflict||file.sha!==edit.sha) throw new ApiError(message(409),409)
  throw new ApiError('저장소에 변경 내용이 없습니다. 입력을 확인하고 다시 저장해 주세요.')
}

export async function contents(auth,key,edit) {
  const {repo,token}=connection(auth.repo,auth.token)
  const local=['localhost','127.0.0.1'].includes(location.hostname) &&
    document.querySelector('meta[name="local-mock"]')
  const base=local ? location.origin : 'https://api.github.com'
  const url=base+'/repos/'+repo+'/contents/'+paths[key]
  let r
  try {
    r=await fetch(url+(edit?'':'?ref=main'),{
      cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(18000),
      headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json'},
      method:edit?'PUT':'GET',
      body:edit?JSON.stringify({message:'여행 설정과 확인한 금액 갱신',branch:'main',sha:edit.sha,
        content:encode(edit.data)}):undefined,
    })
  } catch {throw new ApiError(offline)}
  if(!r.ok) throw new ApiError(message(r.status,r.headers),r.status)
  try {
    const response=await r.json()
    const blob=edit?response.content:response
    if(!blob?.sha) throw Error()
    return {sha:blob.sha,data:edit?edit.data:decode(blob.content)}
  } catch {throw new ApiError(invalid,-1)}
}
