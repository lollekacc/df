import { questions } from './questions.js?v=short4'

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
  return request('short', {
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
  group.setAttribute('role', q.multiple ? 'group' : 'radiogroup')
  group.setAttribute('aria-labelledby', 'title')
  if (!q.multiple) group.setAttribute('aria-required', 'true')
  group.setAttribute('aria-describedby', q.hint ? 'hint error' : 'error')
  const field = q.writeIn && element('textarea')
  for (const option of q.options) {
    const label = element('label')
    const input = element('input')
    input.type = q.multiple ? 'checkbox' : 'radio'
    input.name = q.id
    input.value = option
    input.required = !q.multiple
    input.checked = q.multiple ? answers[q.id]?.includes(option) : answers[q.id] === option
    input.addEventListener('change', () => {
      if (q.multiple) {
        const inputs = [...group.querySelectorAll('input')]
        for (const other of inputs) {
          if (input.checked && other !== input && (option === q.exclusive || other.value === q.exclusive)) {
            other.checked = false
          }
        }
        answers[q.id] = inputs.filter(item => item.checked).map(item => item.value)
        if (field && !answers[q.id].includes(q.writeIn)) {
          field.value = ''
          delete answers.feedback
        }
      } else {
        answers[q.id] = option
      }
      error.textContent = ''
    })
    label.append(input, option)
    if (option === q.writeIn) {
      const card = element('div', '', 'write-in')
      card.setAttribute('role', 'group')
      card.setAttribute('aria-label', option)
      field.rows = 2
      field.maxLength = 200
      field.placeholder = 'Skriv en eller flera andra operatörer'
      field.setAttribute('aria-label', field.placeholder)
      field.value = answers.feedback || ''
      field.oninput = () => {
        if (field.value.trim() && !input.checked) input.click()
        if (field.value.trim()) answers.feedback = field.value
        else delete answers.feedback
      }
      card.append(label, field)
      group.append(card)
    } else {
      group.append(label)
    }
  }
  return group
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
  panel.append(choices(q))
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
  if (!answers[q.id]?.length) {
    error.textContent = q.multiple ? 'Välj minst ett alternativ för att fortsätta.' : 'Välj ett alternativ för att fortsätta.'
    $('#question input').focus()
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
  $('#launch').hidden = mode !== 'live'
  show('#done')
}

const signup = $('#launch')
signup.onsubmit = async event => {
  event.preventDefault()
  const button = signup.querySelector('button')
  if (mode !== 'live' || signup.hidden || button.disabled) return
  const field = $('#launch-email')
  const status = $('#launch-status')
  button.disabled = field.disabled = true
  status.textContent = 'Sparar…'
  try {
    await request('launch', { id, email: field.value.trim(), consent: true })
    signup.reset()
    signup.hidden = true
    status.textContent = 'Tack! Vi mejlar dig när Dealett öppnar.'
  } catch (reason) {
    status.textContent = reason.message === 'invalid' ? 'Kontrollera mejladressen och försök igen.' :
      'Dina enkätsvar är sparade. Kunde inte bekräfta mejlanmälan. Försök igen senare.'
    button.disabled = field.disabled = false
    field.focus()
  }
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
