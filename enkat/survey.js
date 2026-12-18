import { questions } from './questions.js?v=short4'
import { checklist, checklistDraft } from './checklist.js?v=3'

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
        $('#checklist-privacy').textContent = 'Du kan använda checklistan utan att ange en mejladress. När du beställer checklistan på mejl samtycker du till att vi skickar den via Resend. Resend behandlar din adress och checklistan och sparar mejluppgifterna i 30 dagar. Dina enkätsvar skickas inte till Resend. Vi sparar ingen mejladress för checklistan i enkätdatabasen. För att begränsa upprepade utskick använder vi tillfälliga koder som byts varje timme.'
      }
      if (!automaticChecklist) {
        $('#mail-info').textContent = 'Få en påminnelse när Dealett öppnar. Du kan skicka checklistan till dig själv via din mejlapp.'
        $('#mail .primary span').textContent = 'Ja, påminn mig'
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
      if (q.multiple) return updateMultiple()
      answers[q.id] = option
      if (mode !== 'offline') error.textContent = ''
      if (current === 0 && mode === 'live') begin()
    })
    if (!q.multiple && current < questions.length - 1) {
      label.addEventListener('click', async event => {
        if (!event.detail || !matchMedia('(max-width: 700px), (max-width: 990px) and (pointer: coarse)').matches) return
        await initialSetup
        requestAnimationFrame(() => {
          if (input.isConnected && input.checked && !advance.disabled && mode !== 'offline') form.requestSubmit()
        })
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
    field.oninput = updateMultiple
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

function renderChecklist() {
  const rows = checklist.map(({ title, question }) => {
    const row = element('li')
    row.append(element('strong', title), question)
    return row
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
const mailField = $('#mail-email')
const mailStatus = $('#mail-status')
const mailButton = $('#mail button[type=submit]')
let checklistSent = false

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
    mailStatus.textContent = 'Testet är klart. Ingen adress har sparats och inget mejl har skickats.'
    return
  }
  if (mode !== 'live') return
  const email = mailField.value.trim()
  const data = { id, email, adult: $('#mail-adult').checked, consent: true }
  const controls = [...mail.elements]
  controls.forEach(control => { control.disabled = true })
  mailStatus.textContent = 'Skickar…'
  const [launch, delivery] = await Promise.allSettled([
    request('launch', data),
    automaticChecklist && !checklistSent ? request('checklist', data) : null
  ])
  controls.forEach(control => { control.disabled = false })
  if (automaticChecklist && delivery.status === 'fulfilled') checklistSent = true

  if (launch.status === 'rejected') {
    if (checklistSent) {
      mailField.readOnly = true
      domains.hidden = true
      $('#mail .primary span').textContent = 'Försök igen med påminnelsen'
      mailStatus.textContent = 'Checklistan är skickad. Vi kunde inte bekräfta påminnelsen. Försök igen.'
    } else {
      mailStatus.textContent = launch.reason.message === 'invalid'
        ? 'Kontrollera din mejladress och försök igen.'
        : 'Vi kunde inte bekräfta din anmälan. Försök igen senare.'
      mailField.focus()
    }
    return
  }

  mail.reset()
  mail.hidden = true
  if (checklistSent) {
    mailStatus.textContent = 'Checklistan är på väg till din inkorg! Vi mejlar dig igen när Dealett öppnar.'
  } else {
    mailStatus.textContent = 'Vi mejlar dig när Dealett öppnar. ' +
      (automaticChecklist ? 'Vi kunde inte bekräfta utskicket av checklistan. ' : '') +
      'Du kan skicka den till dig själv via din mejlapp.'
    const draft = $('#mail-draft')
    draft.href = checklistDraft(email)
    draft.hidden = false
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
