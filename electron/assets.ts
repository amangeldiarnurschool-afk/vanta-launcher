import { app } from 'electron'
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { Game } from '../shared/api'
import path from 'node:path'
import { request } from './http'
import { imageURL } from './screens'

const active = new Map<string, Promise<Buffer>>()
function mime(bytes:Buffer) {
  if(bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return 'image/jpeg'
  if(bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP') return 'image/webp'
  if(bytes.toString('hex',0,8)==='89504e470d0a1a0a') return 'image/png'
}
async function download(file:string,src:string,signal?:AbortSignal) {
  const bytes = await request(src,10*1024*1024,signal)
  if(!mime(bytes)) throw new Error('Недопустимый формат обложки.')
  const tmp=file+'.'+randomUUID()
  try {
    await mkdir(path.dirname(file), {recursive:true})
    await writeFile(tmp,bytes,{flag:'wx'})
    await rename(tmp,file)
  } catch {
    await unlink(tmp).catch(()=>undefined)
  }
  return bytes
}
export async function cacheResponse(url:URL,offline:boolean,signal?:AbortSignal):Promise<Response>{
  const key=url.pathname.slice(1)
  const src=imageURL(key)
  const missing=()=>new Response(null,{status:404})
  if(!src || url.search || url.hash) return missing()
  const file=path.join(app.getPath('userData'),'art-cache',key)
  let bytes:Buffer|undefined=await readFile(file).catch(()=>undefined)
  if(!bytes || !mime(bytes)){
    if(offline || signal?.aborted) return missing()
    const pending=active.get(key)??download(file,src,signal).finally(()=>active.delete(key))
    active.set(key,pending)
    bytes=await pending
  }
  return new Response(new Uint8Array(bytes),{headers:{
    'Content-Type':mime(bytes)!,
    'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'",
    'Cache-Control':'private, max-age=86400'
  }})
}

// Fill the offline cache in small batches after the visible artwork has loaded.
// Reuse the same validated image paths and in-flight requests as the UI.
let warming: AbortController | undefined
export function warmCache(games: Game[], connection: AbortSignal) {
  warming?.abort()
  warming = new AbortController()
  const signal = AbortSignal.any([connection, warming.signal])
  const queue = [...new Set(games.flatMap(g => [g.cover, g.banner, ...g.shots])
    .filter(src => src.startsWith('vanta://cache/')))]
  async function worker() {
    await delay(1800, undefined, {signal})
    while (queue.length && !signal.aborted) {
      const next = queue.shift()
      if (!next) return
      try {
        const response = await cacheResponse(new URL(next), false, signal)
        await response.body?.cancel()
      } catch {
        if (signal.aborted) return
      }
      await delay(190, undefined, {signal})
    }
  }
  void Promise.allSettled([worker(), worker()])
}
