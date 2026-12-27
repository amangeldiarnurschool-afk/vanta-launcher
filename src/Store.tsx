import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { AnimatePresence, motion, useMotionValue, useSpring, useReducedMotion } from 'framer-motion'
import { ArrowDownWideNarrow, Check, ChevronDown, ChevronLeft, ChevronRight, Crosshair, Swords, Car, Boxes, Gem, Gamepad2, LayoutGrid, List, Monitor, Plus, Search, SearchX, X, RefreshCw, LibraryBig, LoaderCircle, ArrowUpRight } from 'lucide-react'
import type { Game, State } from '../shared/api'
import { Art, failure, notify, run } from './ui'
import './store.css'

const api=window.vanta
const filters=[
  {name:'Все игры',icon:LayoutGrid,re:/.*/},
  {name:'Шутеры',icon:Crosshair,re:/Шутер|Королевская битва/i},
  {name:'Стратегии',icon:Swords,re:/Стратегия|MOBA/i},
  {name:'Гонки',icon:Car,re:/Гонки/i},
  {name:'Песочницы',icon:Boxes,re:/Песочница/i},
  {name:'RPG',icon:Gem,re:/RPG/i},
  {name:'Инди',icon:Gamepad2,re:/Инди/i},
]
const options=['Рекомендуемые','По популярности','По дате выхода','По названию']
type Actions={inLibrary:boolean;visit:(id:string)=>void}
function add(game:Game){
  return api.add(game.id).then(()=>{
    notify('«'+game.title+'» в библиотеке')
    if(game.source==='api') void api.details(game.id).catch(failure)
  }).catch(failure)
}
function Action({game,inLibrary,visit}:{game:Game}&Actions){
  return <button className="btn primary store-add" data-pad-start="" onClick={()=>inLibrary?visit(game.id):void add(game)}>
    {inLibrary?<LibraryBig size={19}/>:<Plus size={20} strokeWidth={2.3}/>}
    {inLibrary?'Перейти в библиотеку':'Добавить в библиотеку'}
  </button>
}
function Thumbnails({game,show,active}:{game:Game;show:(url:string)=>void;active:string}){
  if(!game.shots.length)return null
  return <div className="store-shots" onMouseLeave={()=>show('')}>
    {game.shots.map((shot,i)=><button key={shot}
      onMouseEnter={()=>show(shot)} onFocus={()=>show(shot)} onBlur={()=>show('')}
      onClick={()=>show(shot)} aria-label={'Кадр '+(i+1)} aria-pressed={shot===active}>
      <Art src={shot} alt={'Кадр из '+game.title}/></button>)}
  </div>
}
function Specs({game}:{game:Game}){
  return <div className="store-specs"><h3><Monitor size={17}/>Системные требования</h3>
    <div>{game.requirements.length?game.requirements.map((r,i)=><span key={i}>{r}</span>):<span>Уточните на странице игры</span>}</div>
  </div>
}
function Hero({slides,library,visit,open}:{slides:Game[];library:Set<string>;visit:Actions['visit'];open:(game:Game)=>void}){
  const [page,slide]=useState(0)
  const [shot,show]=useState('')
  const game=slides[page]||slides[0]
  const x=useSpring(0,{stiffness:75,damping:19})
  const y=useSpring(0,{stiffness:75,damping:19})
  const reduced=useReducedMotion()
  function move(e:PointerEvent<HTMLElement>){
    if(reduced)return
    const r=e.currentTarget.getBoundingClientRect()
    x.set((.5-(e.clientX-r.left)/r.width)*18)
    y.set((.5-(e.clientY-r.top)/r.height)*10)
  }
  function choose(index:number){show('');slide((index+slides.length)%slides.length)}
  const text=game.description.split('. ')[0]+(game.description.includes('. ')?'.':'')
  return <section className={'store-hero hero-'+game.id} aria-label="Рекомендуемые игры"
    onPointerMove={move} onPointerLeave={()=>{x.set(0);y.set(0)}}>
    <motion.div className="store-visual" style={{x,y}}>
      <AnimatePresence initial={false}>
        <motion.div className="store-bg" key={game.id} initial={{opacity:0,scale:1.025}}
          animate={{opacity:1,scale:1}} exit={{opacity:0}} transition={{duration:.35}}>
          <Art src={game.banner} alt=""/>
        </motion.div>
      </AnimatePresence>
      <AnimatePresence>
        {shot&&<motion.div key={shot} className="store-shot" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}>
          <Art src={shot} alt=""/>
        </motion.div>}
      </AnimatePresence>
    </motion.div>
    <div className="store-shade"/>
    <div className="store-copy">
      <div className="store-focus"><i/> В центре внимания</div>
      <motion.div key={game.id} className="store-title" initial={{opacity:0,y:7}} animate={{opacity:1,y:0}} transition={{duration:.25}}>
        <h1 className={game.title.length>13?'long':game.title.length>8?'medium':''}>{game.title}</h1>
        <div className="store-tags">{[game.genre,...game.tags].map(tag=><span key={tag}>{tag}</span>)}</div>
        <p>{text}</p>
      </motion.div>
      <div className="store-actions">
        <Action game={game} inLibrary={library.has(game.id)} visit={visit}/>
        <button className="btn store-info" aria-label="Системные требования" title="Подробнее и системные требования" onClick={()=>open(game)}>
          <Monitor size={17}/><span>Требования</span>
        </button>
      </div>
    </div>
    <div className="store-bottom">
      <Thumbnails game={game} active={shot} show={show}/>
      <div className="store-switch">
        <div className="store-dots">{slides.map((g,i)=><button key={g.id} onClick={()=>choose(i)}
          title={g.title} aria-label={'Показать '+g.title} aria-pressed={i===page}><i/></button>)}</div>
        <button aria-label="Предыдущая игра" className="icon-btn" onClick={()=>choose(page-1)}><ChevronLeft size={18}/></button>
        <button aria-label="Следующая игра" className="icon-btn" onClick={()=>choose(page+1)}><ChevronRight size={18}/></button>
      </div>
    </div>
  </section>
}
function Details({game,visit,inLibrary,close,online}:{game:Game;close:()=>void;online:boolean}&Actions){
  const ref=useRef<HTMLDialogElement>(null)
  const [shot,show]=useState('')
  const [loading,setLoading]=useState(false)
  useEffect(()=>{
    const el=ref.current!
    el.showModal()
    return ()=>el.close()
  },[])
  useEffect(()=>{
    if(game.source!=='api'||!online)return
    let valid=true
    setLoading(true)
    void api.details(game.id).catch(failure).finally(()=>{if(valid)setLoading(false)})
    return ()=>{valid=false}
  },[game.id,online,game.source])
  return <dialog ref={ref} className="store-detail panel" aria-label={game.title} onCancel={close}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <article>
      <div className="detail-image">
        <Art src={shot||game.banner} alt={game.title}/>
        <button className="icon-btn" data-pad-close="" aria-label="Закрыть" onClick={close}><X size={18}/></button>
        <Thumbnails game={game} active={shot} show={show}/>
      </div>
      <div className="detail-copy">
        <div className="eyebrow">{game.developer} · {game.source==='api'?'FreeToGame':'Open source'}</div>
        <h2>{game.title}</h2>
        <div className="store-tags">{[game.genre,...game.tags].map(t=><span key={t}>{t}</span>)}</div>
        <p>{game.description}</p>
        {loading?<div className="detail-load"><LoaderCircle className="rotating" size={17}/>Загрузка требований</div>:<Specs game={game}/>}
        <div className="store-actions">
          <Action game={game} inLibrary={inLibrary} visit={visit}/>
          {game.site&&<button className="btn" disabled={!online} onClick={()=>run(api.openSite(game.id))}>Страница игры <ArrowUpRight size={16}/></button>}
        </div>
      </div>
    </article>
  </dialog>
}
function GameCard({game,inLibrary,visit,open,index,list}:{game:Game;open:()=>void;index:number;list:boolean}&Actions){
  const tiltX=useMotionValue(0),tiltY=useMotionValue(0)
  const rotateX=useSpring(tiltX,{stiffness:320,damping:24})
  const rotateY=useSpring(tiltY,{stiffness:320,damping:24})
  const reduced=useReducedMotion()
  function tilt(e:PointerEvent<HTMLElement>){
    if(list||reduced)return
    const rect=e.currentTarget.getBoundingClientRect()
    const x=(e.clientX-rect.x)/rect.width, y=(e.clientY-rect.y)/rect.height
    tiltX.set((.5-y)*9)
    tiltY.set((x-.5)*11)
    e.currentTarget.style.setProperty('--x',x*100+'%')
    e.currentTarget.style.setProperty('--y',y*100+'%')
  }
  const age=Date.now()-Date.parse(game.date)
  return <motion.div className="game-slot" layout="position" initial={{opacity:0,y:10}}
    animate={{opacity:1,y:0}} exit={{opacity:0,scale:.97,transition:{duration:.12}}}
    transition={{duration:.23,delay:(index%20<10?index%20:10)*.04,layout:{type:'spring',stiffness:340,damping:32}}}
    onPointerMove={tilt} onPointerLeave={()=>{tiltX.set(0);tiltY.set(0)}}>
    <motion.article className="game-card" style={{rotateX,rotateY,transformPerspective:950}}>
      <button className="game-open" aria-label={game.title} onClick={open}>
        <div className="game-image">
          <Art src={game.cover} alt="" lazy={index>9}/>
          {age>=0&&age<90*86400000&&<span className="game-new">NEW</span>}
        </div>
        <div className="game-label"><h3 title={game.title}>{game.title}</h3><span>{game.genre}</span></div>
        {list&&<><p>{game.developer}</p><span>Бесплатно</span></>}
      </button>
      <button className="game-plus" title={inLibrary?'В библиотеке':'Добавить в библиотеку'}
        aria-label={(inLibrary?'В библиотеке · ':'Добавить · ')+game.title} onClick={()=>inLibrary?visit(game.id):void add(game)}>
        {inLibrary?<Check size={16}/>:<Plus size={17}/>}
      </button>
    </motion.article>
  </motion.div>
}

