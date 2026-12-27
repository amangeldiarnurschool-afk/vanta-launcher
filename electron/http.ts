export async function request(url:string, limit:number, signal?:AbortSignal) {
  const timer = AbortSignal.timeout(16_000)
  const res = await fetch(url, {
    redirect:'error',
    signal:signal ? AbortSignal.any([signal,timer]) : timer,
    headers:{'User-Agent':'VANTA/1.0 (Windows; desktop game launcher)'}
  })
  if (!res.ok || !res.body || Number(res.headers.get('content-length'))>limit) {
    await res.body?.cancel()
    throw new Error('Источник не вернул данные.')
  }
  const reader = res.body.getReader()
  const chunks:Uint8Array[]=[]
  let length = 0
  try {
    while (true) {
      const part = await reader.read()
      if(part.done) break
      length += part.value.byteLength
      if(length>limit) throw new Error('Превышен размер ответа.')
      chunks.push(part.value)
    }
    return Buffer.concat(chunks,length)
  } finally {
    await reader.cancel().catch(()=>undefined)
    reader.releaseLock()
  }
}
