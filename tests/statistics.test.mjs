import assert from 'node:assert/strict'
import test from 'node:test'
import { questions } from '../enkat/admin/legacy-questions.js'
import { distribution, mentions } from '../enkat/admin/statistics.js'

const operators = questions.find(q => q.id === 'operators')

test('operator mentions count distinct providers per answer, including Tre in lists', () => {
  const rows = [
    { value: '3, Telenor och Tele 2', count: 2 },
    { value: 'Telia / 3 samt Tre, telia', count: 1 },
    { value: 'Tre 3', count: 1 },
    { value: '3', count: 1 },
    { value: 'De tre största', count: 2 },
    { value: '13', count: 1 },
    { value: 'Vet inte.', count: 3 }
  ]
  assert.deepEqual(Object.fromEntries(mentions(rows, operators.suggestions)), {
    'Tre': 5, 'Telenor': 2, 'Tele2': 2, 'Telia': 1, 'Övriga svar': 3, 'Vet inte': 3
  })
})

test('distributions preserve counts for earlier labels without exporting their text', () => {
  const rows = [{ value: 'A', count: 2 }, { value: 'old', count: 1 }, { value: 'older', count: 2 }]
  assert.deepEqual(distribution(rows, ['A', 'B']), [['A', 2], ['B', 0], ['Tidigare svarsalternativ', 3]])
  assert.deepEqual(distribution(rows.slice(0, 1), ['B', 'A']), [['B', 0], ['A', 2]])
})
