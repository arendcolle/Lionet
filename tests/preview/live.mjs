// Opt-in only. Read cases on stdin and emit measurements, never raw profiles or credentials.
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {performance} from 'node:perf_hooks'
import {grade, mayStart} from './score.mjs'

const root = resolve(process.env.LIONET_PREVIEW_DIR || 'crate')
const {runModel} = await import(pathToFileURL(resolve(root,'api/people.mjs')))
const {readActivity} = await import(pathToFileURL(resolve(root,'src/activity.ts')))
const key = process.env.OPENROUTER_API_KEY
const cases = JSON.parse(readFileSync(0,'utf8'))
if (!key || !Array.isArray(cases) || !cases.length || cases.length > 3 ||
    cases.some(c => typeof c.query !== 'string' || !c.query.trim() || c.query.length > 150 ||
                    typeof c.expected !== 'string' || !c.expected.trim())) throw Error('Check key and cases')
const fetchOriginal = globalThis.fetch
let spent = 0
for (const [index, test] of cases.entries()) {
  // Reserve $1.50 for the next call, including native search input. Never retry.
  if (!mayStart(spent)) { console.log('Stopped at cost reserve'); process.exitCode=1; break }
  let called=false, usage, http, responseText, lines=''
  const started = performance.now()
  globalThis.fetch = async (url, options) => {
    const request = JSON.parse(options.body)
    if (called || url !== 'https://openrouter.ai/api/v1/responses' ||
        request.model !== 'openai/gpt-6.3-astra' || request.tools?.length !== 1 ||
        request.tools[0].type !== 'openrouter:web_search' ||
        request.tools[0].parameters.engine !== 'native' || options.body.length > 16000) throw Error('Unexpected request')
    called=true
    request.max_output_tokens=3000
    request.max_tool_calls=2
    request.tools[0].parameters.max_uses=2
    const r=await fetchOriginal(url,{...options,redirect:'error',body:JSON.stringify(request)})
    http=r.status
    responseText=r.clone().text()
    return r
  }
  const res={setHeader(){},flushHeaders(){this.headersSent=true},write(line){lines+=line},end(){},
    status(code){this.code=code;return this},json(data){lines+=JSON.stringify(data)+'\n'}}
  try { await runModel({mode:'search',query:test.query,activity:true},res,key) }
  finally { globalThis.fetch=fetchOriginal }
  const seconds=Number(((performance.now()-started)/1000).toFixed(2))
  for (const line of (await responseText || '').split(/\r?\n/)) {
    const value=line.replace(/^data:\s*/,'')
    if(!value.startsWith('{'))continue
    const event=JSON.parse(value)
    usage=event.response?.usage || event.usage || usage
  }
  if (!Number.isFinite(usage?.cost) || usage.cost < 0) {
    console.error({index,http,error:'Missing charge. Stopping.'})
    process.exitCode=1
    break
  }
  spent+=usage.cost
  const steps=[]
  const measurement={index,http,seconds,usd:usage.cost,totalUsd:spent}
  try {
    const {people}=await readActivity(new Response(lines),step=>steps.push(step))
    const result=grade(test,people,steps)
    console.log(JSON.stringify({...measurement,...result}))
    if(!result.pass || spent>2)process.exitCode=1
  } catch {
    console.log(JSON.stringify({...measurement,error:'No completed result',pass:false}))
    process.exitCode=1
  }
}
