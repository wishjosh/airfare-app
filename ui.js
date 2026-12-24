export function h(tag,props={},...children) {
  const node=document.createElement(tag)
  for(const [k,v] of Object.entries(props)) {
    if(k.startsWith('aria-')) node.setAttribute(k,v)
    else node[k]=v
  }
  node.append(...children.flat().filter(c=>c!==null && c!==undefined && c!==false))
  return node
}
export function svg(tag,attrs,...children) {
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,v)
  node.append(...children)
  return node
}
const paths={
  현황:'M3 11 12 3l9 8v10h-6v-7H9v7H3z',
  기록:'M3 3v18h18M6 15l5-6 4 3 6-8',
  설정:'M3 6h9m4 0h5M3 12h3m4 0h11M3 18h11m4 0h3M12 4h4v4h-4zM6 10h4v4H6zM14 16h4v4h-4z',
  새로고침:'M20 10a8.5 8.5 0 1 0-1 7M20 4v6h-6',
  항공권:'M3 17h18M4 10l4 2 12-7q2-1 1 2L9 15 3 12zM12 9 6 5l3-1 7 3',
  입력:'M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',
}
export const icon=name=>svg('svg',{viewBox:'0 0 24 24',width:21,height:21,fill:'none',
  stroke:'currentColor','stroke-width':1.8,'stroke-linejoin':'round','stroke-linecap':'round',
  'aria-hidden':true},svg('path',{d:paths[name]}))
export const p=(s,cls='')=>h('p',{className:cls},s)
export const sub=s=>p(s,'sub')
export const button=(label,onclick,cls='',symbol)=>h('button',{type:'button',onclick,className:cls},
  symbol && icon(symbol),label)
export const row=(...items)=>h('div',{className:'row'},...items)
export const group=(...items)=>h('div',{className:'group'},...items)
export const details=(title,...items)=>h('details',{},h('summary',{},title),...items)
export const label=(name,node)=>h('label',{},name,node)
export const select=(options,value,onchange)=> {
  const node=h('select',{onchange:e=>onchange(e.target.value)},
    options.map(([k,name])=>h('option',{value:k},name)))
  node.value=value
  return node
}
export function link(url,name) {
  try {
    if(new URL(url).protocol==='https:') return h('a',{href:url,rel:'noreferrer noopener',target:'_blank'},name)
  } catch {}
  return null
}
export const won=n=>n==null?'—':n.toLocaleString('ko-KR')+'원'
export const money=n=>h('strong',{className:'money'},won(n))
export function time(s) {
  if(!s || !Number.isFinite(Date.parse(s))) return '기록 없음'
  return new Date(Date.parse(s)+32400000).toISOString().slice(0,16).replace('T',' ')
}
