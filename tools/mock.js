import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {example} from '../demo.js'
import {encode,decode,paths} from '../api.js'

// Loopback only. Never pass a real credential to this development server.
export function mock(data=example()) {
  let version=1
  if(data.app && !('config_sha' in data.app)) data.app.config_sha=String(version)
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
    '.png':'image/png','.webmanifest':'application/manifest+json'}
  return createServer(async(req,res)=>{
    function send(status,body={}) {
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify(body))
    }
    const path=req.url.split('?')[0]
    if(path.startsWith('/repos/')) {
      const mode=req.headers.authorization?.slice(7).replace(/^github_pat_/,'')
      if(!mode || mode==='bad') return send(401)
      if(mode==='denied') return send(403)
      if(mode==='limit') return send(429)
      if(mode==='missing') return send(404)
      const key=Object.keys(paths).find(k=>path.endsWith('/contents/'+paths[k]))
      if(!key || !data[key]) return send(404)
      if(req.method==='GET') return send(200,{sha:String(version),content:encode(data[key])})
      if(req.method!=='PUT'||key!=='config') return send(405)
      let raw=''
      for await(const chunk of req) raw+=chunk
      try {
        const body=JSON.parse(raw)
        if(mode==='reject') return send(422)
        if(mode==='conflict'||body.sha!==String(version)) return send(409)
        data.config=decode(body.content)
        version++
        return send(200,{content:{sha:String(version)}})
      } catch {return send(400)}
    }
    const file=path==='/'?'index.html':path.slice(1)
    if(!/^[a-z0-9-]+\.[a-z]+$/.test(file) || !types[extname(file)]) return send(404)
    try {
      let raw=await readFile(new URL('../'+file,import.meta.url))
      if(file==='index.html') raw=raw.toString().replace('connect-src https://api.github.com',"connect-src 'self'")
        .replace('</head>','<meta name="local-mock" content="1"></head>')
      res.writeHead(200,{'Content-Type':types[extname(file)],'Cache-Control':'no-store'})
      res.end(raw)
    } catch {send(404)}
  })
}

if(import.meta.main) {
  const data=example()
  // Optional private integration fixture lives outside the served directory.
  if(process.env.LOCAL_DATA) {
    for(const k of Object.keys(paths))
      data[k]=JSON.parse(await readFile(process.env.LOCAL_DATA+'/'+k+'.json','utf8'))
  }
  mock(data).listen(Number(process.env.PORT||8173),'127.0.0.1')
}
