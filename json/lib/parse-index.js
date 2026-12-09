import path from 'path'
import fs from 'fs'
import { resolvePath } from './resolve.js'

export function parseBarrelFile(filePath, aliases, visited = new Set()) {
  if (visited.has(filePath)) return []
  visited.add(filePath)
  if (!fs.existsSync(filePath)) return []

  const content = fs.readFileSync(filePath, 'utf-8')
  const dir = path.dirname(filePath)
  const results = []
  const vueImports = {}

  for (const m of content.matchAll(/import\s+(\w+)\s+from\s+['"]([^'"]+\.vue)['"]/g)) {
    vueImports[m[1]] = resolvePath(m[2], dir, aliases)
  }

  for (const m of content.matchAll(/const\s+(\w+)\s*=\s*defineAsyncComponent[\s\S]*?import\(['"]([^'"]+\.vue)['"]\)/g)) {
    vueImports[m[1]] = resolvePath(m[2], dir, aliases)
  }

  for (const m of content.matchAll(/export\s+\*\s+from\s+['"]([^'"]+)['"]/g)) {
    if (m[1].endsWith('.vue')) continue
    const nested = resolvePath(m[1], dir, aliases)
    if (nested.endsWith('.js')) results.push(...parseBarrelFile(nested, aliases, visited))
  }

  // export { A, B as C } from './barrel.js'  /  export { default as A } from './A.vue'
  for (const m of content.matchAll(/export\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const target = resolvePath(m[2], dir, aliases)
    const names = m[1]
      .split(',')
      .map((part) => part.replace(/\/\/[^\n]*/g, '').trim())
      .filter(Boolean)
      .map((part) => {
        const [from, as] = part.split(/\s+as\s+/).map((x) => x.trim())
        return { from, as: as ?? from }
      })
    if (target.endsWith('.vue')) {
      const def = names.find((n) => n.from === 'default')
      if (def) results.push({ exportName: def.as, vueFilePath: target })
    } else if (target.endsWith('.js')) {
      const nested = parseBarrelFile(target, aliases, visited)
      for (const { from, as } of names) {
        const hit = nested.find((r) => r.exportName === from)
        if (hit) results.push({ exportName: as, vueFilePath: hit.vueFilePath })
      }
    }
  }

  const exportedNames = new Set()
  for (const m of content.matchAll(/export\s+\{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part.replace(/\/\/[^\n]*/g, '').trim()
      if (name) exportedNames.add(name.split(/\s+as\s+/).pop().trim())
    }
  }

  for (const [name, vuePath] of Object.entries(vueImports)) {
    if (exportedNames.size === 0 || exportedNames.has(name)) {
      results.push({ exportName: name, vueFilePath: vuePath })
    }
  }

  return results
}

export function parseIndexFile(indexPath, aliases) {
  return parseBarrelFile(indexPath, aliases)
}
