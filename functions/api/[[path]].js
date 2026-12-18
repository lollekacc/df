import { questions as legacyQuestions } from '../../enkat/admin/legacy-questions.js'
import { questions as shortQuestions } from '../../enkat/questions.js'
import { checklistMessage } from '../../survey-email/checklist.js'

const sources = ['google', 'facebook', 'instagram', 'linkedin', 'tiktok', 'email', 'qr', 'direct', 'other']
const hour = 3600000
const day = 24 * hour
const iso = ms => new Date(ms).toISOString().slice(0, 10)
const encode = value => new TextEncoder().encode(value)
const invalid = () => response({ ok: false, error: 'invalid' }, 400)
const unavailable = () => response({ ok: false, error: 'unavailable' }, 503)

function response(data, status = 200) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex'
  } })
}

async function prepare(db, bucket) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS survey (
      id TEXT PRIMARY KEY, started INTEGER NOT NULL, source TEXT NOT NULL,
      step INTEGER NOT NULL, completed INTEGER, answers TEXT, flags INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS survey_short (
      id TEXT PRIMARY KEY, started INTEGER NOT NULL, source TEXT NOT NULL,
      step INTEGER NOT NULL, completed INTEGER, answers TEXT, flags INTEGER NOT NULL
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS survey_short_started ON survey_short(started)'),
    db.prepare('CREATE INDEX IF NOT EXISTS survey_started ON survey(started)'),
    db.prepare('CREATE TABLE IF NOT EXISTS hourly_keys (bucket INTEGER PRIMARY KEY, secret TEXT NOT NULL)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS hourly_counts (
      bucket INTEGER NOT NULL, digest TEXT NOT NULL, n INTEGER NOT NULL,
      PRIMARY KEY (bucket, digest)
    ) WITHOUT ROWID`),
    db.prepare('DELETE FROM hourly_keys WHERE bucket < ?').bind(bucket),
    db.prepare('DELETE FROM hourly_counts WHERE bucket < ?').bind(bucket)
  ])
}

async function withinLimit(db, value, bucket, limit = 600) {
  if (!value) return true
  const [, result] = await db.batch([
    db.prepare('INSERT OR IGNORE INTO hourly_keys VALUES (?, ?)').bind(bucket, crypto.randomUUID()),
    db.prepare('SELECT secret FROM hourly_keys WHERE bucket = ?').bind(bucket)
  ])
  const key = await crypto.subtle.importKey('raw', encode(result.results[0].secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, encode(value)))
  const token = btoa(String.fromCharCode(...digest))
  const accepted = await db.prepare(`INSERT INTO hourly_counts VALUES (?, ?, 1)
    ON CONFLICT(bucket, digest) DO UPDATE SET n = n + 1 WHERE n < ? RETURNING n`)
    .bind(bucket, token, limit).first()
  return accepted && token
}

function validateAnswers(input, questions) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const writeIn = questions.find(q => q.writeIn)
  if (Object.keys(input).some(id => !questions.some(q => q.id === id) &&
    !(writeIn && id === 'feedback'))) return null
  const answers = {}
  for (const q of questions) {
    const raw = input[q.id] ?? ''
    if (q.multiple) {
      if (!Array.isArray(raw) || !raw.length || raw.length > q.options.length ||
        new Set(raw).size !== raw.length || raw.some(value => !q.options.includes(value)) ||
        (raw.includes(q.exclusive) && raw.length > 1)) return null
      answers[q.id] = q.options.filter(value => raw.includes(value))
      continue
    }
    if (typeof raw !== 'string') return null
    const value = raw.trim()
    if (!value && !q.optional) return null
    if (q.options && !q.options.includes(value)) return null
    if (value.length > q.maxLength) return null
    answers[q.id] = value
  }
  if (writeIn && 'feedback' in input) {
    if (!answers[writeIn.id].includes(writeIn.writeIn) ||
      typeof input.feedback !== 'string' || input.feedback.length > 200) return null
    if (input.feedback.trim()) answers.feedback = input.feedback.trim()
  }
  return answers
}

async function readEvent(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type'))) return null
  const origin = request.headers.get('Origin')
  if (origin && origin !== new URL(request.url).origin) return null
  if (!request.body || Number(request.headers.get('Content-Length')) > 8192) return null
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > 8192) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode())
}

async function survey(request, db, now, bucket, short) {
  const table = short ? 'survey_short' : 'survey'
  const questions = short ? shortQuestions : legacyQuestions
  const body = await readEvent(request).catch(() => null)
  if (!body || body.website || !['start', 'step', 'submit'].includes(body.event)) return invalid()
  if (typeof body.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.id)) return invalid()
  const final = body.event === 'submit'
  const step = final ? questions.length : body.event === 'start' ? 1 : body.step
  if (!Number.isInteger(step) || step < 1 || step > questions.length) return invalid()
  const answers = final ? validateAnswers(body.answers, questions) : null
  if (final && !answers) return invalid()
  const source = sources.includes(body.source) ? body.source : 'other'
  const operators = short ? null : answers?.operators.replace(/\s/g, '')
  const lowQuality = final && !short && (!/[\p{L}\p{N}]/u.test(operators) || /^(.)\1{4,}$/iu.test(operators))
  const id = body.id.toLowerCase()
  const payload = final ? JSON.stringify(answers) : null
  await prepare(db, bucket)
  if (!await withinLimit(db, request.headers.get('CF-Connecting-IP'), bucket)) {
    return response({ ok: false, error: 'rate_limit' }, 429)
  }
  if (body.event === 'step') {
    await db.prepare(`UPDATE ${table} SET step = ? WHERE id = ? AND completed IS NULL AND step < ?`)
      .bind(step, id, step).run()
    return response({ ok: true })
  }
  const upsert = db.prepare(`INSERT INTO ${table} (id, started, source, step, completed, answers, flags)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      step = max(step, excluded.step), completed = excluded.completed, answers = excluded.answers,
      flags = (excluded.flags & 2) | CASE WHEN excluded.completed - started < ? THEN 1 ELSE 0 END
    WHERE completed IS NULL`).bind(id, now, source, step, final ? now : null, payload,
      final ? (lowQuality ? 3 : 1) : 0, questions.length * 1000)
  if (final) {
    const [, stored] = await db.batch([upsert, db.prepare(`SELECT answers FROM ${table} WHERE id = ?`).bind(id)])
    if (stored.results[0].answers !== payload) return response({ ok: false, error: 'conflict' }, 409)
  } else {
    await upsert.run()
  }
  return response({ ok: true })
}

async function prepareLaunch(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS launch_emails (
    email TEXT UNIQUE NOT NULL COLLATE NOCASE, consented INTEGER NOT NULL
  )`).run()
}

