import test from 'node:test'
import assert from 'node:assert/strict'
import {curated,mergeCatalog} from '../electron/catalog'
import {screenshots,imageURL} from '../electron/screens'
import {readFile} from 'node:fs/promises'
import {seedPosts} from '../shared/posts'

const row={id:42,title:'Example',genre:'Shooter',release_date:'2024-05-01',platform:'Windows',freetogame_profile_url:'https://www.freetogame.com/example'}
test('Curated entries include local art and four official game images each',async()=>{
  assert.equal(curated.length,6)
  for(const g of curated){
    assert.ok((await readFile('public'+g.cover)).length>5000)
    assert.equal(g.shots.length,4)
    assert.deepEqual(g.shots.map(s=>imageURL(new URL(s).pathname.slice(1))),screenshots[g.id])
  }
  assert.equal(seedPosts().length,12)
})
test('Network entries cannot override curated games or create arbitrary links',()=>{
  const games=mergeCatalog([],[
    row,{...row,id:44,title:'XONOTIC'},null,{id:5},row,
    {...row,id:43,title:'Unsafe',freetogame_profile_url:'https://www.freetogame.com.other.invalid/example'},
    {...row,id:44,title:'Other',genre:'__proto__'}
  ],[{id:44},{id:42}])
  assert.equal(games.length,8)
  assert.equal(games[6].genre,'Шутер')
  assert.equal(games[6].popularity,1)
  assert.equal(games[7].popularity,2)
  assert.equal(typeof games[7].genre,'string')
  assert.equal(imageURL('ftg-42-thumbnail.jpg'),'https://www.freetogame.com/g/42/thumbnail.jpg')
  for(const invalid of ['../test.png','ftg-42-../index.jpg','xonotic-7.jpg','https://example.org','%2f','constructor-0.jpg'])
    assert.equal(imageURL(invalid),undefined)
})
test('A refresh keeps previously cached details and rejects an empty catalog',()=>{
  const first=mergeCatalog([],[row],[row])
  first[6].shots=['vanta://cache/ftg-42-example-1.jpg']
  first[6].requirements=['4 GB']
  const next=mergeCatalog(first,[row],null)
  assert.deepEqual(next[6].shots,first[6].shots)
  assert.deepEqual(next[6].requirements,['4 GB'])
  assert.equal(next[6].popularity,1)
  assert.throws(()=>mergeCatalog(first,[],[]))
})
