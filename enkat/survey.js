import { questions } from './questions.js?v=short4'

const $ = selector => document.querySelector(selector)
const form = $('form')
const advance = $('.controls .primary')
const back = $('#back')
const next = $('#next')
const error = $('#error')
const mobile = matchMedia('(max-width: 700px), (max-width: 990px) and (pointer: coarse)')
let advanceTimer

function positionControls() {
  clearTimeout(advanceTimer)
  const target = mobile.matches ? $('.step-bar') : $('.controls')
  target.prepend(back)
  form.classList.toggle('tap-through', mobile.matches)
  const field = $('#question textarea')
  if (field) field.enterKeyHint = mobile.matches ? 'done' : ''
}

mobile.addEventListener('change', positionControls)
positionControls()

const answers = {}
const source = trafficSource()
let id
let starting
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
  mode = 'checking'
  advance.disabled = true
  next.textContent = 'Nästa'
  $('#contact').textContent = 'Kontrollerar enkätens tillgänglighet…'
  error.textContent = ''
  try {
    const { controller, contact, preview, checklistEmail } = await request('health')
    if (preview) {
      mode = 'preview'
      $('#test-flag').hidden = false
      $('#contact').textContent = 'Det här är ett test. Inga svar eller enkätsteg skickas till Dealett. Informationen nedan gäller när enkäten öppnas för svar.'
    } else {
      if (!controller) throw new Error('incomplete')
      $('#contact').textContent = controller + ' är personuppgiftsansvarig för enkäten.' +
        (contact ? ' Du når oss på ' + contact + '.' : '')
      if (!checklistEmail) {
        mail.hidden = true
        mailStatus.textContent = 'E-posttjänsten är tillfälligt otillgänglig.'
      }
      mode = 'live'
    }
  } catch {
    mode = 'offline'
    next.textContent = 'Försök igen'
    $('#contact').textContent = 'Enkäten är inte tillgänglig just nu.'
    error.textContent = 'Kunde inte ansluta till enkäten. Kontrollera din uppkoppling och försök igen.'
  }
  advance.disabled = false
  if (mode === 'live' && answers[questions[0].id]) begin()
}

function send(event, step) {
  return request('short', {
    id, event, source, step, website: form.elements.website.value,
    answers: event === 'submit' ? answers : undefined
  })
}

function show(selector, heading = $(selector + ' h1')) {
  for (const section of document.querySelectorAll('main > section')) {
    section.hidden = !section.matches(selector)
  }
  if (heading) {
    heading.focus({ preventScroll: true })
    const panel = $(selector).getBoundingClientRect()
    const top = panel.top + window.scrollY
    window.scrollTo(0, top + panel.height > window.innerHeight + 10 ? Math.max(0, top - 12) : 0)
  }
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
  function scheduleAdvance() {
    clearTimeout(advanceTimer)
    if (!mobile.matches || !answers[q.id]?.length || document.activeElement === field) return
    advanceTimer = setTimeout(() => {
      if (group.isConnected && mobile.matches && !document.querySelector('dialog[open]')) form.requestSubmit()
    }, 1600)
  }

  function updateMultiple() {
    answers[q.id] = Array.from(group.querySelectorAll('input:checked'), input => input.value)
    if (field?.value.trim()) {
      answers[q.id].push(q.writeIn)
      answers.feedback = field.value.trim()
    } else {
      delete answers.feedback
    }
    error.textContent = ''
  }

  for (const option of q.options) {
    if (option === q.writeIn || option === q.exclusive) continue
    const label = element('label')
    const input = element('input')
    input.type = q.multiple ? 'checkbox' : 'radio'
    input.name = q.id
    input.value = option
    input.required = !q.multiple
    input.checked = q.multiple ? answers[q.id]?.includes(option) : answers[q.id] === option
    input.addEventListener('change', () => {
      if (q.multiple) {
        updateMultiple()
        scheduleAdvance()
        return
      }
      answers[q.id] = option
      if (mode !== 'offline') error.textContent = ''
      if (current === 0 && mode === 'live') begin()
    })
    if (!q.multiple) {
      input.addEventListener('click', async () => {
        if (!mobile.matches) return
        await initialSetup
        clearTimeout(advanceTimer)
        advanceTimer = setTimeout(() => {
          if (mobile.matches && input.isConnected && input.checked && mode !== 'offline' &&
              !document.querySelector('dialog[open]')) form.requestSubmit()
        }, 160)
      })
      input.addEventListener('keydown', event => {
        if (mobile.matches && event.key.startsWith('Arrow')) {
          event.preventDefault()
          const radios = [...group.querySelectorAll('input')]
          const step = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1
          radios[(radios.indexOf(input) + step + radios.length) % radios.length].focus()
        }
      })
    }
    label.append(input, option)
    group.append(label)
  }
  if (field) {
    const label = element('label', q.writeIn, 'write-in')
    field.rows = 2
    field.maxLength = 200
    field.placeholder = 'Skriv en eller flera operatörer'
    field.value = answers.feedback || ''
    if (mobile.matches) field.enterKeyHint = 'done'
    field.oninput = updateMultiple
    field.onfocus = () => clearTimeout(advanceTimer)
    field.onblur = scheduleAdvance
    field.onkeydown = event => {
      if (mobile.matches && event.key === 'Enter' && !event.isComposing && !event.shiftKey) {
        event.preventDefault()
        field.blur()
      }
    }
    label.append(field)
    group.append(label)
  }
  return group
}

