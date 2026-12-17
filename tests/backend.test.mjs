import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { onRequest } from '../functions/api/[[path]].js'
import { questions } from '../enkat/admin/legacy-questions.js'

function fixture(base = 'https://enkat.dealett.se') {
  const sqlite = new DatabaseSync(':memory:')
  const DB = {
    prepare(sql) {
      return {
        bind(...args) { this.args = args; return this },
        run() { return { results: sqlite.prepare(sql).all(...(this.args ?? [])) } },
        all() { return this.run() },
        first() { return this.run().results[0] }
      }
    },
    batch(statements) { return statements.map(statement => statement.run()) }
  }
  const env = {
    DB, ADMIN_TOKEN: crypto.randomUUID(),
    PRIVACY_CONTROLLER: 'Test', PRIVACY_CONTACT: 'test@example.org'
  }
  const get = (path, token) => onRequest({
    env, request: new Request(base + '/api/' + path,
      { headers: token ? { Authorization: 'Bearer ' + token } : {} })
  })
  const id = crypto.randomUUID()
  const post = (body, origin = base, path = 'survey') => onRequest({
    env, request: new Request(base + '/api/' + path, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify({ id, source: 'qr', ...body })
    })
  })
  const report = async (filters = '') => (await get('report' + filters, env.ADMIN_TOKEN)).json()
  const answers = Object.fromEntries(questions.map(q => [q.id, q.options?.[0] ?? (q.optional ? 'Feedback' : '3')]))
  return { sqlite, env, get, post, report, answers }
}

test('only the HTTPS survey origin can use the production binding', async () => {
  for (const origin of ['https://dealett-enkat.pages.dev', 'https://build.dealett-enkat.pages.dev',
    'https://preview.dealett.se', 'https://example.org', 'http://enkat.dealett.se']) {
    const { get, post, answers, env, sqlite } = fixture(origin)
    assert.deepEqual(await (await get('health')).json(), { ok: true, preview: true })
    assert.equal((await get('report', env.ADMIN_TOKEN)).status, 503)
    assert.equal((await post({ event: 'start' })).status, 503)
    assert.equal((await post({ event: 'step', step: 2 })).status, 503)
    assert.equal((await post({ event: 'submit', answers })).status, 503)
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM sqlite_master').get().n, 0)
  }
})

test('production records starts for Dealett AB without a public email and only saves answers on submit', async () => {
  const { get, post, env, report, sqlite, answers } = fixture()
  delete env.PRIVACY_CONTROLLER
  delete env.PRIVACY_CONTACT
  assert.deepEqual(await (await get('health')).json(), { ok: true, controller: 'Dealett AB' })
  assert.equal((await post({ event: 'start' })).status, 200)
  await post({ event: 'step', step: 2 })
  const progress = await report()
  assert.equal(progress.started, 1)
  assert.equal(progress.completed, 0)
  assert.equal(sqlite.prepare('SELECT answers FROM survey').get().answers, null)
  assert.equal((await post({ event: 'submit', answers })).status, 200)
  assert.equal((await report()).completed, 1)
  env.PRIVACY_CONTACT = 'invalid'
  assert.equal((await (await get('health')).json()).contact, undefined)
  env.PRIVACY_CONTACT = 'test@example.org'
  assert.equal((await (await get('health')).json()).contact, 'test@example.org')
})

test('pausing collection blocks new and in-progress submissions but retains access to existing reports', async () => {
  const { get, post, env, report, answers } = fixture()
  await post({ event: 'start' })
  env.SURVEY_PAUSED = 'true'
  assert.equal((await (await get('health')).json()).preview, true)
  assert.equal((await post({ event: 'start', id: crypto.randomUUID() })).status, 503)
  assert.equal((await post({ event: 'step', step: 2 })).status, 503)
  assert.equal((await post({ event: 'submit', answers })).status, 503)
  const data = await report()
  assert.equal(data.started, 1)
  assert.equal(data.steps[1], 0)
  assert.equal(data.completed, 0)
})

