/**
 * Which exported components a component is built from (`parts`) and which
 * components build on it (`used_by`), read from the import statements of each
 * component's .vue source. Lets the docs tell an agent that e.g. TableHeader is
 * a building block of Table rather than something to use on its own.
 */
import fs from 'fs'
import path from 'path'
import { resolvePath } from './resolve.js'

function importedComponentNames(vueFilePath, aliases, byPath, names) {
  const src = fs.readFileSync(vueFilePath, 'utf-8')
  const dir = path.dirname(vueFilePath)
  const found = new Set()

  // import Foo from './Foo.vue'  /  defineAsyncComponent(() => import('./Foo.vue'))
  for (const m of src.matchAll(/(?:from|import\()\s*['"]([^'"]+\.vue)['"]/g)) {
    const name = byPath.get(resolvePath(m[1], dir, aliases))
    if (name) found.add(name)
  }

  // import { Button, Icon } from '@/orchidui-core'  (or any local barrel)
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const source = m[2]
    const local = source.startsWith('.') || source.startsWith('@/')
    if (!local) continue
    for (const part of m[1].split(',')) {
      const name = part.split(/\s+as\s+/)[0].trim()
      if (names.has(name)) found.add(name)
    }
  }
  return found
}

/**
 * @param entries  [{ exportName, vueFilePath, aliases }]
 * @returns Map<exportName, { parts: string[], used_by: string[] }>
 */
export function buildRelations(entries) {
  const byPath = new Map(entries.map((e) => [e.vueFilePath, e.exportName]))
  const names = new Set(entries.map((e) => e.exportName))
  const relations = new Map(entries.map((e) => [e.exportName, { parts: [], used_by: [] }]))

  for (const { exportName, vueFilePath, aliases } of entries) {
    if (!fs.existsSync(vueFilePath)) continue
    for (const part of importedComponentNames(vueFilePath, aliases, byPath, names)) {
      if (part === exportName) continue
      relations.get(exportName).parts.push(part)
      relations.get(part).used_by.push(exportName)
    }
  }
  for (const r of relations.values()) {
    r.parts = [...new Set(r.parts)].sort()
    r.used_by = [...new Set(r.used_by)].sort()
  }
  return relations
}