export default function Store({state,visit}:{state:State;visit:Actions['visit']}){
  const [category,choose]=useState(0)
  const [sort,order]=useState(0)
  const [query,search]=useState('')
  const [list,toggle]=useState(false)
  const [limit,more]=useState(20)
  const [selected,open]=useState('')
  const input=useRef<HTMLInputElement>(null)
  const selectedGame=state.catalog.find(g=>g.id===selected)
  const library=new Set(state.library.map(x=>x.game.id))
  const results=useMemo(()=>{
    const phrase=query.toLowerCase().trim()
    const games=state.catalog.filter(g=>g.title.toLowerCase().includes(phrase)&&filters[category].re.test([g.genre,...g.tags].join(' ')))
    if(sort===2)games.sort((a,b)=>b.date.localeCompare(a.date))
    if(sort===1)games.sort((a,b)=>b.popularity-a.popularity)
    if(sort===3)games.sort((a,b)=>a.title.localeCompare(b.title,'ru',{numeric:true}))
    if(!sort&&!phrase&&!category && games[0]?.id==='xonotic')games.splice(5,0,...games.splice(0,1))
    return games
  },[state.catalog,category,query,sort])
  useEffect(()=>more(20),[query,category,sort])
  useEffect(()=>{
    const focus=(e:KeyboardEvent)=>{
      if((e.ctrlKey&&e.code==='KeyK')&&!document.querySelector('dialog[open]')){e.preventDefault();input.current?.focus()}
    }
    window.addEventListener('keydown',focus)
    return ()=>window.removeEventListener('keydown',focus)
  },[])
  return <motion.div className="store" layoutScroll>
    <div className="store-wrap">
      <Hero slides={state.catalog.filter(g=>g.source==='curated')} library={library} visit={visit} open={g=>open(g.id)}/>
      <div className="store-toolbar">
        <h2>Каталог игр <span>{results.length}</span></h2>
        <label className="store-search"><Search size={17}/>
          <input ref={input} aria-label="Поиск игр" placeholder="Поиск игр" value={query}
            onKeyDown={e=>{if(e.key==='Escape')search('')}} onChange={e=>search(e.target.value)}/>
          {query?<button aria-label="Очистить поиск" onClick={()=>search('')}><X size={15}/></button>:<kbd>Ctrl K</kbd>}
        </label>
        <label className="store-sort"><ArrowDownWideNarrow size={16}/>{options[sort]}<ChevronDown size={14}/>
          <select aria-label="Сортировка" value={sort} onChange={e=>order(Number(e.target.value))}>
            {options.map((label,i)=><option key={label} value={i}>{label}</option>)}
          </select>
        </label>
        <div className="store-mode">{[LayoutGrid,List].map((Icon,i)=><button key={i} aria-label={i?'Список':'Сетка'} aria-pressed={list===!!i}
          onClick={()=>toggle(!!i)}><Icon size={16}/></button>)}</div>
      </div>
      <div className="store-filters">
        {filters.map(({name,icon:Icon},i)=><button aria-pressed={category===i} key={name} onClick={()=>choose(i)}><Icon size={15}/>{name}</button>)}
      </div>
      <div className={'store-grid'+(list?' as-list':'')}>
        <AnimatePresence mode="popLayout">
          {results.slice(0,limit).map((game,i)=><GameCard key={game.id} game={game} index={i} list={list}
            inLibrary={library.has(game.id)} visit={visit} open={()=>open(game.id)}/>)}
        </AnimatePresence>
      </div>
      {!results.length&&<div className="store-empty"><SearchX size={28}/><h3>Игры не найдены</h3>
        <button className="btn" onClick={()=>{search('');choose(0)}}>Сбросить фильтры</button></div>}
      {limit<results.length&&<button className="btn store-more" onClick={()=>more(l=>l+20)}>Показать ещё<ChevronDown size={16}/></button>}
      <footer>Данные каталога · FreeToGame.com
        <button className="btn" disabled={state.syncing||!state.online} onClick={()=>run(api.refresh())}><RefreshCw size={13}
          className={state.syncing?'rotating':''}/>{state.syncing?'Синхронизация':'Обновить каталог'}</button>
      </footer>
    </div>
    {selectedGame&&<Details game={selectedGame} visit={visit} online={state.online} inLibrary={library.has(selectedGame.id)} close={()=>open('')}/>}
  </motion.div>
}