function optInEmail(body) {
  if (body?.consent !== true || body.adult !== true || typeof body.email !== 'string' || typeof body.id !== 'string') return null
  const email = body.email.trim()
  const [name, domain, extra] = email.split('@')
  if (email.length > 254 || !name || name.length > 64 || extra !== undefined ||
    !/^[a-z0-9.!#$%&'*+/=?^_{|}~-]+$/i.test(name) || /^\.|\.\.|\.$/.test(name) ||
    !domain || !domain.includes('.') || !domain.split('.').every(part =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))) return null
  return email
}

async function register(request, db, now, bucket) {
  const body = await readEvent(request).catch(() => null)
  const email = optInEmail(body)
  if (!email) return invalid()
  await prepare(db, bucket)
  if (!await withinLimit(db, request.headers.get('CF-Connecting-IP'), bucket)) {
    return response({ ok: false, error: 'rate_limit' }, 429)
  }
  const done = await db.prepare('SELECT 1 FROM survey_short WHERE id = ? AND completed >= ?')
    .bind(body.id, now - day).first()
  if (!done) return invalid()
  await prepareLaunch(db)
  await db.prepare('INSERT INTO launch_emails (email, consented) VALUES (?, ?) ON CONFLICT(email) DO NOTHING')
    .bind(email, now).run()
  return response({ ok: true })
}

