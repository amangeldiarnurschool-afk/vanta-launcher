export type Game = {
  id:string
  title:string
  genre:string
  tags:string[]
  date:string
  description:string
  developer:string
  cover:string
  banner:string
  shots:string[]
  requirements:string[]
  site?:string
  popularity:number
  source:'curated'|'api'|'local'
}
export type Scan = {status:'pending'|'clean'|'threat'|'unknown'; hash?:string; message?:string; checkedAt?:number}
export type Entry = {
  game:Game
  exe?:string
  installer?:string
  icon?:string
  scan?:Scan
  seconds:number
  lastPlayed?:number
  startedAt?:number
  addedAt:number
}
export type Settings = {
  name:string
  avatar?:string
  folders:string[]
  downloads:string
  offline:boolean
  leftZone:number
  rightZone:number
  gamepad:boolean
  hasKey:boolean
}
export type Post = {
  id:string
  author:string
  avatar?:string
  kind:'Скриншоты'|'Гайды'|'Обсуждения'
  title:string
  text:string
  image?:string
  createdAt:number
  likes:number
  liked:boolean
  comments:{author:string; text:string}[]
}
export type Transfer = {id:string; title:string; received:number; total:number; phase:string}
export type State = {
  settings:Settings
  catalog:Game[]
  library:Entry[]
  posts:Post[]
  online:boolean
  syncing:boolean
  scanning:boolean
  transfer?:Transfer
}
export type Vanta = {
  getState():Promise<State>
  subscribe(fn:(state:State)=>void):()=>void
  onMessage(fn:(message:string)=>void):()=>void
  window(action:'minimize'|'maximize'|'close'):void
  details(id:string):Promise<Game>
  add(id:string):Promise<void>
  remove(id:string):Promise<void>
  install(id:string):Promise<void>
  cancel():Promise<void>
  play(id:string):Promise<void>
  stop(id:string):Promise<void>
  locate(id?:string):Promise<void>
  openFolder(id:string):Promise<void>
  openSite(id:string):Promise<void>
  scanDisk():Promise<void>
  check(id:string):Promise<void>
  pickImage():Promise<string|undefined>
  changeArt(id:string, kind:'cover'|'banner'):Promise<void>
  pickFolder(kind:'downloads'|'scan'):Promise<void>
  removeFolder(path:string):Promise<void>
  save(patch:Partial<Pick<Settings,'name'|'avatar'|'offline'|'leftZone'|'rightZone'|'gamepad'>>):Promise<void>
  saveKey(key:string):Promise<void>
  post(data:Pick<Post,'kind'|'title'|'text'|'image'>):Promise<void>
  like(id:string):Promise<void>
  comment(id:string,text:string):Promise<void>
  refresh():Promise<void>
}
declare global { interface Window { vanta: Vanta } }