test('requires a working binding for collection and separate admin credentials for reporting', async () => {
  const { get, post, env } = fixture()
  assert.equal((await get('report')).status, 401)
  assert.equal((await get('report', crypto.randomUUID())).status, 401)
  assert.equal((await get('report', env.ADMIN_TOKEN)).headers.get('Cache-Control'), 'private, no-store')
  env.ADMIN_TOKEN = ''
  assert.equal((await get('report')).status, 503)
  assert.equal((await get('health')).status, 200)
  env.DB = null
  assert.equal((await post({ event: 'start' })).status, 503)
  assert.equal((await (await get('health')).json()).preview, true)
  assert.equal((await post({ event: 'submit', answers: {} })).status, 503)
})

test('rejects invalid requests, bot fields and out-of-scope answers without counting a start', async () => {
  const { post, report, answers } = fixture()
  for (const body of [
    { event: 'start', id: 'my-name' }, { event: 'start', website: 'bot' },
    { event: 'step', step: 0 }, { event: 'step', step: questions.length + 1 },
    { event: 'submit', answers: { ...answers, operators: ' ' } },
    { event: 'submit', answers: { ...answers, feedback: 'x'.repeat(801) } },
    { event: 'submit', answers: { ...answers, intent: 'unsupported' } },
    { event: 'submit', answers: { ...answers, email: 'mail@example.org' } }
  ]) assert.equal((await post(body)).status, 400)
  assert.equal((await post({ event: 'start' }, 'https://outside.test')).status, 400)
  assert.equal((await report()).started, 0)
})

test('keeps earliest source, furthest progress, old responses and exactly one immutable completed submission', async () => {
  const { post, report, answers, sqlite } = fixture()
  await post({ event: 'start' })
  await post({ event: 'step', step: 3, source: 'other' })
  await post({ event: 'step', step: 2 })
  assert.deepEqual((await report()).steps.slice(0, 4), [1, 1, 1, 0])
  assert.equal(sqlite.prepare('SELECT answers FROM survey').get().answers, null)
  sqlite.prepare('UPDATE survey SET started = ?').run(Date.parse('2021-01-02T23:59:59Z'))
  for (let i = 0; i < 2; i++) assert.equal((await post({ event: 'submit', answers })).status, 200)
  assert.equal((await post({ event: 'submit', answers: { ...answers, operators: 'different' } })).status, 409)
  await post({ event: 'start' })
  await post({ event: 'step', step: 2 })
  const all = await report()
  assert.equal(all.steps.at(-1), 1)
  assert.equal(all.from, '2021-01-02')
  assert.deepEqual(all.sources, [{ source: 'qr', started: 1, completed: 1, valid: 1 }])
  assert.deepEqual(all.answers.operators, [{ value: '3', count: 1 }])
  assert.deepEqual(all.feedback, ['Feedback'])
  assert.equal((await report('?from=2021-01-02&to=2021-01-02&source=qr')).valid, 1)
  assert.equal((await report('?from=2021-01-03')).started, 0)
  assert.equal((await report('?source=other')).started, 0)
  assert.equal((await report('?from=2021-02-29')).error, 'invalid')
})

test('counts overlapping quality flags once, excludes flagged data, and supports partial responses', async () => {
  const { post, report, answers, sqlite } = fixture()
  assert.equal((await post({ event: 'step', step: 2 })).status, 200)
  assert.equal((await report()).started, 0)
  await post({ event: 'submit', answers: { ...answers, operators: 'aaaaa' } })
  const id = crypto.randomUUID()
  await post({ event: 'start', id, source: 'arbitrary text' })
  await post({ event: 'step', id, step: 2 })
  const result = await report()
  assert.equal(result.started, 2)
  assert.equal(result.completed, 1)
  assert.equal(result.valid, 0)
  assert.equal(result.flagged, 1)
  assert.deepEqual(result.quality, { fast: 1, operators: 1 })
  assert.deepEqual(result.answers.operators, [])
  assert.deepEqual(result.feedback, [])
  assert.equal((await report('?source=other')).started, 1)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM hourly_counts').get().n, 1)
  sqlite.exec('UPDATE hourly_counts SET n = 600')
  assert.equal((await post({ event: 'start' })).status, 429)
})

