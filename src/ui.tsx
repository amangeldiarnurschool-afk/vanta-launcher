import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X, CircleAlert, CircleCheck } from 'lucide-react'

export function formatTime(seconds:number){
  const mins=Math.floor(seconds/60)
  return mins>=60 ? Math.floor(mins/60)+' ч '+mins%60+' мин' : mins+' мин'
}

export function notify(message:string,error=false){
  window.dispatchEvent(new CustomEvent('vanta-message',{detail:{message,error}}))
}

export function failure(e:unknown){
  const msg=e instanceof Error?e.message:String(e)
  notify(msg.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')||'Не удалось выполнить действие',true)
}

export function run(p:Promise<unknown>,success?:string){
  void p.then(()=>{ if(success)notify(success) }).catch(failure)
}

export function Toaster(){
  const [item,setItem]=useState<{message:string;error:boolean}>()
  useEffect(()=>{
    let timeout:number
    function receive(event:Event){
      setItem((event as CustomEvent).detail)
      clearTimeout(timeout)
      timeout=window.setTimeout(()=>setItem(undefined),4400)
    }
    window.addEventListener('vanta-message',receive)
    return ()=>{window.removeEventListener('vanta-message',receive);clearTimeout(timeout)}
  },[])
  return <AnimatePresence>{item&&<motion.div className="v-toast panel" role="status"
    initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0,y:8}}>
    {item.error?<CircleAlert size={18}/>:<CircleCheck size={18}/>}
    <span>{item.message}</span>
    <button className="icon-btn" aria-label="Скрыть сообщение" onClick={()=>setItem(undefined)}><X size={15}/></button>
  </motion.div>}</AnimatePresence>
}

const fallback='/art/fallback.svg'
export function Art({src,alt,className='',lazy=false}:{src?:string;alt:string;className?:string;lazy?:boolean}){
  const [ready,loaded]=useState('')
  const [failed,fail]=useState('')
  const target=src && src!==failed?src:fallback
  useEffect(()=>{
    if(!failed)return
    const retry=()=>fail('')
    window.addEventListener('retry-art',retry)
    return ()=>window.removeEventListener('retry-art',retry)
  },[failed])
  return <img key={target} alt={alt} draggable={false} decoding="async" loading={lazy?'lazy':'eager'}
    className={'v-art '+className+(ready===target?'':' skeleton')} src={target}
    onError={()=>fail(src||'')} onLoad={()=>loaded(target)}/>
}
