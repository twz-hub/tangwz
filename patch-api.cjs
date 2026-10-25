// 一次性补丁脚本：重写 api.ts 的情侣区段（双口令作者模型）
const fs = require('fs')
const path = 'src/lib/api.ts'
let t = fs.readFileSync(path, 'utf8')

const start = t.indexOf('// ---------- 情侣')
const end = t.indexOf('// ---------- 留言板')
if (start < 0 || end < 0 || end <= start) {
  console.log('markers not found', start, end)
  process.exit(1)
}

const replacement = `// ---------- 情侣空间：读公开，写需双人口令（作者身份由后端按口令解析） ----------

export type CoupleAuthor = 'tangwz' | 'lixq'

/** 口令校验：有效返回作者身份，无效返回 null */
export async function coupleCheckAuth(token: string): Promise<CoupleAuthor | null> {
  const res = await fetch(\`\${API_BASE}/api/couple/check\`, {
    headers: { Authorization: \`Bearer \${token}\` },
  })
  if (!res.ok) return null
  const data = (await res.json()) as { author: CoupleAuthor }
  return data.author
}

export interface CoupleProfile {
  name1: string
  name2: string
  avatar1: string
  avatar2: string
  anniversary: string
  quotes: string
}

/** 空间设置公开只读；null 表示还没保存过（前端回退到 config 默认值） */
export async function fetchCoupleProfile(): Promise<CoupleProfile | null> {
  const data = await fetchJson<{ profile: CoupleProfile | null }>(
    \`\${API_BASE}/api/couple/profile\`,
    8000,
  )
  return data.profile
}

export async function adminSaveCoupleProfile(
  token: string,
  profile: CoupleProfile,
): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/profile\`, {
    method: 'PUT',
    headers: { Authorization: \`Bearer \${token}\`, 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`)
}

export interface CoupleMoment {
  id: number
  author: string
  content: string
  created_at: number
}

export async function fetchCoupleMoments(): Promise<CoupleMoment[]> {
  const data = await fetchJson<{ moments: CoupleMoment[] }>(
    \`\${API_BASE}/api/couple/moments\`,
    8000,
  )
  return data.moments
}

export async function coupleCreateMoment(token: string, content: string): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/moments\`, {
    method: 'POST',
    headers: { Authorization: \`Bearer \${token}\`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`)
}

export interface CoupleDate {
  id: number
  title: string
  date: string
  repeat: boolean
  author: string
}

export async function fetchCoupleDates(): Promise<CoupleDate[]> {
  const data = await fetchJson<{ dates: CoupleDate[] }>(\`\${API_BASE}/api/couple/dates\`, 8000)
  return data.dates
}

export async function coupleCreateDate(
  token: string,
  title: string,
  date: string,
  repeat: boolean,
): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/dates\`, {
    method: 'POST',
    headers: { Authorization: \`Bearer \${token}\`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, date, repeat }),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? \`HTTP \${res.status}\`)
  }
}

export async function coupleDeleteDate(token: string, id: number): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/dates/\${id}\`, {
    method: 'DELETE',
    headers: { Authorization: \`Bearer \${token}\` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`)
}

export interface CoupleWish {
  id: number
  content: string
  done: boolean
  author: string
  created_at: number
}

export async function fetchCoupleWishes(): Promise<CoupleWish[]> {
  const data = await fetchJson<{ wishes: CoupleWish[] }>(\`\${API_BASE}/api/couple/wishes\`, 8000)
  return data.wishes
}

export async function coupleCreateWish(token: string, content: string): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/wishes\`, {
    method: 'POST',
    headers: { Authorization: \`Bearer \${token}\`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? \`HTTP \${res.status}\`)
  }
}

export async function coupleToggleWish(token: string, id: number): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/wishes/\${id}\`, {
    method: 'PUT',
    headers: { Authorization: \`Bearer \${token}\` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`)
}

export async function coupleDeleteWish(token: string, id: number): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/wishes/\${id}\`, {
    method: 'DELETE',
    headers: { Authorization: \`Bearer \${token}\` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`)
}

export interface CoupleTodo {
  id: number
  content: string
  done: boolean
  author: string
  created_at: number
}

export async function fetchCoupleTodos(token: string): Promise<CoupleTodo[]> {
  const res = await fetch(\`\${API_BASE}/api/couple/todos\`, {
    headers: { Authorization: \`Bearer \${token}\` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`)
  const data = (await res.json()) as { todos: CoupleTodo[] }
  return data.todos
}

export async function coupleCreateTodo(token: string, content: string): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/todos\`, {
    method: 'POST',
    headers: { Authorization: \`Bearer \${token}\`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? \`HTTP \${res.status}\`)
  }
}

export async function coupleToggleTodo(token: string, id: number): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/todos/\${id}\`, {
    method: 'PUT',
    headers: { Authorization: \`Bearer \${token}\` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`)
}

export async function coupleDeleteTodo(token: string, id: number): Promise<void> {
  const res = await fetch(\`\${API_BASE}/api/couple/todos/\${id}\`, {
    method: 'DELETE',
    headers: { Authorization: \`Bearer \${token}\` },
  })
  if (res.status === 401) throw new Error('口令无效')
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`)
}

`

t = t.slice(0, start) + replacement + t.slice(end)
fs.writeFileSync(path, t)
console.log('couple section rewritten, new length:', t.length)
