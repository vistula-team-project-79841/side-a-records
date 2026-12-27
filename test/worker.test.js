import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import worker from '../src/worker.js'

// Use the same SQL as D1 with a fresh in-memory SQLite fixture for each test.
function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../migrations/0001_products.sql',import.meta.url),'utf8'))
  const DB = {prepare(sql) {
    const statement = db.prepare(sql)
    let params = []
    return {
      bind(...values) { params=values; return this },
      first() { return statement.get(...params) },
      all() { return {results:statement.all(...params)} },
      run() { return {meta:statement.run(...params)} }
    }
  }}
  return (path='',method='GET',item,key='fixture') => worker.fetch(
    new Request('https://shop.example/api/'+path,{method,headers:{
      'Content-Type':'application/json',Authorization:'Bearer '+key
    },body:item && JSON.stringify(item)}),
    {DB,EDITOR_KEY:'fixture',PARTNER_URL:'https://partner.example'})
}
const sample = {title:'Late set',artist:'June',genre:'Jazz',priceCents:5500,cover:3,stock:1}
test('local CRUD is persistent and does not depend on the supplier',async()=>{
  const send=fixture()
  const res=await send('products','POST',sample)
  assert.equal(res.status,201)
  const item=await res.json(), path='products/'+item.id
  assert.deepEqual(await (await send(path)).json(),{...sample,id:item.id})
  assert.equal((await (await send(path,'PUT',{...sample,stock:0})).json()).stock,0)
  assert.equal((await send(path,'DELETE')).status,204)
  assert.equal((await send(path)).status,404)
  assert.equal((await send(path,'DELETE')).status,404)
})
test('invalid input, unauthorized writes and partner edits fail', async()=>{
  const send=fixture()
  for (const invalid of [{title:' '},{priceCents:1.9},{stock:-1},{cover:9},{artist:null}]) {
    assert.equal((await send('products','POST',{...sample,...invalid})).status,400)
  }
  assert.equal((await send('products','POST',sample,'wrong')).status,401)
  assert.equal((await send('products/1','DELETE',undefined,'wrong')).status,401)
  assert.equal((await send('partner','POST',sample)).status,405)
})
test('backend fetch requests only the partner local collection and never forwards keys',async t=>{
  const data={shop:'Side B',products:[{id:1,...sample}]}
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(String(url),'https://partner.example/api/products')
    assert.equal(new Headers(options.headers).has('Authorization'),false)
    return Response.json(data)
  })
  const send=fixture()
  assert.deepEqual(await (await send('partner')).json(),data)
  assert.equal((await (await send('products')).json()).shop,'Side A')
  assert.equal(fetch.mock.callCount(),1)
})
test('bad responses, network errors and timeouts leave local reads and writes available',async t=>{
  const send=fixture()
  t.mock.method(globalThis,'fetch')
  for (const behavior of [
    async()=>new Response('down',{status:503}),
    async()=>new Response('broken'),
    async()=>Response.json({shop:'Side B',products:[{}]}),
    async()=>Response.json({shop:'Side A',products:[]}),
    async()=>{throw Error('offline')},
    (url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('timeout'))))
  ]) {
    fetch.mock.mockImplementation(behavior)
    assert.equal((await send('partner')).status,503)
    assert.equal((await send('products')).status,200)
    assert.equal((await send('products','POST',sample)).status,201)
  }
})
