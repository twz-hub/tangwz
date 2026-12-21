import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { suggestLoadedBlogFilters } from '../../src/lib/blog-search-suggestions.ts'

// Compile the actual lazy child, not a copy of its suggestion conditions.
const filename = new URL('../../src/components/BlogListEmpty.vue', import.meta.url)
const { descriptor } = parse(readFileSync(filename, 'utf8'))
const script = compileScript(descriptor, { id: 'real-blog-list-empty' })
const template = compileTemplate({ source: descriptor.template.content, filename: 'BlogListEmpty.vue', id: 'real-blog-list-empty',
  compilerOptions: { bindingMetadata: script.bindings } })
assert.deepEqual(template.errors, [])
function evaluate(source) {
  const module = { exports: {} }
  const imports = { vue, './EmptyState.vue': {}, '@/lib/blog-search-suggestions': { suggestLoadedBlogFilters } }
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText, { module, exports: module.exports, require(id) {
    assert.ok(Object.hasOwn(imports, id), `Unexpected empty-state dependency: ${id}`)
    return imports[id]
  } })
  return module.exports
}
const component = evaluate(script.content).default
const render = evaluate(template.code).render

export function createEmptyState(options = {}, onEvent = () => {}) {
  const scope = vue.effectScope(), emitted = []
  const props = vue.reactive(Object.defineProperties({ savedOnly: true, hasSaved: false, bookmarksUnavailable: false, filtering: false,
    hasPosts: true, hasMore: false, searching: false, hasFacets: false, query: '', hasResults: false, tags: [], collections: [], clauses: [],
  }, Object.getOwnPropertyDescriptors(options)))
  const setup = scope.run(() => component.setup(props, { expose() {}, emit(name, ...args) {
    emitted.push([name, ...args]); onEvent(name, ...args)
  } }))
  const bindings = vue.proxyRefs(setup)
  return { state: props, setup, emitted, get tree() { return scope.run(() => render({}, [], props, bindings)) }, stop: () => scope.stop() }
}

// Mirror the real parent's live prop bindings, including saved-only facets.
export function emptyForList(state, onEvent) {
  return createEmptyState({
    get savedOnly() { return state.savedOnly.value },
    get hasSaved() { return !!state.savedSlugs.value.size },
    get bookmarksUnavailable() { return state.readUnavailable.value },
    get filtering() { return state.listFiltering.value },
    get hasPosts() { return !!state.posts.value.length },
    get hasMore() { return state.hasMore.value },
    get searching() { return !!state.search.value.trim() && !state.searchTooLong.value },
    get hasFacets() { return !!(state.activeTag.value || state.selectedCollection.value || state.archiveFiltering.value) },
    get query() { return state.search.value },
    get hasResults() { return state.filteredPosts.value.length > 0 },
    get tags() { return (state.savedOnly.value ? state.savedTags : state.allTags).value },
    get collections() { return (state.savedOnly.value ? state.savedCollections : state.collectionGroups).value },
    get clauses() { return state.searchClauses.value },
    recover(clause) { return state.filterPosts(clause) },
    removeClause: clause => state.removeSearchClause(clause),
  }, onEvent)
}

export function listSuggestions(state) {
  const empty = emptyForList(state)
  try { return Array.from(empty.setup.suggestions.value, item => ({ ...item })) } finally { empty.stop() }
}

export function listClauseRecoveries(state, onRemove = () => {}) {
  const empty = emptyForList(state, (name, value) => { if (name === 'removeClause') onRemove(value) })
  try {
    return Array.from(empty.setup.recoveries.value, row => ({ ...row }))
  } finally { empty.stop() }
}
