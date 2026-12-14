import fs from 'node:fs'
import cp from 'node:child_process'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'

const dir = 'output/nest-seventysixth-performance'
const git = args => cp.execFileSync('git', args, { encoding: 'utf8' })
const changed = git(['diff', '--name-only']).trim().split('\n').filter(Boolean)
assert.ok(changed.every(p => p === 'TODO.md' || /^(src\/(nest\/|components\/Nest|views\/NestView\.vue)|tests\/nest-)/.test(p)), 'Nest scope only, plus block-specific TODO record')
const sources = changed.filter(p => p !== 'TODO.md')
assert.equal(sources.length, 23)
const files = Object.fromEntries(sources.map(p => [p, crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')]))
const entries = git(['ls-tree', '-r', 'HEAD']).trim().split('\n').map(l => {
  const [meta, path] = l.split('\t')
  return { path, hash: meta.split(' ')[2] }
})
const others = entries.filter(e => !changed.includes(e.path))
const hashes = cp.execFileSync('git', ['hash-object', '--stdin-paths'], { encoding: 'utf8', input: others.map(e => e.path).join('\n') + '\n' }).trim().split('\n')
others.forEach((e, i) => assert.equal(hashes[i], e.hash, `Unchanged outside scope: ${e.path}`))
const todoBase = git(['show', 'HEAD:TODO.md'])
const todo = fs.readFileSync('TODO.md', 'utf8')
const oldSection = '### 第七十五块 Nest'
assert.equal(todo.slice(todo.indexOf(oldSection)), todoBase.slice(todoBase.indexOf(oldSection)), 'Previous TODO sections remain byte-identical')
const log = fs.readFileSync(`${dir}/check-final.log`, 'utf8')
assert.match(log, /CHECK_EXIT=0\s*$/)
assert.match(log, /ℹ fail 0\n/)
assert.match(log, /ℹ cancelled 0\n/)
const report = JSON.parse(fs.readFileSync('output/performance-budget.json', 'utf8'))
assert.ok(report.gzipBytes.nest <= 52000, 'At least 8,000 B remaining under original 60,000 B Nest budget')
assert.equal(report.limits.nest, 60000)
fs.copyFileSync('output/performance-budget.json', `${dir}/performance-budget-final.json`)
const counters = Object.fromEntries(['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'].map(k => [k, Number(log.match(new RegExp(`ℹ ${k} (\\d+)`))[1])]))
const result = {
  checkedAt: new Date().toISOString(), head: git(['rev-parse', 'HEAD']).trim(),
  changedSourceCount: sources.length, files, unchangedOutsideCount: others.length,
  previousTodoSectionsByteIdentical: true,
  fullCheck: { exit: 0, ...counters },
  focused: { combined: { tests: 250, pass: 250, fail: 0, skipped: 0 }, festivalGuide: { tests: 42, pass: 42, fail: 0, skipped: 0 } },
  firstFullCheck: { exit: 1, tests: 2354, pass: 2344, fail: 3, cancelled: 0, skipped: 7, reason: 'Stale festival manual-only wording assertions; retained check-first-failed.log' },
  gzipBytes: report.gzipBytes, limits: report.limits, nestRemainingBytes: 60000 - report.gzipBytes.nest,
  budgetModified: false, egoAvailable: false, browserAndDeviceAcceptance: 'not run',
  productionOperations: false, mergedBackToMain: false,
}
fs.writeFileSync(`${dir}/summary-final.json`, JSON.stringify(result, null, 2))
console.log(JSON.stringify({ ...result, files: undefined }, null, 2))
