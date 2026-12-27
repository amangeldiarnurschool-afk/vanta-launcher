import { useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Heart, ImagePlus, MessageCircle, PencilLine, Send, TrendingUp, X, ZoomIn } from 'lucide-react'
import type { Post, Settings } from '../shared/api'
import { Art, run } from './ui'
import { Avatar, Sheet, type ScreenProps } from './Controls'
import './community.css'

const kinds: Post['kind'][] = ['Скриншоты', 'Гайды', 'Обсуждения']
const all = 'Всё'
type Filter = typeof all | Post['kind']

function Compose({ initial, close, published }: { initial: Filter, close: () => void, published: () => void }) {
  const [kind, setKind] = useState<Post['kind']>(initial === all ? 'Обсуждения' : initial)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [image, setImage] = useState<string>()
  const [saving, setSaving] = useState(false)
  const valid = !!title.trim() && !!text.trim() && (kind !== 'Скриншоты' || !!image)
  function send(e: FormEvent) {
    e.preventDefault()
    if (saving || !valid) return
    setSaving(true)
    run(window.vanta.post({ kind, title, text, image }).then(published).finally(() => setSaving(false)), 'Пост опубликован')
  }
  function pick() {
    run(window.vanta.pickImage().then(file => { if (file) setImage(file) }))
  }
  return <Sheet title="Новый пост" close={close} wide>
    <form className="feed-compose" onSubmit={send}>
      <div className="feed-kinds">
        {kinds.map(type => <button type="button" key={type} aria-pressed={kind === type} onClick={() => setKind(type)}>{type}</button>)}
      </div>
      <input className="field" aria-label="Заголовок" placeholder="Заголовок" maxLength={140} required
        value={title} onChange={e => setTitle(e.target.value)}/>
      <textarea className="field" aria-label="Текст поста" placeholder="О чём хотите рассказать?" maxLength={10000} required
        value={text} onChange={e => setText(e.target.value)}/>
      {image ? <div className="feed-preview">
        <Art src={image} alt="Прикреплённый скриншот"/>
        <button className="icon-btn" type="button" aria-label="Убрать скриншот" onClick={() => setImage(undefined)}>
          <X size={18}/>
        </button>
      </div> : <button className="feed-attach" type="button" onClick={pick}>
        <ImagePlus size={18}/>Прикрепить скриншот{kind === 'Скриншоты' && ' *'}<span>PNG или JPEG до 20 МБ</span>
      </button>}
      <footer>
        <p>Пост будет виден только на этом компьютере.</p>
        <button type="submit" className="btn primary" disabled={!valid || saving}>ОПУБЛИКОВАТЬ</button>
      </footer>
    </form>
  </Sheet>
}

function Comments({ item, settings }: { item: Post, settings: Settings }) {
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim() || pending) return
    setPending(true)
    run(window.vanta.comment(item.id, text).then(() => setText('')).finally(() => setPending(false)))
  }
  return <motion.div className="feed-comments"
    initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
    transition={{ duration: .2 }}>
    {item.comments.map((comment, index) => <div key={index}>
      <Avatar name={comment.author} size={32}/>
      <div><strong>{comment.author}</strong><p>{comment.text}</p></div>
    </div>)}
    <form onSubmit={submit}>
      <Avatar name={settings.name} src={settings.avatar} size={32}/>
      <input className="field" type="text" aria-label="Комментарий" placeholder="Написать комментарий" value={text}
        onChange={e => setText(e.target.value)} disabled={pending} maxLength={2000}/>
      <button type="submit" className="icon-btn" aria-label="Отправить комментарий" disabled={!text.trim() || pending}>
        <Send size={17}/>
      </button>
    </form>
  </motion.div>
}

function Photo({ item, close }: { item: Post, close: () => void }) {
  return <Sheet title="Просмотр изображения" close={close} wide>
    <Art src={item.image} className="feed-photo-large" alt={item.title}/>
  </Sheet>
}

function FeedPost({ item, settings, index }: { item: Post, settings: Settings, index: number }) {
  const [expanded, setExpanded] = useState(false)
  const [photo, setPhoto] = useState(false)
  const date = new Date(item.createdAt)
  const formatted = date.toLocaleString('ru-RU', {
    day: 'numeric', month: 'long', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
  return <motion.article className="panel feed-post" id={'topic-' + item.id}
    layout="position" initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
    transition={{ duration: .25, delay: Math.min(index,12) * .04 }}>
    <header>
      <Avatar name={item.author} src={item.avatar}/>
      <div><strong>{item.author}</strong><time dateTime={date.toISOString()}>{formatted}</time></div>
      <span>{item.kind}</span>
    </header>
    <h2>{item.title}</h2>
    <p>{item.text}</p>
    {item.image && <button className="feed-image" aria-label="Увеличить изображение" onClick={() => setPhoto(true)}>
      <Art src={item.image} alt={item.title} lazy={index > 1}/>
      <span><ZoomIn size={18}/></span>
    </button>}
    <footer>
      <button aria-label={item.liked ? 'Убрать лайк' : 'Поставить лайк'} aria-pressed={item.liked} onClick={() => run(window.vanta.like(item.id))}>
        <motion.span animate={item.liked ? { scale: [1,1.28,1] } : { scale: 1 }} transition={{ duration: .24 }}>
          <Heart size={18} fill={item.liked ? 'currentColor' : 'none'}/>
        </motion.span>
        {item.likes}
      </button>
      <button aria-label="Комментарии" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <MessageCircle size={18}/>{item.comments.length}
      </button>
    </footer>
    <AnimatePresence>{expanded && <Comments key="comments" item={item} settings={settings}/>}</AnimatePresence>
    {photo && <Photo item={item} close={() => setPhoto(false)}/>}
  </motion.article>
}

export default function Community({ state: { posts, settings } }: ScreenProps) {
  const [kind, setKind] = useState<Filter>(all)
  const [writing, setWriting] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const list = posts.filter(post => kind === all || post.kind === kind)
  const popular = list.slice().sort((a,b) => b.likes - a.likes).slice(0,3)
  const published = () => {
    setWriting(false)
    setKind(all)
    scroll.current?.scrollTo({ top: 0 })
  }
  return <div className="page feed-page" ref={scroll}>
    <section>
      <header className="feed-header">
        <h1>Сообщество</h1>
        <button data-pad-start="" className="btn primary" onClick={() => setWriting(true)}><PencilLine size={16}/>Создать пост</button>
      </header>
      <nav aria-label="Лента сообщества" className="feed-nav">
        {([all, ...kinds] as Filter[]).map(type => <button key={type} aria-pressed={kind === type} onClick={() => setKind(type)}>
          {type}
          {kind === type && <motion.span layoutId="community-filter" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
        </button>)}
      </nav>
      <div className="feed-grid">
        <div className="feed-list" key={kind}>
          {list.map((item, index) => <FeedPost key={item.id} item={item} index={index} settings={settings}/>)}
        </div>
        <aside>
          <div className="panel feed-topics">
            <h2><TrendingUp size={18}/>Популярное</h2>
            {popular.map(topic => <button key={topic.id} onClick={() =>
              document.getElementById('topic-' + topic.id)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
              <span>{topic.title}</span>
              <small><Heart size={14}/>{topic.likes}<MessageCircle size={14}/>{topic.comments.length}</small>
            </button>)}
          </div>
          <p>Посты, лайки и комментарии хранятся на этом компьютере.</p>
        </aside>
      </div>
      {writing && <Compose initial={kind} close={() => setWriting(false)} published={published}/>}
    </section>
  </div>
}