function typeIntroduction() {
  if (!CSS.highlights || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return
  const paragraph = $('#idea p')
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT)
  const letters = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let i = 0; i < node.length; i++) letters.push([node, i])
  }
  const pending = document.createRange()
  pending.selectNodeContents(paragraph)
  CSS.highlights.set('idea-pending', new Highlight(pending))
  const start = performance.now()
  function type() {
    const letter = letters[Math.floor((performance.now() - start) / 11)]
    if (!letter || current !== 1) {
      CSS.highlights.delete('idea-pending')
      return
    }
    const [node, offset] = letter
    pending.setStart(node, offset)
    requestAnimationFrame(type)
  }
  type()
}

function render(index) {
  const initial = current === -1
  const returning = index < current
  current = index
  error.textContent = ''
  for (const paragraph of document.querySelectorAll('#intro .copy p + p')) paragraph.hidden = index !== 0
  $('#idea').hidden = index !== 1
  $('#about-dealett').hidden = index < 1
  back.hidden = index === 0
  const q = questions[index]
  const panel = element('div')
  panel.id = 'question'
  if (returning) panel.className = 'returning'
  const title = element('h1', q.title)
  title.id = 'title'
  title.tabIndex = -1
  title.setAttribute('aria-describedby', 'counter')
  panel.append(title)
  if (index === questions.length - 1 && mode !== 'preview') {
    panel.append(element('p', 'När du väljer ett alternativ skickas dina svar.', 'tap-notice hint'))
  }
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
  show('#survey', initial ? null : index === 1 ? $('#idea-title') : title)
  if (index > highest) {
    if (index === 1) typeIntroduction()
    highest = index
    if (index > 0 && mode === 'live') send('step', index + 1).catch(() => {})
  }
}

function failure(reason) {
  if (reason.message === 'rate_limit') return 'För många försök just nu. Vänta en stund och försök igen.'
  if (reason.message === 'conflict') return 'Ett svar har redan registrerats. Det går inte att ändra det i efterhand.'
  return 'Vi kunde inte bekräfta att det gick fram. Kontrollera anslutningen och försök igen.'
}

function begin() {
  if (starting) return starting
  id ||= crypto.randomUUID()
  error.textContent = ''
  next.textContent = 'Nästa'
  starting = send('start', 1).catch(reason => {
    starting = null
    next.textContent = 'Försök igen'
    error.textContent = failure(reason)
    return null
  })
  return starting
}

let transitioning = false
function changeStage(update) {
  if (!document.startViewTransition || !matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    update()
    return
  }
  transitioning = true
  const transition = document.startViewTransition(update)
  transition.finished.finally(() => { transitioning = false })
}

back.onclick = () => {
  clearTimeout(advanceTimer)
  if (!transitioning && current > 0) changeStage(() => render(current - 1))
}
form.onsubmit = async event => {
  event.preventDefault()
  clearTimeout(advanceTimer)
  if (busy || transitioning || mode === 'checking') return
  if (mode === 'offline') return configure()
  const q = questions[current]
  if (!answers[q.id]?.length) {
    error.textContent = q.multiple ? 'Välj minst ett alternativ för att fortsätta.' : 'Välj ett alternativ för att fortsätta.'
    $('#question input').focus()
    return
  }
  if (current === 0 && mode === 'live') {
    busy = advance.disabled = true
    const ready = await begin()
    busy = advance.disabled = false
    if (!ready) return
  }
  if (current < questions.length - 1) return changeStage(() => render(current + 1))
  if (mode === 'live') {
    busy = true
    const controls = [...form.elements]
    controls.forEach(control => { control.disabled = true })
    next.textContent = 'Skickar…'
    error.textContent = ''
    try {
      await send('submit', questions.length)
    } catch (reason) {
      controls.forEach(control => { control.disabled = false })
      next.textContent = mobile.matches ? 'Försök igen' : 'Skicka mina svar'
      error.textContent = failure(reason)
      busy = false
      return
    }
  }
  changeStage(showCompletion)
}