test('three questions accept multiple distinct operators and report separately from older surveys', async () => {
  const { post, report, sqlite, answers } = fixture()
  const send = body => post(body, undefined, 'short')
  const submit = operators => send({ event: 'submit', answers: {
    difficulty: 'Ganska svårt', operators, intent: 'Varken sannolikt eller osannolikt'
  } })
  await post({ event: 'start' })
  sqlite.exec('UPDATE survey SET started = started - 10000')
  await post({ event: 'submit', answers })
  await send({ event: 'start' })
  sqlite.exec('UPDATE survey_short SET started = started - 5000')
  for (const invalid of [[], 'Tre', ['Tre', 'Tre'], ['Telia', 'Ingen särskild'], ['unknown']]) {
    assert.equal((await submit(invalid)).status, 400)
  }
  assert.equal((await submit(['Tre', 'Telia'])).status, 200)
  const data = await report('?version=short')
  assert.deepEqual(data.steps, [1, 1, 1])
  assert.deepEqual(data.answers.operators, [{ value: 'Telia', count: 1 }, { value: 'Tre', count: 1 }])
  assert.deepEqual(data.feedback, [])
  assert.deepEqual((await report()).feedback, ['Feedback'])
})

test('operator write-ins stay separate from the public counts', async () => {
  const { post, report, sqlite } = fixture()
  const send = body => post(body, undefined, 'short')
  const answers = { difficulty: 'Ganska svårt', operators: ['Tre'], intent: 'Vet inte', feedback: 'Vimla och Fello' }
  await send({ event: 'start' })
  sqlite.exec('UPDATE survey_short SET started = started - 5000')
  assert.equal((await send({ event: 'submit', answers })).status, 400)
  answers.operators.push('Annan operatör')
  assert.equal((await send({ event: 'submit', answers })).status, 200)
  const data = await report('?version=short')
  assert.deepEqual(data.feedback, ['Vimla och Fello'])
  assert.deepEqual(data.answers.operators.map(row => row.value), ['Tre', 'Annan operatör'])
})

test('launch signup needs adult confirmation, consent and a completed survey, stays private and deduplicates addresses', async () => {
  const { get, post, sqlite, env, report } = fixture()
  const register = overrides => post({ email: 'Test@example.org', consent: true, adult: true, ...overrides }, undefined, 'launch')
  const list = path => get('launch' + path, env.ADMIN_TOKEN).then(res => res.json())
  assert.equal((await get('launch')).status, 401)
  await post({ event: 'start' }, undefined, 'short')
  assert.equal((await register()).status, 400)
  await post({ event: 'submit', answers: {
    difficulty: 'Ganska svårt', operators: ['Tre'], intent: 'Vet inte'
  } }, undefined, 'short')
  assert.deepEqual((await list('')).emails, [])
  for (const adult of [undefined, false, 'true', 1]) {
    assert.equal((await register({ adult })).status, 400)
  }
  assert.deepEqual((await list('')).emails, [])
  for (const bad of [{ consent: false }, { email: 'x@' }, { email: 'x@y@z.se' }]) {
    assert.equal((await register(bad)).status, 400)
  }
  assert.equal((await register()).status, 200)
  assert.equal((await register({ email: 'test@example.org' })).status, 200)
  assert.deepEqual((await list('')).emails, ['Test@example.org'])
  assert.ok(!JSON.stringify(await report('?version=short')).includes('@'))
  assert.ok(!sqlite.prepare('SELECT answers FROM survey_short').get().answers.includes('@'))
  for (let i = 0; i < 100; i++) sqlite.prepare('INSERT INTO launch_emails VALUES (?, 1)').run(i + '@example.org')
  const first = await list('')
  assert.equal(first.emails.length, 100)
  assert.deepEqual((await list('?before=' + first.next)).emails, ['Test@example.org'])
  env.SURVEY_PAUSED = 'true'
  assert.equal((await register()).status, 503)
  assert.equal((await get('launch', env.ADMIN_TOKEN)).status, 200)
})
