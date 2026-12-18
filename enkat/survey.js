import { questions } from './questions.js?v=short4'
import { checklist, checklistDraft } from './checklist.js?v=2'

const $ = selector => document.querySelector(selector)
const form = $('form')
const advance = $('.controls .primary')
const back = $('#back')
const next = $('#next')
const error = $('#error')
const answers = {}
const source = trafficSource()
let id
let starting
let current = -1
let highest = -1
let busy = false
let mode = 'checking'
let automaticChecklist = false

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
      automaticChecklist = checklistEmail === true
      if (automaticChecklist) {
        $('#checklist-info').textContent = 'Mejla mig checklistan med mina markeringar'
        $('#checklist-privacy').textContent = 'Du kan använda checklistan utan att ange en mejladress. När du beställer checklistan på mejl samtycker du till att vi skickar den via Resend. Resend behandlar din adress och checklistan med dina markeringar och sparar mejluppgifterna i 30 dagar. Dina enkätsvar skickas inte till Resend. Vi sparar ingen mejladress för checklistan i enkätdatabasen. För att begränsa upprepade utskick använder vi tillfälliga koder som byts varje timme.'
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
  function updateMultiple(changed) {
    const inputs = [...group.querySelectorAll('input')]
    if (changed.checked && changed.value === q.exclusive) {
      for (const input of inputs) input.checked = input === changed
      if (field) field.value = ''
    } else if (changed.checked || field?.value.trim()) {
      for (const input of inputs) {
        if (input.value === q.exclusive) input.checked = false
      }
    }
    answers[q.id] = inputs.filter(input => input.checked).map(input => input.value)
    if (field?.value.trim()) {
      answers[q.id].push(q.writeIn)
      answers.feedback = field.value.trim()
    } else {
      delete answers.feedback
    }
    error.textContent = ''
  }

  for (const option of q.options) {
    if (option === q.writeIn) continue
    const label = element('label')
    const input = element('input')
    input.type = q.multiple ? 'checkbox' : 'radio'
    input.name = q.id
    input.value = option
    input.required = !q.multiple
    input.checked = q.multiple ? answers[q.id]?.includes(option) : answers[q.id] === option
    input.addEventListener('change', () => {
      if (q.multiple) return updateMultiple(input)
      answers[q.id] = option
      if (mode !== 'offline') error.textContent = ''
      if (current === 0 && mode === 'live') begin()
    })
    label.append(input, option)
    group.append(label)
  }
  if (field) {
    const label = element('label', q.writeIn, 'write-in')
    field.rows = 2
    field.maxLength = 200
    field.placeholder = 'Skriv en eller flera operatörer'
    field.value = answers.feedback || ''
    field.oninput = () => updateMultiple(field)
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
  const cursor = document.createRange()
  CSS.highlights.set('idea-pending', new Highlight(pending))
  CSS.highlights.set('idea-cursor', new Highlight(cursor))
  const start = performance.now()
  function type() {
    const letter = letters[Math.floor((performance.now() - start) / 11)]
    if (!letter || current !== 1) {
      CSS.highlights.delete('idea-pending')
      CSS.highlights.delete('idea-cursor')
      return
    }
    const [node, offset] = letter
    pending.setStart(node, offset)
    cursor.setStart(node, offset)
    cursor.setEnd(node, offset + 1)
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
  if (!transitioning && current > 0) changeStage(() => render(current - 1))
}
form.onsubmit = async event => {
  event.preventDefault()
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
      next.textContent = 'Skicka mina svar'
      error.textContent = failure(reason)
      busy = false
      return
    }
  }
  changeStage(showCompletion)
}

function checklistRow({ title, question }) {
  const label = element('label')
  const checkbox = element('input')
  checkbox.type = 'checkbox'
  const text = element('span')
  text.append(element('strong', title), question)
  label.append(checkbox, text)
  return label
}

function renderChecklist() {
  const rows = checklist.map(item => {
    if (!item.items) return checklistRow(item)
    const group = element('div')
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', item.title)
    group.append(element('h3', item.title), ...item.items.map(checklistRow))
    return group
  })
  $('#checklist-items').replaceChildren(...rows)
}

function showCompletion() {
  $('#question').replaceChildren()
  for (const key of Object.keys(answers)) delete answers[key]
  renderChecklist()
  if (mode === 'preview') {
    $('.test-end').hidden = false
    $('#mail-info').textContent = 'Testa med en exempeladress. Ingen adress sparas och inget mejl skickas.'
    $('#mail-email').autocomplete = 'off'
  }
  show('#done')
}

const mail = $('#mail')
const sendChecklist = $('#send-checklist')
const notifyLaunch = $('#notify-launch')
const mailStatus = $('#mail-status')

mail.onsubmit = async event => {
  event.preventDefault()
  const button = mail.querySelector('button')
  if ($('#done').hidden || mail.hidden || button.disabled) return
  const options = [sendChecklist, notifyLaunch].filter(choice => !choice.closest('label').hidden)
  const choices = options.filter(choice => choice.checked)
  if (!choices.length) {
    mailStatus.textContent = 'Välj vad du vill få på mejl.'
    options[0].focus()
    return
  }
  if (!mail.reportValidity()) return
  if (mode === 'preview') {
    mail.reset()
    mailStatus.textContent = 'Testet är klart. Ingen adress har sparats och inget mejl har skickats.'
    return
  }
  if (mode !== 'live') return
  const email = $('#mail-email').value.trim()
  const data = { id, email, adult: $('#mail-adult').checked, consent: true }
  const boxes = [...document.querySelectorAll('#checklist-items input')]
  const checked = boxes.map(box => box.checked)
  const controls = [...mail.elements, ...boxes]
  controls.forEach(control => { control.disabled = true })
  mailStatus.textContent = 'Skickar…'
  const messages = await Promise.all(choices.map(async choice => {
    const isChecklist = choice === sendChecklist
    if (isChecklist && !automaticChecklist) {
      window.location.href = checklistDraft(email, checked)
      return 'Skicka utkastet i din mejlapp. Om den inte öppnas, kontrollera att du har valt en standardapp för mejl.'
    }
    try {
      if (isChecklist) await request('checklist', { ...data, checked })
      else await request('launch', data)
      choice.checked = false
      choice.closest('label').hidden = true
      return isChecklist ? 'Checklistan är skickad!' : 'Vi mejlar dig när Dealett öppnar.'
    } catch (reason) {
      if (reason.message === 'invalid') return 'Kontrollera din mejladress och försök igen.'
      if (!isChecklist) return 'Vi kunde inte bekräfta mejlanmälan. Försök igen senare.'
      automaticChecklist = false
      $('#checklist-info').textContent = 'Öppna checklistan med mina markeringar i min mejlapp'
      return 'Vi kunde inte bekräfta utskicket av checklistan. Välj Skicka igen för att öppna ett utkast i din mejlapp.'
    }
  }))
  controls.forEach(control => { control.disabled = false })
  mailStatus.textContent = [...new Set(messages)].join(' ')
  if (choices.some(choice => !choice.checked)) $('#mail-info').hidden = true
  if (choices.every(choice => !choice.checked)) {
    mail.reset()
    mail.hidden = true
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
configure()
