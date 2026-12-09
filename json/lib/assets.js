/**
 * Non-component context for AI agents: icon names and design tokens.
 * Read-only — derived from files already in the repo.
 */
import fs from 'fs'
import path from 'path'

/**
 * Every icon usable as `<Icon name="…" />`. OcIcon fetches `${path}/${name}.svg`
 * (default path `/icons/orchidui`), so a name may include a sub-folder,
 * e.g. "flags/sg".
 */
export function buildIconIndex(iconsRoot) {
  const icons = []
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.svg')) {
        const name = path
          .relative(iconsRoot, full)
          .split(path.sep)
          .join('/')
          .replace(/\.svg$/, '')
        const folder = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : ''
        icons.push({ name, folder })
      }
    }
  }
  if (fs.existsSync(iconsRoot)) walk(iconsRoot)
  icons.sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name))
  return { basePath: '/icons/orchidui', total: icons.length, icons }
}

/** Evaluate a CommonJS tailwind.config.js without require() (the repo is ESM). */
function loadTailwindConfig(file) {
  const module = { exports: {} }
  // eslint-disable-next-line no-new-func
  new Function('module', 'exports', 'require', fs.readFileSync(file, 'utf-8'))(
    module,
    module.exports,
    () => ({})
  )
  return module.exports
}

/** `--oc-*` custom properties declared in the first `:root { … }` block. */
function parseCssVariables(scssFile) {
  if (!fs.existsSync(scssFile)) return {}
  const src = fs.readFileSync(scssFile, 'utf-8')
  const root = src.match(/:root\s*\{([\s\S]*?)\n\}/)
  if (!root) return {}
  const vars = {}
  for (const m of root[1].matchAll(/(--oc-[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim()
  return vars
}

function resolveVar(value, vars, depth = 0) {
  const m = typeof value === 'string' && value.match(/^var\((--[\w-]+)\)$/)
  if (!m || depth > 5) return value
  return vars[m[1]] !== undefined ? resolveVar(vars[m[1]], vars, depth + 1) : value
}

/**
 * Tailwind theme of the Orchid repo, flattened into class-ready tokens with
 * their resolved values, e.g. colors["oc-primary-500"] = { var, value }.
 */
export function buildTokenIndex(tailwindConfigFile, scssFile) {
  const config = loadTailwindConfig(tailwindConfigFile)
  const theme = config.theme ?? {}
  const extend = theme.extend ?? {}
  const vars = parseCssVariables(scssFile)

  const colors = {}
  for (const [group, shades] of Object.entries(extend.colors ?? {})) {
    for (const [shade, cssValue] of Object.entries(shades)) {
      const name = shade === 'DEFAULT' ? group : `${group}-${shade}`
      colors[name] = { var: cssValue, value: resolveVar(cssValue, vars) }
    }
  }

  const withValues = (obj) =>
    Object.fromEntries(Object.entries(obj ?? {}).map(([k, v]) => [k, resolveVar(v, vars)]))

  const fontSize = Object.fromEntries(
    Object.entries(theme.fontSize ?? {}).map(([k, v]) => [
      k,
      Array.isArray(v) ? { size: v[0], lineHeight: v[1]?.lineHeight } : { size: v }
    ])
  )

  return {
    darkMode: config.darkMode ?? null,
    colors,
    spacing: extend.spacing ?? {},
    fontSize,
    fontFamily: theme.fontFamily ?? {},
    borderRadius: withValues(theme.borderRadius),
    boxShadow: withValues(extend.boxShadow),
    screens: theme.screens ?? {},
    cssVariables: vars
  }
}
