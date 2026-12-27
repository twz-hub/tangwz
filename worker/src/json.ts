function skipWhitespace(source: string, start: number): number {
  let index = start
  while (index < source.length && /[\t\n\r ]/.test(source[index] ?? '')) index++
  return index
}

function stringEnd(source: string, start: number): number {
  if (source[start] !== '"') return -1
  for (let index = start + 1; index < source.length; index++) {
    if (source[index] === '\\') index++
    else if (source[index] === '"') return index + 1
  }
  return -1
}

export function hasDuplicateJsonKeys(source: string): boolean {
  function valueAt(start: number): number {
    const index = skipWhitespace(source, start)
    const current = source[index]
    if (current === '"') return stringEnd(source, index)
    if (current === '[') {
      let cursor = skipWhitespace(source, index + 1)
      if (source[cursor] === ']') return cursor + 1
      for (;;) {
        cursor = valueAt(cursor)
        if (cursor < 0) return cursor
        cursor = skipWhitespace(source, cursor)
        if (source[cursor] === ']') return cursor + 1
        if (source[cursor] !== ',') return -1
        cursor++
      }
    }
    if (current === '{') {
      const keys = new Set<string>()
      let cursor = skipWhitespace(source, index + 1)
      if (source[cursor] === '}') return cursor + 1
      for (;;) {
        const end = stringEnd(source, cursor)
        if (end < 0) return -1
        let key: string
        try { key = JSON.parse(source.slice(cursor, end)) as string } catch { return -1 }
        if (keys.has(key)) return -2
        keys.add(key)
        cursor = skipWhitespace(source, end)
        if (source[cursor] !== ':') return -1
        cursor = valueAt(cursor + 1)
        if (cursor < 0) return cursor
        cursor = skipWhitespace(source, cursor)
        if (source[cursor] === '}') return cursor + 1
        if (source[cursor] !== ',') return -1
        cursor = skipWhitespace(source, cursor + 1)
      }
    }
    let cursor = index
    while (cursor < source.length && !/[\t\n\r ,\]}]/.test(source[cursor] ?? '')) cursor++
    return cursor > index ? cursor : -1
  }

  return valueAt(0) === -2
}

export function parseJson(source: string): unknown {
  if (hasDuplicateJsonKeys(source)) throw new SyntaxError('Duplicate JSON object key')
  return JSON.parse(source) as unknown
}