async function sendChecklist(request, db, now, bucket, key) {
  if (!key) return unavailable()
  const ip = request.headers.get('CF-Connecting-IP')
  if (!ip || request.headers.get('Origin') !== new URL(request.url).origin) return invalid()
  const body = await readEvent(request).catch(() => null)
  const email = optInEmail(body)
  if (!email || body.website) return invalid()
  await prepare(db, bucket)
  const done = await db.prepare('SELECT 1 FROM survey_short WHERE id = ? AND completed >= ?')
    .bind(body.id, now - day).first()
  if (!done) return unavailable()
  const limited = () => response({ ok: false, error: 'rate_limit' }, 429)
  if (!await withinLimit(db, 'checklist-ip:' + ip, bucket, 5)) return limited()
  const reservation = await withinLimit(db, 'checklist-id:' + body.id, bucket, 1)
  if (!reservation) return limited()
  let recipient
  let sent = false
  try {
    recipient = await withinLimit(db, 'checklist-email:' + email.toLowerCase(), bucket, 1)
    if (!recipient) return limited()
    const digest = await crypto.subtle.digest('SHA-256', encode('checklist:' + body.id))
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + key,
        'User-Agent': 'Dealett-Checklist/1.0',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'checklist-' + btoa(String.fromCharCode(...new Uint8Array(digest)))
      },
      body: JSON.stringify({
        from: 'Dealett <checklista@dealett.se>',
        to: [email],
        ...checklistMessage()
      }),
      redirect: 'manual',
      signal: AbortSignal.timeout(8000)
    })
    const payload = await result.json().catch(() => null)
    sent = result.ok && typeof payload?.id === 'string' && !!payload.id
    if (sent) return response({ ok: true })
    if (result.status === 403 && /domain.*not verified/i.test(payload?.message)) {
      return response({ ok: false, error: 'unverified_domain' }, 503)
    }
    const reason = ['invalid_api_key', 'restricted_api_key', 'validation_error', 'rate_limit_exceeded',
      'invalid_idempotent_request', 'missing_api_key', 'invalid_from_address'].includes(payload?.name)
      ? payload.name : 'delivery_failed'
    return response({ ok: false, error: reason, status: result.status }, 503)
  } catch (error) {
    return response({ ok: false, error: error.name === 'TimeoutError' ? 'timeout' : 'delivery_failed' }, 503)
  } finally {
    if (!sent) {
      await db.prepare('DELETE FROM hourly_counts WHERE bucket = ? AND digest IN (?, ?)')
        .bind(bucket, reservation, recipient || reservation).run()
    }
  }
}

async function launchList(db, params) {
  const before = Number(params.get('before') || Number.MAX_SAFE_INTEGER)
  if (!Number.isSafeInteger(before) || before < 1) return invalid()
  await prepareLaunch(db)
  const rows = await db.prepare('SELECT rowid AS cursor, email FROM launch_emails WHERE rowid < ? ORDER BY rowid DESC LIMIT 101')
    .bind(before).all()
  const page = rows.results.slice(0, 100)
  return response({ ok: true, emails: page.map(row => row.email),
    next: rows.results.length > 100 ? page.at(-1).cursor : null })
}

async function authorized(request, token) {
  if (typeof token !== 'string' || token.trim().length < 32) return false
  const auth = request.headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return false
  const digest = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', encode(value)))
  const [given, expected] = await Promise.all([digest(auth.slice(7)), digest(token)])
  let diff = 0
  for (let i = 0; i < given.length; i++) diff |= given[i] ^ expected[i]
  return diff === 0
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    iso(Date.parse(value)) === value
}

