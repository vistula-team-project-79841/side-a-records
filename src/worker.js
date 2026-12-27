// The database binding is private to this Worker. Partner reads only use HTTP.
const shop = 'Side A'
const supplier = 'Side B'
const collection = '/api/products'
const fields = 'id, title, artist, genre, priceCents, stock, cover'
const json = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
})
const error = (message, status) => json({error: message}, status)
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max

function product(value) {
  if (!value || typeof value !== 'object') return null
  const {title, artist, genre, priceCents, stock, cover} = value
  const validText = (s, max) => typeof s === 'string' && s.trim() && s.length <= max
  if (!validText(title, 80) || !validText(artist, 80) || !validText(genre, 32) ||
      !integer(priceCents, 1, 9999999) || !integer(stock, 0, 9999) || !integer(cover, 1, 8)) return null
  return {title: title.trim(), artist: artist.trim(), genre: genre.trim(), priceCents, stock, cover}
}

async function external(env) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 3000)
  try {
    const url = new URL(collection, env.PARTNER_URL)
    const response = await fetch(url, {
      signal: controller.signal, redirect: 'manual', headers: {'User-Agent': 'Side-A-Records/1.0', Accept: 'application/json'}
    })
    if (!response.ok) throw new Error('Supplier HTTP error')
    const data = await response.json()
    if (data.shop !== supplier || !Array.isArray(data.products)) throw new Error('Unexpected shop')
    const products = data.products.map(row => {
      const item = product(row)
      if (!item || !integer(row.id, 1, Number.MAX_SAFE_INTEGER)) throw new Error('Invalid item')
      return {id: row.id, ...item}
    })
    return json({shop: supplier, products})
  } catch {
    return json({shop: supplier, error: 'Partner catalog unavailable'}, 503)
  } finally {
    clearTimeout(timer)
  }
}

async function route(request, env) {
  const {pathname} = new URL(request.url)
  const {method} = request
  if (pathname === '/api/partner') {
    return method === 'GET' ? external(env) : error('Read only', 405)
  }
  const match = pathname.match(/^\/api\/products(?:\/([1-9]\d*))?$/)
  if (!match) return error('Route not found', 404)
  const id = match[1] ? Number(match[1]) : null
  if (id && !Number.isSafeInteger(id)) return error('Invalid id', 400)
  const sql = query => env.DB.prepare(query)
  const missing = () => error('Record not found', 404)
  if (method === 'GET') {
    if (id) {
      const row = await sql(`SELECT ${fields} FROM products WHERE id=?`).bind(id).first()
      return row ? json(row) : missing()
    }
    const {results} = await sql(`SELECT ${fields} FROM products ORDER BY id`).all()
    return json({shop, products: results})
  }
  if (!(id ? ['PUT','DELETE'] : ['POST']).includes(method)) return error('Method not allowed', 405)
  // LOCAL_DEMO is injected only by the loopback development command.
  if (env.LOCAL_DEMO !== 'yes' && (!env.EDITOR_KEY ||
      request.headers.get('Authorization') !== 'Bearer ' + env.EDITOR_KEY)) {
    return error('Editor key required', 401)
  }
  if (method === 'DELETE') {
    const result = await sql('DELETE FROM products WHERE id=?').bind(id).run()
    return result.meta.changes ? new Response(null, {status:204}) : missing()
  }
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return error('Use application/json', 415)
  }
  const item = product(await request.json().catch(() => null))
  if (!item) return error('Check the title, artist, genre, price, stock and cover.', 400)
  const args = [item.title,item.artist,item.genre,item.priceCents,item.stock,item.cover]
  if (id) {
    const row = await sql(`UPDATE products SET title=?,artist=?,genre=?,priceCents=?,stock=?,cover=?
      WHERE id=? RETURNING ${fields}`).bind(...args,id).first()
    return row ? json(row) : missing()
  }
  const row = await sql(`INSERT INTO products(title,artist,genre,priceCents,stock,cover)
    VALUES(?,?,?,?,?,?) RETURNING ${fields}`).bind(...args).first()
  return json(row, 201, {Location: collection + '/' + row.id})
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url)
      if (url.protocol === 'http:' && env.LOCAL_DEMO !== 'yes') {
        url.protocol = 'https:'
        return Response.redirect(url.href, 308)
      }
      if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
      return await route(request, env)
    }
    catch (e) {
      console.error(e.message)
      return error('Catalog temporarily unavailable', 500)
    }
  }
}