function showCompletion() {
  $('#question').replaceChildren()
  for (const key of Object.keys(answers)) delete answers[key]
  if (mode === 'preview') {
    $('.test-end').hidden = false
    $('#mail-info').textContent = 'Testa med en exempeladress. Ingen e-postadress sparas och ingen e-post skickas.'
    $('#mail-email').autocomplete = 'off'
  }
  show('#done')
}

const mail = $('#mail')
const mailField = $('#mail-email')
const mailStatus = $('#mail-status')
const mailButton = $('#mail button[type=submit]')
let checklistSent = false
let launchSaved = false

const domains = $('.domains')
const shortcuts = domains.querySelectorAll('button')
mailField.oninput = () => {
  mailStatus.textContent = ''
  const [name, prefix = '', extra] = mailField.value.split('@')
  const suffix = '@' + prefix.toLowerCase()
  for (const button of shortcuts) {
    button.hidden = !button.textContent.startsWith(suffix) || button.textContent === suffix
  }
  domains.hidden = !name.trim() || extra !== undefined || !domains.querySelector('button:not([hidden])')
}
for (const button of shortcuts) {
  button.onclick = () => {
    mailField.value = mailField.value.split('@')[0].trim() + button.textContent
    domains.hidden = true
    mailField.focus()
  }
}
mail.onreset = () => { domains.hidden = true }

mail.onsubmit = async event => {
  event.preventDefault()
  if ($('#done').hidden || mail.hidden || mailButton.disabled || !mail.reportValidity()) return
  if (mode === 'preview') {
    mail.reset()
    mailStatus.textContent = 'Testet är klart. Ingen e-postadress har sparats och ingen e-post har skickats.'
    return
  }
  if (mode !== 'live') return
  const email = mailField.value.trim()
  const data = { id, email, adult: $('#mail-adult').checked, consent: true }
  const controls = [...mail.elements]
  controls.forEach(control => { control.disabled = true })
  mailStatus.textContent = 'Skickar…'
  const [launch, delivery] = await Promise.allSettled([
    launchSaved ? null : request('launch', data),
    checklistSent ? null : request('checklist', data)
  ])
  controls.forEach(control => { control.disabled = false })
  launchSaved = launch.status === 'fulfilled'
  checklistSent = delivery.status === 'fulfilled'

  if (launchSaved && checklistSent) {
    mail.reset()
    mail.hidden = true
    mailStatus.textContent = 'Checklistan är på väg till din inkorg. Du får en påminnelse via e-post när Dealett öppnar.'
  } else if (launchSaved || checklistSent) {
    mailField.readOnly = true
    domains.hidden = true
    $('#mail .primary span').textContent = launchSaved
      ? 'Försök igen med checklistan'
      : 'Försök igen med påminnelsen'
    mailStatus.textContent = launchSaved
      ? 'Du får en påminnelse via e-post när Dealett öppnar. ' + (delivery.reason.message === 'rate_limit'
        ? 'Vänta en stund innan du försöker igen med checklistan.'
        : 'Vi kunde inte bekräfta utskicket av checklistan. Försök igen.')
      : 'Checklistan är skickad. Vi kunde inte bekräfta påminnelsen. Försök igen.'
  } else {
    mailStatus.textContent = launch.reason.message === 'invalid'
      ? 'Kontrollera din e-postadress och försök igen.'
      : 'Vi kunde inte bekräfta din anmälan. Försök igen senare.'
    mailField.focus()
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
const pointerMotion = matchMedia('(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)')

function resetDepth() {
  art.style.removeProperty('--dx')
  art.style.removeProperty('--dy')
}

art.addEventListener('pointermove', event => {
  if (!pointerMotion.matches || event.pointerType !== 'mouse') return
  const box = art.getBoundingClientRect()
  art.style.setProperty('--dx', ((event.clientX - box.left) / box.width - .5) * 10 + 'px')
  art.style.setProperty('--dy', ((event.clientY - box.top) / box.height - .5) * 8 + 'px')
})
art.addEventListener('pointerleave', resetDepth)

render(0)
const initialSetup = configure()
