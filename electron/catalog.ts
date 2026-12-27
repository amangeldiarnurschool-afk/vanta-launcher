import type {Game} from '../shared/api'
import {request} from './http'
import {screenshots} from './screens'
import {releases} from './releases'

function feature(id:string,title:string,developer:string,date:string,site:string,genre:string,tags:string[],description:string,requirements:string[]):Game{
  const release=releases[id]
  const bytes=release.bytes+(release.extra?.bytes||0)
  const cover='/art/'+id+'.png'
  return {id,title,developer,date,site,genre,tags,description,cover,banner:cover,source:'curated',
    shots:screenshots[id].map((_,n)=>'vanta://cache/'+id+'-'+n+'.jpg'),
    requirements:['Windows 10 / 11 · x64',...requirements,'Загрузка · '+Math.ceil(bytes/1048576)+' МБ'],
    popularity:0}
}
export const curated:Game[]=[
  feature('xonotic','Xonotic','Team Xonotic','2010-12-23','https://xonotic.org/','Шутер',['Арена','Мультиплеер'],
    'Арены будущего, стремительные дуэли и оружие с двумя режимами стрельбы. Освойте разгон в прыжке и перехватите инициативу в воздухе.',
    ['4 ГБ ОЗУ','OpenGL 2.1']),
  feature('0ad','0 A.D.','Wildfire Games','2010-08-16','https://play0ad.com/','Стратегия',['В реальном времени','История'],
    'Проведите древнюю цивилизацию от первого поселения до империи. Развивайте торговлю, стройте города и ведите армии в бой.',
    ['2 ГБ ОЗУ','OpenGL 2.1']),
  feature('veloren','Veloren','Veloren Team','2018-05-28','https://veloren.net/','RPG',['Открытый мир','Песочница'],
    'Взлетайте с горных вершин на планере, спускайтесь в пещеры и исследуйте воксельный мир в одиночку или вместе с друзьями.',
    ['4 ГБ ОЗУ','DirectX 12 или Vulkan','2 ГБ на диске']),
  feature('mindustry','Mindustry','Anuken','2017-05-25','https://mindustrygame.github.io/','Песочница',['Стратегия','Инди'],
    'Проложите конвейеры между шахтами и заводами. Защитите производство от волн противников и отправьте ресурсы в соседние секторы.',
    ['1 ГБ ОЗУ','OpenGL 2.0','Среда Java входит в загрузку']),
  feature('stk','SuperTuxKart','SuperTuxKart Team','2007-03-01','https://supertuxkart.net/','Гонки',['Аркада','Разделённый экран'],
    'Выберите карт и выходите на старт. Заносы, короткие пути и неожиданные бонусы решают исход гонки на последнем повороте.',
    ['512 МБ видеопамяти','Intel HD 4000 или аналог']),
  feature('wesnoth','The Battle for Wesnoth','The Wesnoth Project','2003-06-18','https://www.wesnoth.org/','Стратегия',['Пошаговая','Фэнтези'],
    'Соберите отряд ветеранов и пройдите сюжетные кампании. Время суток и положение на карте меняют ход каждого сражения.',
    ['2 ГБ ОЗУ','800 МБ на диске'])
]
const api='https://www.freetogame.com/api/'
async function get(endpoint:string, signal?:AbortSignal): Promise<unknown> {
  const bytes=await request(api+endpoint,3*1024*1024,signal)
  return JSON.parse(bytes.toString('utf8'))
}
const genres:Record<string,string> = {
  Shooter:'Шутер',Strategy:'Стратегия',Racing:'Гонки',Simulation:'Симулятор',Sports:'Спорт',
  'Card Game':'Карточная',Card:'Карточная',Fighting:'Файтинг',Social:'Социальная',
  'Battle Royale':'Королевская битва',Fantasy:'Фэнтези',Action:'Экшен','Action Game':'Экшен'
}
function clean(value:unknown,cap=140) {
  return typeof value==='string'?value.trim().replace(/[\u0000-\u001f]/g,' ').slice(0,cap):''
}
function toRecord(raw:unknown):Record<string,unknown>{
  return raw && typeof raw==='object'?raw as Record<string,unknown>:{}
}
export function mergeCatalog(previous:Game[],items:unknown,popular:unknown):Game[] {
  if(!Array.isArray(items))throw new Error('Каталог временно недоступен.')
  const seen=new Set(curated.map(game=>game.title.toLowerCase()))
  const ids=new Set<number>()
  const old=new Map(previous.filter(g=>g.source==='api').map(g=>[g.id,g]))
  const rank=new Map<number,number>()
  if(Array.isArray(popular)) popular.forEach((item,i)=>rank.set(Number(toRecord(item).id),popular.length-i))
  const list:Game[]=[]
  for(const record of items){
    const raw=toRecord(record)
    const title=clean(raw.title),n=Number(raw.id),id='ftg-'+n
    const description=clean(raw.short_description,480)
    if(!title || !Number.isSafeInteger(n) || n<=0 || n>9999999 || seen.has(title.toLowerCase()) || ids.has(n)) continue
    if(/\b(poker|gambling|casino|slots|adult.only|real.money betting)\b/i.test(title+' '+description))continue
    const prev=old.get(id)
    const slug=clean(raw.freetogame_profile_url,240)
    if(!/^https:\/\/(?:www\.)?freetogame\.com\/[a-zA-Z0-9_-]+\/?$/.test(slug)) continue
    const cover='vanta://cache/'+id+'-thumbnail.jpg'
    const genre=clean(raw.genre,50)
    const tags=[clean(raw.platform).includes('Windows')?'Windows':'Браузер']
    if(/sandbox/i.test(description))tags.push('Песочница')
    if(/indie/i.test(description))tags.push('Инди')
    const date=clean(raw.release_date,10)
    list.push({
      id,title,source:'api',genre:Object.hasOwn(genres,genre)?genres[genre]:genre||'Игра',tags,
      developer:clean(raw.developer),description,date:/^\d{4}-\d\d-\d\d$/.test(date)?date:'',
      cover,banner:prev?.banner||cover,shots:prev?.shots||[],requirements:prev?.requirements||[],
      popularity:rank.get(n)??prev?.popularity??0,site:slug,
    })
    ids.add(n)
    seen.add(title.toLowerCase())
  }
  if(!list.length)throw new Error('Каталог пуст.')
  return [...curated,...list]
}
export async function syncCatalog(previous:Game[],signal?:AbortSignal) {
  const [items,popular]=await Promise.all([
    get('games?sort-by=release-date',signal),
    get('games?sort-by=popularity',signal).catch(()=>undefined)
  ])
  return mergeCatalog(previous,items,popular)
}

export async function details(game:Game,signal?:AbortSignal):Promise<Game>{
  if(game.source!=='api' || !/^ftg-\d{1,7}$/.test(game.id)) return game
  const id=game.id.slice(4)
  const row=toRecord(await get('game?id='+id,signal))
  if(String(row.id)!==id) return game
  const shots:string[]=[]
  for(const shot of Array.isArray(row.screenshots)?row.screenshots:[]){
    const path=/^https:\/\/www\.freetogame\.com\/g\/(\d+)\/([a-zA-Z0-9_-]{1,150}\.jpg)$/.exec(clean(toRecord(shot).image,240))
    if(path?.[1]===id && shots.length<4) shots.push('vanta://cache/'+game.id+'-'+path[2])
  }
  const spec=toRecord(row.minimum_system_requirements)
  const requirements=['os','processor','memory','graphics','storage'].map(key=>clean(spec[key])).filter(Boolean)
  if(!requirements.length && game.tags.includes('Браузер'))requirements.push('Веб-браузер с доступом в интернет')
  return {...game,banner:shots[0]||game.banner,shots:shots.length?shots:game.shots,requirements:requirements.length?requirements:game.requirements}
}
