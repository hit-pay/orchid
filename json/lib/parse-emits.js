import fs from 'fs'
import { extractBalanced } from './parse-stories.js'

/**
 * Split the body of an object literal into its top-level entries, ignoring
 * commas nested in brackets or strings.
 */
function splitTopLevel(body) {
  const entries = []
  let depth = 0
  let quote = null
  let start = 0
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '/' && body[i + 1] === '*') {
      const end = body.indexOf('*/', i + 2)
      i = end === -1 ? body.length : end + 1
      continue
    }
    if (ch === '/' && body[i + 1] === '/') {
      const end = body.indexOf('\n', i)
      i = end === -1 ? body.length : end
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch
    else if ('{[('.includes(ch)) depth++
    else if ('}])'.includes(ch)) depth--
    else if (ch === ',' && depth === 0) {
      entries.push(body.slice(start, i))
      start = i + 1
    }
  }
  entries.push(body.slice(start))
  return entries.map((e) => e.trim()).filter(Boolean)
}

function cleanJsDoc(raw) {
  return raw
    .split('\n')
    .map((line) => line.replace(/^\s*\*\s?/, '').trim())
    .filter(Boolean)
    .join(' ')
    .trim()
}

/**
 * Read the events declared with object-syntax `defineEmits({...})` or
 * array-syntax `defineEmits([...])`, plus the JSDoc written above each key:
 *
 *   defineEmits({
 *     /** Selected value changed. *\/
 *     'update:modelValue': [],
 *   })
 *
 * vue-component-meta only reports event descriptions for type-based
 * `defineEmits<...>()`, and for some components reports no events at all, so
 * this is used to fill both gaps. Returns { [eventName]: description }.
 */
export function parseEmitDocs(vueFilePath) {
  const src = fs.readFileSync(vueFilePath, 'utf-8')

  const arr = src.match(/defineEmits\(\s*\[([^\]]*)\]/)
  if (arr) {
    return Object.fromEntries([...arr[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => [x[1], '']))
  }

  const m = src.match(/defineEmits\(\s*\{/)
  if (!m) return {}
  const block = extractBalanced(src, m.index + m[0].length - 1)
  if (!block) return {}

  const docs = {}
  for (const entry of splitTopLevel(block.slice(1, -1))) {
    const x = entry.match(
      /^(?:\/\*\*([\s\S]*?)\*\/\s*)?(?:\/\/[^\n]*\n\s*)*(['"]?)([\w:.-]+)\2\s*[:(]/
    )
    if (x) docs[x[3]] = x[1] ? cleanJsDoc(x[1]) : ''
  }
  return docs
}
