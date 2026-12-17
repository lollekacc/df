import { questions } from '/questions.js'

const $ = selector => document.querySelector(selector)
const sources = {
  '': 'Alla källor', direct: 'Direkt / okänd', google: 'Google', facebook: 'Facebook',
  instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok', email: 'E-post', qr: 'QR-kod', other: 'Övrigt'
}
const stages = {
  difficulty: 'Jämförelse', operators: 'Operatörer', intent: 'Använda Dealett',
  switch: 'Operatörsbyte', channel: 'Köpkanal', gift: 'Presentkort', feedback: 'Synpunkter'
}
const brands = ['Telia', 'Tele2', 'Telenor', 'Tre', 'Comviq', 'Halebop', 'Hallon', 'Vimla', 'Fello',
  'Chilimobil', 'Bredband2', 'Lycamobile', 'Katshing', 'Fibio', 'Sappa']
const count = n => n.toLocaleString('sv-SE')
const percent = (n, base) => base ? (100 * n / base).toFixed(1).replace('.', ',') : ''
const share = (n, base) => base ? percent(n, base) + ' %' : '–'

function element(tag, value = '', className = '') {
  const node = document.createElement(tag)
  node.textContent = value
  node.className = className
  return node
}

function mentions(rows, suggestions) {
  const counts = new Map([...brands, ...suggestions, 'Övriga svar'].map(name => [name, 0]))
  for (const { value, count } of rows) {
    const text = value.toLocaleLowerCase('sv-SE').trim().replace(/[.!?]+$/, '')
    const words = text.replace(/\btele\s+2\b/g, 'tele2').split(/[^\p{L}\p{N}]+/u)
    const matched = brands.filter(brand => words.includes(brand.toLowerCase()))
    if (text === '3') matched.push('Tre')
    if (!matched.length) matched.push(suggestions.find(s => s.toLowerCase() === text) || 'Övriga svar')
    for (const name of matched) counts.set(name, counts.get(name) + count)
  }
  return [...counts].filter(([, n]) => n).sort((a, b) => b[1] - a[1])
}

function chart(title, rows, base, note) {
  const box = element('section', '', 'panel')
  box.append(element('h3', title), element('p', note))
  const list = element('dl')
  for (const [label, n] of rows) {
    const line = element('div', '', 'line')
    const values = element('dd')
    const bar = element('progress')
    bar.max = base || 1
    bar.value = n
    bar.setAttribute('aria-hidden', 'true')
    values.append(bar, element('span', count(n)), element('strong', share(n, base)))
    line.append(element('dt', label), values)
    list.append(line)
  }
  box.append(list)
  return box
}

function trafficTable(sourcesData) {
  const box = element('section', '', 'panel')
  box.append(element('h3', 'Trafikkällor'), element('p', 'Andel inskickade av alla starter per källa.'))
  const table = element('table')
  const heading = table.createTHead().insertRow()
  for (const label of ['Källa', 'Starter', 'Inskickade', 'Andel', 'I analys']) {
    heading.append(element('th', label))
  }
  const body = table.createTBody()
  for (const { source, started, completed, valid } of sourcesData) {
    const row = body.insertRow()
    row.append(element('th', sources[source] ?? sources.other))
    for (const value of [count(started), count(completed), share(completed, started), count(valid)]) {
      row.append(element('td', value))
    }
  }
  box.append(table)
  return box
}

function privateText(title, entries) {
  const details = element('details', '', 'panel')
  const list = element('ul')
  const more = element('button', 'Visa fler')
  let index = 0
  function next() {
    for (const value of entries.slice(index, index + 25)) list.append(element('li', value))
    index += 25
    more.hidden = index >= entries.length
  }
  more.onclick = next
  details.append(element('summary', title), list, more)
  next()
  return details
}

