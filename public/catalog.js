const $ = selector => document.querySelector(selector)
const icons = {
  search:'M18 18l4 4 M20 11a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  external:'M5 19 19 5M6 5h13v13', plus:'M12 4v16M4 12h16',
  refresh:'M21 3v6h-6M3 21v-6h6M3 9a9.5 9.5 0 0 1 18 0M21 15a9.5 9.5 0 0 1-18 0',
  edit:'M3 21l5-1L21 7 17 3 4 16zM14 6l4 4',close:'M5 5l14 14M5 19 19 5',
  delete:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7'
}
function drawIcon(el,name) {
  // Paths are static constants. Record data is rendered only with textContent.
  el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`
}
document.querySelectorAll('[data-icon]').forEach(el => drawIcon(el,el.dataset.icon))
const data = {local:null,partner:null}
const dialog = $('#modal'), form = $('#form'), save = $('#save')
const editKey = $('#key')
let current, method, sessionKey = '', toastTimer
function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}
function artwork(number) {
  const img = element('img')
  img.src = '/art/' + number + '.svg'
  img.alt = ''
  return img
}
for (let i=1;i<=8;i++) {
  const label = element('label'), radio = element('input')
  Object.assign(radio,{type:'radio',name:'cover',value:i,defaultChecked:i===1})
  radio.setAttribute('aria-label','Artwork '+i)
  label.append(radio,artwork(i))
  $('.choices').append(label)
}

function card(item, isLocal) {
  const article = element('article')
  const sleeve = element('div', undefined, 'sleeve')
  sleeve.append(artwork(item.cover))
  const line = element('div', undefined, 'title')
  line.append(element('h3',item.title))
  if (isLocal) {
    for (const action of ['Edit','Delete']) {
      const button = element('button',undefined,'icon '+action.toLowerCase())
      button.setAttribute('aria-label',action+' '+item.title)
      button.title = action
      drawIcon(button,action.toLowerCase())
      button.onclick = () => openForm(action==='Edit'?'PUT':'DELETE',item)
      line.append(button)
    }
  }
  const bottom = element('div',undefined,'bottom')
  bottom.append(element('strong',(item.priceCents/100).toFixed(2)+' zł'),
    element('span',item.stock ? item.stock+' in stock':'Sold out',item.stock?'stock':'empty'))
  article.append(sleeve,line,element('p',item.artist+' · '+item.genre),bottom)
  return article
}
function render(source) {
  const list = data[source], grid = $('#'+source)
  if (!list) return
  if (source==="local") $("#insight").textContent=summary(list)
  const term = $('#search').value.toLowerCase().trim(), key = $('#sort').value
  const items = list.filter(row => [row.artist,row.title,row.genre].join(' ').toLowerCase().includes(term))
  items.sort((a,b) => key==='title' ? a.title.localeCompare(b.title) :
    (key==='stock' ? -1:1)*(a[key]-b[key]))
  grid.replaceChildren(...items.map(item => card(item,source==='local')))
  if (!items.length) grid.append(element('p',term?'No matching records.':'No records yet.','message'))
}
async function load(source) {
  const local = source==='local'
  if (!local) $('#refresh').disabled = true
  try {
    const response = await fetch(local?'/api/products':'/api/partner',{cache:'no-store'})
    if (!response.ok) { await response.text(); throw Error() }
    data[source] = (await response.json()).products
    render(source)
  } catch {
    data[source] = null
    const box = element('div',local?'Our catalog is temporarily unavailable.':'Side B is unavailable. You can still manage our records.','message')
    const retry = element('button','Try again')
    retry.onclick = () => load(source)
    box.append(retry)
    $('#'+source).replaceChildren(box)
  } finally {
    if (!local) $('#refresh').disabled = false
  }
}
function openForm(verb,item) {
  current = item
  method = verb
  form.reset()
  const deleting = verb==='DELETE'
  $('#heading').textContent = deleting?'Delete record?':item?'Edit record':'Add record'
  $('#fields').hidden = $('#fields').disabled = deleting
  $('#confirm').hidden = !deleting
  $('#confirm').textContent = deleting?`Remove “${item.title}” from Side A? This cannot be undone.`:''
  if (item && !deleting) {
    for (const name of ['title','artist','genre','stock','cover']) form.elements[name].value=item[name]
    form.elements.price.value = (item.priceCents/100).toFixed(2)
  }
  $('#error').textContent=''
  save.textContent = deleting?'Delete record':item?'Save changes':'Save record'
  save.classList.toggle('danger',deleting)
  $('#keyLabel').hidden = ['127.0.0.1','localhost'].includes(location.hostname) || Boolean(sessionKey)
  dialog.showModal()
  if (!deleting) form.elements.title.focus()
  else $('#cancel').focus()
}
form.onsubmit = async event => {
  event.preventDefault()
  const fields = Object.fromEntries(new FormData(form))
  const token = editKey.value.trim() || sessionKey
  const headers = {'Content-Type':'application/json'}
  if (token) headers.Authorization = 'Bearer '+token
  const body = method==='DELETE'?undefined:JSON.stringify({
    title:fields.title,artist:fields.artist,genre:fields.genre,
    priceCents:Math.round(Number(fields.price)*100),stock:Number(fields.stock),cover:Number(fields.cover)
  })
  save.disabled=true
  try {
    const response = await fetch('/api/products'+(current?'/'+current.id:''),{method,headers,body})
    if (response.status===401) {
      sessionKey=''
      $('#keyLabel').hidden=false
      editKey.focus()
      throw Error('Enter the correct editor key for Side A.')
    }
    if (!response.ok) throw Error((await response.json()).error)
    await response.text()
    sessionKey=token
    dialog.close()
    $('#search').value=''
    render('partner')
    await load('local')
    $('#notice').textContent = method==='DELETE'?'Record deleted':'Record saved'
    clearTimeout(toastTimer)
    toastTimer=setTimeout(()=>$('#notice').textContent='',2500)
  } catch (e) { $('#error').textContent = e.message || 'Please try again.' }
  finally { save.disabled=false }
}
dialog.onclose = () => { editKey.value='' }
$('#close').onclick = $('#cancel').onclick = () => dialog.close()
$('#add').onclick = () => openForm('POST')
$('#refresh').onclick = () => load('partner')
$('#search').oninput = $('#sort').onchange = () => Object.keys(data).forEach(render)
load('local')
load('partner')
if (['127.0.0.1','localhost'].includes(location.hostname)) {
  document.querySelector('nav a:last-child').href='http://127.0.0.1:8788'
}

// Side A tracks the total retail value of all copies on the shelves.
function summary(list) {
  const count = list.reduce((sum,row) => sum + row.stock,0)
  const value = list.reduce((sum,row) => sum + row.stock * row.priceCents,0)
  return count + ' copies · ' + (value / 100).toFixed(2) + ' zł in inventory'
}
