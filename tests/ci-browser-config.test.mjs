import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import config from '../playwright.config.ts'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

// Run only the real camera helper, not the spec or a browser. A software renderer
// can deliver rAF every two seconds even while a stationary camera is unchanged.
async function sampleCamera({ changing = false } = {}) {
  const source = ts.createSourceFile('nest-motion.spec.ts', read('./browser/nest-motion.spec.ts'), ts.ScriptTarget.Latest, true)
  const helper = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'stableNestCamera')
  assert.ok(helper, 'normal-motion camera acceptance must remain present')
  const js = ts.transpile(helper.getText(source), { target: ts.ScriptTarget.ES2022 })
  let now = 0
  let renderedFrames = 0
  const scene = {
    transition: null, phase: 'far', getMode: () => 'overview',
    getCamera: () => ({ position: { toArray: () => [changing ? ++renderedFrames : 1, 2, 3], distanceTo: () => 10 }, fov: 36 }),
    controls: { target: { toArray: () => [0, 0, 0] } },
  }
  const elements = {
    '[data-route-path]': { dataset: { routePath: '/nest', pageLoading: 'false' }, matches: () => false },
    '.nest-stage': { getAttribute: () => 'false', clientWidth: 800, clientHeight: 500 },
    '.nest-canvas.is-ready': { getAttribute: () => 'false' },
  }
  const context = vm.createContext({
    window: { __nest: { getNestScene: () => scene } },
    document: { fonts: { ready: Promise.resolve(), status: 'loaded' }, querySelector: selector => elements[selector] },
    getComputedStyle: () => ({ opacity: '1' }),
    performance: { now: () => now },
    requestAnimationFrame: callback => queueMicrotask(() => { now += 2000; callback(now) }),
  })
  const invoke = (callback, arg) => {
    context.argument = arg?.value ?? arg
    return vm.runInContext(`(${callback.toString()})(argument)`, context)
  }
  const handle = value => ({ value, jsonValue: async () => value, dispose: async () => {} })
  const page = {
    evaluate: callback => invoke(callback),
    evaluateHandle: async callback => handle(await invoke(callback)),
    waitForFunction: async (callback, arg, { timeout, polling }) => {
      assert.ok(timeout > 0 && timeout <= 10_000, 'camera waits need a finite diagnostic deadline')
      assert.equal(polling, 100, 'camera stability must not depend on WebGL frame throughput')
      const deadline = now + timeout
      while (now <= deadline) {
        const result = await invoke(callback, arg)
        if (result) return handle(result)
        now += polling
      }
      throw new Error('camera wait timed out')
    },
  }
  const stableNestCamera = vm.runInContext(`(${js})`, context)
  return JSON.parse(JSON.stringify(await stableNestCamera(page)))
}

test('stationary camera acceptance does not require four expensive software WebGL frames in five seconds', async () => {
  assert.deepEqual(await sampleCamera(), { size: [800, 500], position: [1, 2, 3], target: [0, 0, 0], fov: 36, radius: 10 })
})

test('camera acceptance still fails when the camera never settles', async () => {
  await assert.rejects(sampleCamera({ changing: true }), /timed out|did not settle/)
})

test('browser run has finite suite, action, navigation and server budgets without skipping coverage', () => {
  assert.ok(config.globalTimeout > 0 && config.globalTimeout <= 20 * 60_000)
  assert.ok(config.use.actionTimeout > 0 && config.use.actionTimeout <= 15_000)
  assert.ok(config.use.navigationTimeout > 0 && config.use.navigationTimeout <= 30_000)
  assert.equal(config.workers, 1)
  assert.equal(config.retries, 0)
  assert.deepEqual(config.projects.map(project => project.name), ['desktop', 'mobile'])
  assert.equal(config.testIgnore, undefined)
  assert.equal(config.grep, undefined)
  assert.equal(config.grepInvert, undefined)
  assert.ok(!config.maxFailures, 'failures must not silently remove later coverage')
  for (const server of config.webServer) assert.ok(server.timeout > 0 && server.timeout <= 60_000)
})

