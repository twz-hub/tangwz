import assert from 'node:assert/strict'
import { test } from 'node:test'

const tokenKey = 'tangwz:couple-token'
const authorKey = 'tangwz:couple-author'
const oldToken = 'test-token-old'
const newToken = 'test-token-new'

export function registerCoupleAuthCases(page, setup) {
  function fixture(context) {
    const storage = new Map([[tokenKey, oldToken], [authorKey, 'tangwz']])
    const calls = []
    let resolve
    const response = new Promise(done => { resolve = done })
    const state = setup(context, storage, candidate => {
      calls.push(candidate)
      return response
    })
    const lock = state.lock ?? state.logout
    function login(manual) {
      assert.equal(state.author.value, null)
      if (manual) (state.tokenInput ?? state.candidate).value = manual
      const pending = manual ? state.login() : state.login(oldToken)
      assert.deepEqual(calls, [manual ?? oldToken])
      return pending
    }
    function assertRecord(token, author) {
      assert.equal(storage.get(tokenKey), token)
      assert.equal(storage.get(authorKey), author)
    }
    return { state, storage, login, resolve, lock, assertRecord }
  }

  for (const change of ['replacement', 'logout']) {
    test(`${page}: delayed automatic login does not undo a shared ${change}`, async context => {
      const { state, storage, login, resolve, lock, assertRecord } = fixture(context)
      const pending = login()
      if (change === 'logout') storage.clear()
      else storage.set(tokenKey, newToken).set(authorKey, 'lixq')
      resolve('tangwz')
      await pending
      assert.equal(state.author.value, null)
      if (state.loggedIn) assert.equal(state.loggedIn.value, false)
      assert.match(state.authError.value, /共享登录状态已变化/)
      const expected = change === 'logout' ? [undefined, undefined] : [newToken, 'lixq']
      assertRecord(...expected)
      lock()
      assertRecord(...expected)
    })
  }

  test(`${page}: only an unchanged invalid saved login clears the shared pair`, async context => {
    for (const scenario of ['unchanged', 'replaced', 'manual']) {
      const { state, storage, login, resolve, assertRecord } = fixture(context)
      const pending = login(scenario === 'manual' ? 'test-token-wrong' : undefined)
      if (scenario === 'replaced') storage.set(tokenKey, newToken)
      resolve(null)
      await pending
      assert.match(state.authError.value, /口令不对/)
      assert.equal(state.author.value, null)
      if (scenario === 'unchanged') assertRecord(undefined, undefined)
      else assertRecord(scenario === 'manual' ? oldToken : newToken, 'tangwz')
    }
  })

  test(`${page}: lock clears the verified pair unless either part changed`, async context => {
    for (const change of ['token', 'author', 'none']) {
      const { state, storage, login, resolve, lock, assertRecord } = fixture(context)
      const pending = login()
      resolve('tangwz')
      await pending
      assert.equal(state.author.value, 'tangwz')
      assert.equal(state.authError.value, '')
      if (change === 'token') storage.set(tokenKey, newToken)
      if (change === 'author') storage.set(authorKey, 'lixq')
      lock()
      assert.equal(state.author.value, null)
      if (change === 'none') assertRecord(undefined, undefined)
      else assertRecord(change === 'token' ? newToken : oldToken, change === 'author' ? 'lixq' : 'tangwz')
    }
  })

  test(`${page}: manual login stays local if another tab changes the shared login`, async context => {
    const { state, storage, login, resolve, lock, assertRecord } = fixture(context)
    const pending = login('test-token-manual')
    storage.set(tokenKey, newToken).set(authorKey, 'lixq')
    resolve('tangwz')
    await pending
    assert.equal(state.author.value, 'tangwz')
    if (state.loggedIn) assert.equal(state.loggedIn.value, true)
    assertRecord(newToken, 'lixq')
    lock()
    assert.equal(state.author.value, null)
    assertRecord(newToken, 'lixq')
  })
}
