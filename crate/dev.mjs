// Local preview only. Keep model credentials out of Vite's client environment.
import { createServer } from 'vite'
import { readFileSync, existsSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { fileURLToPath } from 'node:url'
import { staffRequest, runModel } from './api/people.mjs'

function settings(path) {
 const file=fileURLToPath(new URL(path,import.meta.url))
 return existsSync(file)?parseEnv(readFileSync(file,'utf8')):{}
}

const saved=settings('./.env.local')
for(const field of ['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY']){
 if(!process.env[field]&&saved[field])process.env[field]=saved[field]
}
const key=process.env.OPENROUTER_API_KEY||saved.OPENROUTER_API_KEY
if(!key)throw Error('Set OPENROUTER_API_KEY to start local search.')
const server=await createServer({
 server:{host:'127.0.0.1',port:5185,strictPort:true,cors:false},
 define:{'import.meta.env.VITE_LOCAL_SEARCH':'true'},
 plugins:[{
  name:'local-people',
  configureServer(vite){
   vite.middlewares.use('/api/people',async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Content-Type','application/json')
    res.status=code=>{res.statusCode=code;return res}
    res.json=data=>res.end(JSON.stringify(data))
    const host='127.0.0.1:'+req.socket.localPort
    if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==host||req.headers.origin!=='http://'+host||req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')){
     return res.status(403).json({error:'Open the local preview to search.'})
    }
    try{
     let body=''
     req.setEncoding('utf8')
     for await(const chunk of req){
      body+=chunk
      if(body.length>700000)return res.status(413).json({error:'Narrow the results first.'})
     }
     req.body=JSON.parse(body)
     if(req.headers.authorization)return await staffRequest(req,res,{...process.env,OPENROUTER_API_KEY:key})
     if(!['search','check','profile','sort','filter','ask'].includes(req.body?.mode))return res.status(401).json({error:'Sign in to access your network.'})
     return await runModel(req.body,res,key)
    }catch{return res.status(400).json({error:'Could not read the search request.'})}
   })
  }
 }]
})
await server.listen()
server.printUrls()