test('Vite uses the same loopback API as the health check even without a shell API override', () => {
  const api = config.webServer.find(server => server.command.includes('dev:api'))
  const frontend = config.webServer.find(server => server.command.includes('npm run dev') && server !== api)
  assert.equal(frontend.env.VITE_API_BASE, new URL(api.url).origin)
  assert.equal(config.use.baseURL, frontend.url)
  assert.equal(new URL(api.url).hostname, '127.0.0.1')
  assert.equal(new URL(frontend.url).hostname, '127.0.0.1')
})

test('CI initializes the complete local schema before browser startup and bounds every run step', () => {
  const workflow = read('../.github/workflows/check.yml')
  const jobBudget = workflow.match(/^    timeout-minutes: (\d+)$/m)
  assert.ok(jobBudget && Number(jobBudget[1]) <= 60, 'job needs a bounded lifetime')
  const steps = workflow.split(/^      - /m).slice(1)
  for (const step of steps.filter(step => /(?:^|\n)\s*run:/.test(step))) {
    assert.match(step, /timeout-minutes: [1-9]\d*/, 'every command needs its own deadline')
  }
  const init = steps.findIndex(step => /^\s*run: npm run db:init\s*$/m.test(step))
  const browser = steps.findIndex(step => /^\s*run: npm run test:browser\s*$/m.test(step))
  assert.ok(init >= 0 && browser > init, 'browser tests require the local database initialization step')
  assert.doesNotMatch(workflow, /--remote|deploy:|continue-on-error/)
  const artifact = steps.find(step => step.includes('actions/upload-artifact'))
  assert.match(artifact, /if: always\(\)/)
  assert.match(artifact, /timeout-minutes: [1-9]\d*/)
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(read('../worker/schema.sql'))
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name)
    for (const name of ['devices', 'couple_profile', 'site_settings', 'rate_limit', 'nest_journal']) assert.ok(tables.includes(name), name)
  } finally { db.close() }
})

test('Nest specs retain failure screenshots and DOM traces without WebGL trace screencasts', () => {
  assert.equal(config.use.screenshot, 'only-on-failure')
  for (const name of ['nest-motion', 'nest-journal', 'nest-question-cards', 'nest-station']) {
    const spec = read(`./browser/${name}.spec.ts`)
    assert.match(spec, /trace: \{ mode: '(?:on|retain-on-failure)', screenshots: false \}/)
    assert.doesNotMatch(spec, /test\.(?:skip|fixme|only)\(/)
  }
})

test('npm run check executes the fresh-build budget suites after building instead of leaving them skipped', () => {
  const pkg = JSON.parse(read('../package.json'))
  const steps = pkg.scripts.check.split(/\s*&&\s*/)
  const build = steps.indexOf('npm run build')
  const budgets = steps.findIndex(step => /\bnode --test\b.*tests\/blog-stage10-list-budget\.test\.mjs/.test(step))
  assert.ok(build >= 0 && budgets > build, 'budget suites need the fresh build first')
  const [environment, command] = steps[budgets].split('node --test')
  for (const flag of ['BLOG_STAGE10_BUILD=1', 'BLOG_STAGE4_BUILD=1', 'BLOG_STAGE5_BUILD=1', 'BLOG_STAGE6_BUILD=1', 'HOME_STAGE10_BUILD=1']) {
    assert.ok(environment.split(/\s+/).includes(flag), `check must enable ${flag}`)
  }
  for (const file of ['blog-stage10-list-budget', 'blog-stage10-post-budget', 'blog-stage4-budget', 'blog-stage5-budget', 'blog-stage6-budget', 'home-stage10-budget']) {
    assert.ok(command.split(/\s+/).includes(`tests/${file}.test.mjs`), `check must run ${file}`)
  }
})
