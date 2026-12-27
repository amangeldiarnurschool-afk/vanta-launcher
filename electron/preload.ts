import { contextBridge, ipcRenderer } from 'electron'
import type { Vanta } from '../shared/api'

type Method = Exclude<keyof Vanta, 'window' | 'subscribe' | 'onMessage'>
function invoke<K extends Method>(method: K, ...args: Parameters<Vanta[K]>): ReturnType<Vanta[K]> {
  return ipcRenderer.invoke('vanta:' + method, ...args) as ReturnType<Vanta[K]>
}

function listen<T>(channel: string, callback: (value: T) => void) {
  const listener = (_event: Electron.IpcRendererEvent, value: T) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => { ipcRenderer.removeListener(channel, listener) }
}

// The isolated page has no raw ipcRenderer or arbitrary filesystem/network API.
const api: Vanta = {
  getState: () => invoke('getState'),
  subscribe: callback => listen('vanta:state', callback),
  onMessage: callback => listen('vanta:message', callback),
  window: action => ipcRenderer.send('vanta:window', action),
  details: id => invoke('details', id),
  add: id => invoke('add', id),
  remove: id => invoke('remove', id),
  install: id => invoke('install', id),
  cancel: () => invoke('cancel'),
  play: id => invoke('play', id),
  stop: id => invoke('stop', id),
  locate: id => invoke('locate', id),
  openFolder: id => invoke('openFolder', id),
  openSite: id => invoke('openSite', id),
  scanDisk: () => invoke('scanDisk'),
  check: id => invoke('check', id),
  pickImage: () => invoke('pickImage'),
  changeArt: (id, kind) => invoke('changeArt', id, kind),
  pickFolder: kind => invoke('pickFolder', kind),
  removeFolder: folder => invoke('removeFolder', folder),
  save: patch => invoke('save', patch),
  saveKey: key => invoke('saveKey', key),
  post: data => invoke('post', data),
  like: id => invoke('like', id),
  comment: (id, text) => invoke('comment', id, text),
  refresh: () => invoke('refresh'),
}
contextBridge.exposeInMainWorld('vanta', api)
window.addEventListener('online', () => ipcRenderer.send('vanta:network'))
window.addEventListener('offline', () => ipcRenderer.send('vanta:network'))