function render(data, source) {
  const { started, completed, valid, flagged, steps, answers, feedback, feedbackCount, quality } = data
  const filter = [data.from, data.to, sources[source]]
  $('#subtitle').textContent = data.from + ' – ' + data.to + ' (UTC) · ' + sources[source]
  const csv = [['Startdatum UTC', 'Slutdatum UTC', 'Urval', 'Mått', 'Kategori', 'Antal', 'Bas', 'Andel (%)']]
  function add(metric, label, n, base) {
    csv.push([...filter, metric, label, n, base, percent(n, base)])
  }
  const report = $('#report')
  const summary = element('dl', '', 'metrics')
  for (const [label, value] of [
    ['Startade enkäter', count(started)], ['Inskickade', count(completed)],
    ['Slutförandegrad', share(completed, started)], ['Flaggade', count(flagged)], ['Ingår i analysen', count(valid)]
  ]) {
    const metric = element('div')
    metric.append(element('dt', label), element('dd', value))
    summary.append(metric)
  }
  report.replaceChildren(summary)
  if (!started) {
    report.append(element('p', 'Inga enkäter startades under den valda perioden för den här källan.', 'panel'))
    return
  }
  const method = [
    'Frivillig webbenkät med självrekryterade deltagare. Resultaten är inte representativa för alla mobilkunder. Intresse för att jämföra och viljan att köpa mäts var för sig. Inga köp har observerats.',
    'Urvalet följer startdatum i UTC. Slutförandegraden inkluderar samtliga inskickade svar, även flaggade. Samma person kan ha startat flera enkäter.',
    'Ur analysen utesluts svar som tog mindre än ' + questions.length + ' sekunder totalt eller saknade registrerad start (' + count(quality.fast) +
      ') och svar där operatörsfältet saknar bokstäver och siffror eller består av samma tecken minst fem gånger i rad (' +
      count(quality.operators) + '). Kriterierna kan överlappa.'
  ]
  add('Översikt', 'Startade', started, started)
  add('Översikt', 'Inskickade', completed, started)
  add('Översikt', 'Flaggade', flagged, completed)
  add('Översikt', 'Ingår i analysen', valid, completed)
  const funnel = questions.map((q, i) => [stages[q.id], steps[i]])
  funnel.push(['Inskickat', completed])
  for (const [stage, n] of funnel) add('Nådde steget', stage, n, started)
  for (const row of data.sources) {
    const label = sources[row.source] ?? sources.other
    add('Inskickat per källa', label, row.completed, row.started)
    add('I analys per källa', label, row.valid, row.completed)
  }
  const overview = element('div', '', 'grid')
  overview.append(chart('Deltagande per steg', funnel, started, 'Antal och andel av alla starter som nådde varje steg.'), trafficTable(data.sources))
  const approach = element('section', '', 'method')
  approach.append(element('h2', 'Urval och metod'), ...method.map(text => element('p', text)))
  report.append(overview, approach)
  for (const text of method) add('Metod', text, '', '')
  if (valid) {
    const results = element('div', '', 'grid results')
    report.append(element('h2', 'Svarsfördelning', 'results-title'), results)
    for (const [i, q] of questions.entries()) {
      if (q.id === 'feedback') {
        const row = ['Lämnade en synpunkt', feedbackCount]
        add(q.title, ...row, valid)
        results.append(chart((i + 1) + '. ' + q.title, [row], valid,
          'Frivillig fråga. Bas ' + count(valid) + ' svar.'))
        continue
      }
      const operators = q.id === 'operators'
      const rows = operators ? mentions(answers[q.id], q.suggestions) :
        q.options.map(option => [option, answers[q.id].find(entry => entry.value === option)?.count ?? 0])
      const context = operators ?
        'En träff per namn och svar. Flera namn kan förekomma, även i nekande svar. Stavningsvarianter kan missas.' :
        q.hint || ''
      const subtitle = 'Bas ' + count(valid) + ' svar. ' + context
      const distribution = chart((i + 1) + '. ' + q.title, rows, valid, subtitle)
      if (q.id === 'switch') distribution.classList.add('new-page')
      results.append(distribution)
      for (const [label, n] of rows) add(q.title + ' ' + context, label, n, valid)
    }
    const names = 'Namn som räknas vid helordsträff är ' + brands.join(', ') +
      '. Även ”Tele 2” och det enskilda svaret ”3” räknas. Svar utan träff eller förvalt alternativ grupperas som ”Övriga svar”.'
    report.append(element('p', names))
    add('Metod', names, '', '')
    const responses = $('#responses')
    responses.replaceChildren(privateText('Operatörer · Exakta formuleringar (' + count(answers.operators.length) + ')',
      answers.operators.map(row => count(row.count) + ' × ' + row.value)))
    if (feedbackCount) {
      responses.append(privateText('Synpunkter · Visar de ' + count(feedback.length) +
        ' senaste av ' + count(feedbackCount), feedback))
    }
    $('#private').hidden = false
  } else {
    report.append(element('p', completed ? 'Alla inskickade svar i urvalet har flaggats.' : 'Inga svar har skickats in i det här urvalet.'))
  }
  $('#csv').onclick = () => download(csv, data.from, data.to)
}

