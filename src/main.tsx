import { createRoot } from 'react-dom/client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import { ChevronLeft, ChevronRight, Minus, Square, CloudOff, X, RotateCw, Download, UserRound } from 'lucide-react'
import type { State, Transfer } from '../shared/api'
import '@fontsource-variable/inter'
import '@fontsource-variable/unbounded'
import './theme.css'
import { Art, notify, run, Toaster } from './ui'
import { useGamepad } from './gamepad'
import { Sheet } from './Controls'
import Store from './Store'
import Library from './Library'
import Community from './Community'
import Controller from './Controller'
import Settings from './Settings'

const tabs=['Магазин','Библиотека','Сообщество','Контроллер','Настройки']
const api=window.vanta
type Route={page:number;selected?:string}
const size=(bytes:number)=> (bytes/1048576).toLocaleString('ru-RU',{maximumFractionDigits:1})+' МБ'

function Progress({transfer:t,onOpen}:{transfer:Transfer;onOpen:()=>void}){
  const ratio=t.total?Math.min(1,t.received/t.total):0
  return <motion.div className="v-transfer" initial={{y:'100%'}} animate={{y:0}} exit={{y:'100%'}}>
    <button onClick={onOpen}><Download size={17}/><strong>{t.title}</strong>
      <span>{t.phase==='scan'?'Проверка':t.phase==='extract'?'Распаковка':'Загрузка'}</span></button>
    <div className="v-stripe"><motion.div style={{width:(ratio*100)+'%'}}/></div>
    <span>{size(t.received)}{t.total?' / '+size(t.total)+'  ·  '+Math.floor(ratio*100)+'%':''}</span>
    <button className="icon-btn" aria-label="Отменить загрузку" title="Отменить загрузку" onClick={()=>run(api.cancel())}><X size={17}/></button>
  </motion.div>
}
function Shell({state}:{state:State}){
  const [{stack,at},history]=useState<{stack:Route[];at:number}>({stack:[{page:0}],at:0})
  const {page,selected}=stack[at]
  const [libraryId,pick]=useState<string>()
  const [confirmOffline,confirm]=useState(false)
  const changeNetwork=()=>{
    if(state.transfer&&state.online){confirm(true);return}
    run(state.online||state.settings.offline?api.save({offline:!state.settings.offline}):api.refresh())
  }
  const go=(page:number,selected?:string)=>{
    if(page===1 && selected)pick(selected)
    history(h=>{
      if(h.stack[h.at].page===page && (!selected || selected===h.stack[h.at].selected))return h
      const stack=[...h.stack.slice(0,h.at+1),{page,selected}].slice(-100)
      return {stack,at:stack.length-1}
    })
  }
  const step=useCallback((n:number)=>history(h=>({...h,at:Math.min(h.stack.length-1,Math.max(0,h.at+n))})),[])
  const back=useCallback(()=>step(-1),[step])
  useGamepad(state,back)
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(document.querySelector('dialog[open]'))return
      if(e.altKey && ['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault()
        step(e.key==='ArrowLeft'?-1:1)
      }
    }
    const mouse=(e:MouseEvent)=>{
      if(document.querySelector('dialog[open]'))return
      if(e.button===3 || e.button===4){e.preventDefault();step(e.button===3?-1:1)}
    }
    window.addEventListener('keydown',key)
    window.addEventListener('mouseup',mouse)
    return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('mouseup',mouse)}
  },[step])
  const props={state,selected:selected??libraryId,select:(id:string)=>{
    pick(id)
    history(h=>({...h,stack:h.stack.map((v,i)=>i===h.at?{...v,selected:id}:v)}))
  },onStore:()=>go(0)}
  const visit=(id:string)=>go(1,id)
  const status=state.online?'ONLINE':'OFFLINE'
  return <div className="v-shell">
    <header className="v-top">
      <div className="v-left">
        <div className="v-brand"><img src="/art/logo.svg" alt=""/>VANTA</div>
        <div className="v-history">
          <button title="Назад · Alt + ←" aria-label="Назад" onClick={back} disabled={!at}><ChevronLeft size={18}/></button>
          <button title="Вперёд · Alt + →" aria-label="Вперёд" onClick={()=>step(1)} disabled={at===stack.length-1}><ChevronRight size={18}/></button>
        </div>
      </div>
      <nav className="v-nav" aria-label="Главное меню">
        {tabs.map((tab,i)=><button key={tab} aria-current={page===i?'page':undefined} onClick={()=>go(i)}>
          {tab}
          {page===i&&<motion.span layoutId="active-tab" transition={{type:'spring',stiffness:380,damping:30}}/>}
        </button>)}
      </nav>
      <div className="v-right">
        <button className="v-online" title={state.settings.offline?'Выйти из автономного режима':state.online?'Перейти в автономный режим':'Проверить подключение'}
          onClick={changeNetwork}>
          {state.online?<i/>:<CloudOff size={13}/>}<span>{status}</span>
        </button>
        <button className="v-me" title={state.settings.name} aria-label="Профиль" onClick={()=>go(4)}>
          {state.settings.avatar?<Art src={state.settings.avatar} alt=""/>:<UserRound size={14}/>}
        </button>
        <div className="v-window" data-pad-ignore="">
          <button aria-label="Свернуть" onClick={()=>api.window('minimize')}><Minus size={15}/></button>
          <button aria-label="Развернуть или восстановить" onClick={()=>api.window('maximize')}><Square size={11}/></button>
          <button aria-label="Закрыть окно" onClick={()=>api.window('close')}><X size={16}/></button>
        </div>
      </div>
    </header>
    <main className="v-main">
      <AnimatePresence initial={false} mode="wait">
        <motion.div key={page} className="v-screen" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}}
          exit={{opacity:0,y:-5,transition:{duration:.12}}} transition={{duration:.25,ease:'easeOut'}}>
          {page===0?<Store state={state} visit={visit}/>:page===1?<Library {...props}/>:page===2?<Community {...props}/>:page===3?<Controller {...props}/>:<Settings {...props}/>}
        </motion.div>
      </AnimatePresence>
    </main>
    <AnimatePresence>{state.transfer&&<Progress transfer={state.transfer} onOpen={()=>visit(state.transfer!.id)}/>}</AnimatePresence>
    {confirmOffline&&<Sheet title="Перейти в автономный режим?" close={()=>confirm(false)}>
      <p>Загрузка будет отменена. Чтобы установить игру позже, придётся скачать её заново.</p>
      <div className="v-sheet-actions">
        <button className="btn" onClick={()=>confirm(false)}>Отмена</button>
        <button className="btn primary" onClick={()=>{confirm(false);run(api.save({offline:true}))}}>Перейти</button>
      </div>
    </Sheet>}
  </div>
}

function App(){
  const [state,set]=useState<State>()
  const [error,failed]=useState(false)
  const online=useRef(false)
  useEffect(()=>{
    if(!api){failed(true);return}
    const apply=(s:State)=>{
      if(s.online&&!online.current)window.dispatchEvent(new Event('retry-art'))
      online.current=s.online
      set(s)
    }
    const off=api.subscribe(apply)
    const messages=api.onMessage(notify)
    api.getState().then(apply).catch(()=>failed(true))
    return ()=>{off();messages()}
  },[])
  return <MotionConfig reducedMotion="user">
    {state?<Shell state={state}/>:<div className="v-boot">
      <img src="/art/logo.svg" width={54} alt="VANTA"/>
      {error&&<><p>Не удалось подключиться к лаунчеру.</p><button className="btn" onClick={()=>location.reload()}><RotateCw size={16}/>Повторить</button></>}
    </div>}
    <Toaster/>
  </MotionConfig>
}
createRoot(document.getElementById('root')!).render(<App/>)
