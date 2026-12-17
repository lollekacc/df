import { questions } from './questions.js'

const $ = selector => document.querySelector(selector)
const form = $('form')
const start = $('#start')
const back = $('#back')
const next = $('#next')
const test = $('#test-info')
const error = $('#error')
const answers = {}
const source = trafficSource()
let id
let current = -1
let highest = -1
let busy = false
let mode = 'checking'

function trafficSource() {
  const tag = new URLSearchParams(location.search).get('utm_source')?.trim().toLowerCase()
  if (tag) {
    if (['google','facebook','instagram','linkedin','tiktok','email','qr','direct'].includes(tag)) return tag
    return 'other'
  }
  if (!document.referrer) return 'direct'
  const host = new URL(document.referrer).hostname
  if (host === location.hostname) return 'direct'
  for (const site of ['google','facebook','instagram','linkedin','tiktok']) {
    if ([site + '.com', site + '.se'].some(name => host === name || host.endsWith('.' + name))) return site
  }
  return 'other'
}

async function request(path, data) {
  const response = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    cache: 'no-store',
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data && JSON.stringify(data),
    signal: AbortSignal.timeout(10000)
  })
  const result = await response.json()
  if (!response.ok || !result.ok) throw new Error(result.error || 'network')
  return result
}

async function configure() {
  start.disabled = true
  $('#contact').textContent = 'Kontrollerar enkätens tillgänglighet…'
  $('#entry-error').textContent = ''
  try {
    const { controller, contact, preview } = await request('health')
    if (preview) {
      mode = 'preview'
      test.hidden = false
      $('#test-flag').hidden = false
      $('#contact').textContent = 'Det här är ett test. Inga svar eller enkätsteg skickas till Dealett. Informationen nedan gäller när enkäten öppnas för svar.'
    } else {
      if (!controller) throw new Error('incomplete')
      $('#contact').textContent = controller + ' är personuppgiftsansvarig för enkäten.' +
        (contact ? ' Du når oss på ' + contact + '.' : '')
      mode = 'live'
    }
  } catch {
    mode = 'offline'
    start.firstChild.textContent = 'Försök igen '
    $('#contact').textContent = 'Enkäten är inte tillgänglig just nu.'
    $('#entry-error').textContent = 'Kunde inte ansluta till enkäten. Kontrollera din uppkoppling och försök igen.'
  }
  if (mode !== 'offline') start.firstChild.textContent = 'Starta enkäten '
  start.disabled = false
}

function send(event, step) {
  return request('survey', {
    id, event, source, step, website: form.elements.website.value,
    answers: event === 'submit' ? answers : undefined
  })
}