function download(rows, from, to) {
  const escape = value => '"' + String(value).replace(/^\s*[=+@-]/, match => "'" + match).replaceAll('"', '""') + '"'
  const csv = rows.map(row => row.map(escape).join(';')).join('\r\n')
  const link = element('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  link.download = 'dealett-' + from + '-' + to + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const login = $('#login')
const dashboard = $('#dashboard')
const filters = $('#filters')
const status = $('#status')
let token = ''
let activeRequest
let expiry

for (const [value, label] of Object.entries(sources)) {
  filters.elements.source.add(new Option(label, value))
}

function clearReport() {
  $('#private').hidden = true
  $('#responses').replaceChildren()
  $('#report').replaceChildren()
  $('#subtitle').textContent = ''
  $('#csv').onclick = null
  $('#csv').disabled = true
  $('#print').disabled = true
}

function lock(message = '') {
  token = ''
  clearTimeout(expiry)
  activeRequest?.abort()
  activeRequest = null
  clearReport()
  filters.reset()
  dashboard.hidden = $('#logout').hidden = true
  login.hidden = false
  login.reset()
  login.querySelector('button').disabled = false
  filters.querySelector('button').disabled = false
  status.textContent = message
  $('#key').focus()
}

async function load(params) {
  const request = new AbortController()
  activeRequest = request
  const timeout = setTimeout(() => request.abort(), 20000)
  const button = (token ? filters : login).querySelector('button')
  button.disabled = true
  clearReport()
  status.textContent = 'Hämtar rapporten…'
  const secret = token || $('#key').value.trim()
  $('#key').value = ''
  try {
    const result = await fetch('/api/report?' + params, {
      headers: { Authorization: 'Bearer ' + secret },
      cache: 'no-store', redirect: 'error', signal: request.signal
    })
    if (activeRequest !== request) return
    if (result.status === 401) return lock('Nyckeln stämmer inte. Försök igen.')
    if (result.status === 400) {
      status.textContent = 'Kontrollera att startdatumet inte ligger efter slutdatumet.'
      return
    }
    if (result.status === 503) {
      status.textContent = 'Rapporten är inte tillgänglig. Kontrollera D1-databasen, administratörsnyckeln och kontaktuppgifterna för integritetsfrågor innan insamlingen startar.'
      return
    }
    if (!result.ok) throw new Error()
    const data = await result.json()
    const ready = await fetch('/api/health', { cache: 'no-store', signal: request.signal })
      .then(response => response.ok && response.json()).catch(() => null)
    if (activeRequest !== request) return
    const source = params.get('source') || ''
    render(data, source)
    token = secret
    clearTimeout(expiry)
    expiry = setTimeout(() => lock('Logga in igen för att se rapporten.'), 15 * 60 * 1000)
    filters.elements.from.value = data.from
    filters.elements.to.value = data.to
    filters.elements.source.value = source
    dashboard.hidden = $('#logout').hidden = false
    login.hidden = true
    $('#csv').disabled = $('#print').disabled = !data.started
    status.textContent = ready?.ok && !ready.preview ? '' :
      'Det går inte att verifiera insamlingen. Kontrollera D1, PRIVACY_CONTACT och PRIVACY_CONTROLLER innan enkäten öppnas.'
    $('h1[tabindex]').focus()
  } catch {
    if (activeRequest !== request) return
    clearReport()
    status.textContent = 'Rapporten kunde inte hämtas. Försök igen om en stund.'
  } finally {
    clearTimeout(timeout)
    if (activeRequest === request) {
      activeRequest = null
      button.disabled = false
    }
  }
}

login.onsubmit = event => {
  event.preventDefault()
  load(new URLSearchParams())
}
filters.onsubmit = event => {
  event.preventDefault()
  const params = new URLSearchParams(new FormData(filters))
  if (!params.get('source')) params.delete('source')
  load(params)
}
$('#logout').onclick = () => lock()
$('#print').onclick = () => window.print()
window.addEventListener('pagehide', () => lock())