async function report(params, db, now, bucket, short) {
  const table = short ? 'survey_short' : 'survey'
  const questions = short ? shortQuestions : legacyQuestions
  const requestedFrom = params.get('from')
  const to = params.get('to') || iso(now)
  const source = params.get('source')
  if ((requestedFrom && (!validDate(requestedFrom) || to < requestedFrom)) ||
    !validDate(to) || (source && !sources.includes(source))) return invalid()
  await prepare(db, bucket)
  const oldest = requestedFrom ? null : await db.prepare(`SELECT min(started) AS oldest FROM ${table}`).first()
  const from = requestedFrom || iso(Math.min(oldest.oldest ?? now, Date.parse(to)))
  const where = 'started >= ? AND started < ?' + (source ? ' AND source = ?' : '')
  const query = sql => db.prepare(sql).bind(Date.parse(from), Date.parse(to) + day, ...(source ? [source] : []))
  const valid = where + ' AND completed IS NOT NULL AND flags = 0'
  const hasFeedback = "json_extract(answers, '$.feedback') <> ''"
  const [cohorts, responses, feedback] = await db.batch([
    query(`SELECT source, step, flags, count(*) AS started, count(completed) AS completed,
      sum(CASE WHEN flags = 0 AND ${hasFeedback} THEN 1 ELSE 0 END) AS feedback
      FROM ${table} WHERE ${where} GROUP BY source, step, flags`),
    query(`SELECT a.key, a.value, count(*) AS n FROM ${table}, json_each(answers) a
      WHERE ${valid} AND a.key <> 'feedback' GROUP BY a.key, a.value ORDER BY n DESC, a.value`),
    query(`SELECT json_extract(answers, '$.feedback') AS value FROM ${table}
      WHERE ${valid} AND ${hasFeedback} ORDER BY completed DESC LIMIT 500`)
  ])
  const totals = { started: 0, completed: 0, flagged: 0, valid: 0, feedbackCount: 0 }
  const quality = { fast: 0, operators: 0 }
  const bySource = new Map()
  const steps = questions.map(() => 0)
  for (const row of cohorts.results) {
    const group = bySource.get(row.source) || { source: row.source, started: 0, completed: 0, valid: 0 }
    group.started += row.started
    group.completed += row.completed
    if (!row.flags) group.valid += row.completed
    bySource.set(row.source, group)
    totals.started += row.started
    totals.completed += row.completed
    totals.feedbackCount += row.feedback
    if (row.flags) totals.flagged += row.completed
    else totals.valid += row.completed
    if (row.flags & 1) quality.fast += row.completed
    if (row.flags & 2) quality.operators += row.completed
    for (let i = 0; i < row.step; i++) steps[i] += row.started
  }
  const answers = Object.fromEntries(questions.filter(q => q.id !== 'feedback').map(q => [q.id, []]))
  for (const row of responses.results) {
    const values = short && row.key === 'operators' ? JSON.parse(row.value) : [row.value]
    for (const value of values) answers[row.key].push({ value, count: row.n })
  }
  return response({ ...totals, quality, from, to, sources: [...bySource.values()], steps, answers,
    feedback: feedback.results.map(row => row.value) })
}

export async function onRequest({ request, env }) {
  const { origin, hostname, pathname, searchParams } = new URL(request.url)
  const now = Date.now()
  const bucket = Math.floor(now / hour)
  const production = origin === 'https://enkat.dealett.se'
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
  const db = production || local ? env.DB : null
  try {
    if (['/api/report', '/api/launch'].includes(pathname) && request.method === 'GET') {
      if (!db || !env.ADMIN_TOKEN || env.ADMIN_TOKEN.trim().length < 32) return unavailable()
      if (!await authorized(request, env.ADMIN_TOKEN)) return response({ ok: false, error: 'unauthorized' }, 401)
      if (pathname === '/api/launch') return await launchList(db, searchParams)
      return await report(searchParams, db, now, bucket, searchParams.get('version') === 'short')
    }
    const controller = env.PRIVACY_CONTROLLER?.trim() || (production ? 'Dealett AB' : '')
    if (!db || !controller || env.SURVEY_PAUSED === 'true') {
      if (pathname === '/api/health' && request.method === 'GET') return response({ ok: true, preview: true })
      return unavailable()
    }
    const resendKey = production && env.RESEND_API_KEY?.trim()
    if (pathname === '/api/health' && request.method === 'GET') {
      await prepare(db, bucket)
      const email = env.PRIVACY_CONTACT?.trim()
      const contact = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined
      return response({ ok: true, controller, contact, checklistEmail: !!resendKey })
    }
    if (pathname === '/api/checklist' && request.method === 'POST') {
      return await sendChecklist(request, db, now, bucket, resendKey)
    }
    if (pathname === '/api/launch' && request.method === 'POST') {
      return await register(request, db, now, bucket)
    }
    if (['/api/survey', '/api/short'].includes(pathname) && request.method === 'POST') {
      return await survey(request, db, now, bucket, pathname === '/api/short')
    }
    return response({ ok: false, error: 'not_found' }, 404)
  } catch {
    return unavailable()
  }
}