function show(selector) {
  for (const section of document.querySelectorAll('main > section')) {
    section.hidden = !section.matches(selector)
  }
  const heading = $(selector + ' h1')
  heading.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

function choices(q) {
  const group = element('div', '', 'answers')
  group.setAttribute('role', 'radiogroup')
  group.setAttribute('aria-labelledby', 'title')
  group.setAttribute('aria-required', 'true')
  group.setAttribute('aria-describedby', q.hint ? 'hint error' : 'error')
  for (const option of q.options) {
    const label = element('label')
    const input = element('input')
    input.type = 'radio'
    input.name = q.id
    input.value = option
    input.required = true
    input.checked = answers[q.id] === option
    input.addEventListener('change', () => {
      answers[q.id] = option
      error.textContent = ''
    })
    label.append(input, option)
    group.append(label)
  }
  return group
}

function textAnswer(q) {
  const field = element('div')
  const input = element('textarea')
  input.name = q.id
  input.maxLength = q.maxLength
  input.required = !q.optional
  input.placeholder = q.optional ? 'Dina tankar (frivilligt)' : 'Skriv en eller flera operatörer'
  input.value = answers[q.id] || ''
  input.rows = q.optional ? 5 : 3
  input.setAttribute('aria-labelledby', 'title')
  input.setAttribute('aria-describedby', 'hint limit error')
  const limit = element('p', '', 'limit')
  limit.id = 'limit'
  const suggestions = element('div', '', 'suggestions')
  field.append(input, limit, suggestions)
  for (const suggestion of q.suggestions || []) {
    const shortcut = element('button', suggestion)
    shortcut.type = 'button'
    shortcut.onclick = () => {
      input.value = input.value === suggestion ? '' : suggestion
      update()
    }
    suggestions.append(shortcut)
  }
  function update() {
    answers[q.id] = input.value
    error.textContent = ''
    limit.textContent = input.value.length + ' / ' + q.maxLength
    for (const button of suggestions.children) {
      button.setAttribute('aria-pressed', String(button.textContent === input.value.trim()))
    }
  }
  input.addEventListener('input', update)
  update()
  return field
}

function render(index) {
  const returning = index < current
  current = index
  error.textContent = ''
  if (index < 0) {
    show('#intro')
    start.firstChild.textContent = 'Fortsätt enkäten '
    return
  }
  const q = questions[index]
  const panel = element('div')
  panel.id = 'question'
  if (returning) panel.className = 'returning'
  const title = element('h1', q.title)
  title.id = 'title'
  title.tabIndex = -1
  title.setAttribute('aria-describedby', 'counter')
  panel.append(title)
  if (q.hint) {
    const hint = element('p', q.hint, 'hint')
    hint.id = 'hint'
    panel.append(hint)
  }
  panel.append(q.options ? choices(q) : textAnswer(q))
  $('#question').replaceWith(panel)
  $('#counter').textContent = 'Fråga ' + (index + 1) + ' av ' + questions.length
  const progress = $('#progress')
  progress.max = questions.length
  progress.value = index + 1
  progress.parentElement.style.setProperty('--fraction', progress.position)
  next.textContent = index < questions.length - 1 ? 'Nästa' : mode === 'preview' ? 'Avsluta testet' : 'Skicka mina svar'
  show('#survey')
  if (index > highest) {
    highest = index
    if (index > 0 && mode === 'live') send('step', index + 1).catch(() => {})
  }
}

function failure(reason) {
  if (reason.message === 'rate_limit') return 'För många försök just nu. Vänta en stund och försök igen.'
  if (reason.message === 'conflict') return 'Ett svar har redan registrerats. Det går inte att ändra det i efterhand.'
  return 'Vi kunde inte bekräfta att det gick fram. Kontrollera anslutningen och försök igen.'
}

start.onclick = async () => {
  if (mode === 'offline') return configure()
  if (mode === 'live' && highest === -1) {
    start.disabled = true
    $('#entry-error').textContent = ''
    start.firstChild.textContent = 'Startar… '
    try {
      id ||= crypto.randomUUID()
      await send('start', 1)
    } catch (reason) {
      $('#entry-error').textContent = failure(reason)
      return
    } finally {
      start.firstChild.textContent = 'Starta enkäten '
      start.disabled = false
    }
  }
  render(0)
}

back.onclick = () => render(current - 1)
form.onsubmit = async event => {
  event.preventDefault()
  if (busy) return
  const q = questions[current]
  if (!q.optional && !answers[q.id]?.trim()) {
    error.textContent = q.options ? 'Välj ett alternativ för att fortsätta.' : 'Skriv ett svar eller välj ett av alternativen.'
    $('#question input, #question textarea').focus()
    return
  }
  if (current < questions.length - 1) return render(current + 1)
  if (mode === 'preview') {
    $('.test-end').hidden = false
  } else {
    busy = true
    const controls = [...form.elements]
    controls.forEach(control => { control.disabled = true })
    next.textContent = 'Skickar…'
    error.textContent = ''
    try {
      await send('submit', questions.length)
    } catch (reason) {
      controls.forEach(control => { control.disabled = false })
      next.textContent = 'Skicka mina svar'
      error.textContent = failure(reason)
      busy = false
      return
    }
  }
  $('#question').replaceChildren()
  for (const key of Object.keys(answers)) delete answers[key]
  show('#done')
}

for (const opener of document.querySelectorAll('[data-dialog]')) {
  const dialog = document.getElementById(opener.dataset.dialog)
  opener.onclick = () => dialog.showModal()
  dialog.querySelector('.close').onclick = () => dialog.close()
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return
    const box = dialog.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close()
  })
}

const art = $('.art')
const motion = $('.motion')
const pointerMotion = matchMedia('(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)')

function resetDepth() {
  art.style.removeProperty('--dx')
  art.style.removeProperty('--dy')
}

motion.onclick = () => {
  const paused = art.classList.toggle('paused')
  motion.setAttribute('aria-label', paused ? 'Spela animationen' : 'Pausa animationen')
  resetDepth()
}
art.addEventListener('pointermove', event => {
  if (!pointerMotion.matches || art.classList.contains('paused') || event.pointerType !== 'mouse') return
  const box = art.getBoundingClientRect()
  art.style.setProperty('--dx', ((event.clientX - box.left) / box.width - .5) * 10 + 'px')
  art.style.setProperty('--dy', ((event.clientY - box.top) / box.height - .5) * 8 + 'px')
})
art.addEventListener('pointerleave', resetDepth)

configure()
