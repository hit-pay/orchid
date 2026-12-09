/**
 * OrchidUI component catalog — loads the generated docs (`npm run build:json`)
 * and answers lookups for the MCP tools. No MCP / HTTP code lives here so it
 * can be unit-tested against fixture data.
 *
 * Expected layout under `publicDir`:
 *   json/orchid-core.json, json/orchid-dashboard.json   — component indexes
 *   json/components/<Name>.detail.json                    — props/events/slots/examples
 *   raw/docs/components/<Name>.md                         — full component doc
 *   raw/docs/examples/<Name>-<exampleId>.md               — one example with full code
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

export const PACKAGES = ['@orchidui/core', '@orchidui/dashboard']

const INDEX_FILES = {
  '@orchidui/core': 'json/orchid-core.json',
  '@orchidui/dashboard': 'json/orchid-dashboard.json'
}

const DOCS_BASE_URL = 'https://orchidui.vercel.app'

// ─── String helpers ───────────────────────────────────────────────────────────

/** "Date Picker" / "date-picker" / "OcDatePicker" → "datepicker" (Oc prefix kept). */
export function normalize(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/** Normalized form with a leading "oc" removed, so "OcButton" and "Button" meet. */
function stripOc(n) {
  return n.startsWith('oc') && n.length > 2 ? n.slice(2) : n
}

/** "WithCustomCells" / "with_custom cells" → "with-custom-cells" */
export function kebab(s) {
  return String(s ?? '')
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_./]+/g, '-')
    .replace(/-+/g, '-')
    .toLowerCase()
}

function levenshtein(a, b) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

/**
 * Split a query into words. Each word keeps its original form plus a lightly
 * stemmed one ("tabs" → ["tabs", "tab"]) so plurals match without "tabs"
 * turning into a prefix of "table".
 */
function tokenize(query) {
  const words = String(query ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  // "OcButton" → ["oc", "button"]: the "oc" prefix carries no meaning
  if (words.length > 1 && words[0] === 'oc') words.shift()
  const seen = new Set()
  const tokens = []
  for (const w of words) {
    if (seen.has(w)) continue
    seen.add(w)
    const variants = [w]
    if (w.length > 3 && w.endsWith('s')) variants.push(w.slice(0, -1))
    tokens.push(variants)
  }
  return tokens
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf-8'))
}

function readText(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null
}

// ─── Markdown sections ────────────────────────────────────────────────────────

export const SECTIONS = ['overview', 'examples', 'api', 'props', 'events', 'slots', 'rules']
const API_SUBSECTIONS = { props: 'Props', events: 'Events', slots: 'Slots', rules: 'Rules' }

/**
 * Split a component doc into its parts:
 *   { header, h2: { Examples: '...', API: '...' }, api: { Props: '...', ... } }
 */
export function splitDoc(md) {
  const lines = md.split('\n')
  const header = []
  const h2 = {}
  const api = {}
  let curH2 = null
  let curH3 = null

  for (const line of lines) {
    if (line.startsWith('## ')) {
      curH2 = line.slice(3).trim()
      curH3 = null
      h2[curH2] = [line]
      continue
    }
    if (!curH2) {
      header.push(line)
      continue
    }
    h2[curH2].push(line)
    if (curH2 === 'API') {
      if (line.startsWith('### ')) {
        curH3 = line.slice(4).trim()
        api[curH3] = [line]
      } else if (curH3) {
        api[curH3].push(line)
      }
    }
  }

  const join = (obj) =>
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v.join('\n').trim()]))
  return { header: header.join('\n').trim(), h2: join(h2), api: join(api) }
}

/**
 * Return only the requested sections of a component doc. The header (title,
 * description, import line, use-for) is always kept. A requested section that
 * does not exist is reported explicitly so the agent does not keep asking.
 */
export function extractSections(md, sections) {
  if (!sections?.length) return md
  const wanted = new Set(sections.map((s) => s.toLowerCase()))
  const doc = splitDoc(md)
  const out = [doc.header]

  if (wanted.has('examples')) {
    out.push(doc.h2.Examples ?? '## Examples\n\n_No examples documented for this component._')
  }

  if (wanted.has('api')) {
    out.push(doc.h2.API ?? '## API\n\n_No API documented for this component._')
  } else {
    const subs = Object.keys(API_SUBSECTIONS).filter((k) => wanted.has(k))
    if (subs.length) {
      const parts = ['## API']
      for (const key of subs) {
        const title = API_SUBSECTIONS[key]
        parts.push(doc.api[title] ?? `### ${title}\n\n_This component has no ${key}._`)
      }
      out.push(parts.join('\n\n'))
    }
  }

  return out.join('\n\n') + '\n'
}

// ─── Catalog ──────────────────────────────────────────────────────────────────

export const GUIDE_TOPICS = ['setup', 'conventions']

/** Words agents search for → parts of icon names that exist in the OrchidUI set. */
const ICON_SYNONYMS = {
  close: ['x'],
  cancel: ['x'],
  dismiss: ['x'],
  cross: ['x'],
  times: ['x'],
  delete: ['bin'],
  remove: ['bin', 'minus'],
  trash: ['bin'],
  edit: ['pencil'],
  rename: ['pencil'],
  settings: ['setting'],
  gear: ['setting'],
  config: ['setting'],
  info: ['information'],
  help: ['question'],
  clock: ['time'],
  mail: ['email'],
  cart: ['shopping_cart'],
  save: ['floppy'],
  more: ['dots-vertical'],
  kebab: ['dots-vertical'],
  options: ['dots-vertical'],
  hamburger: ['menu'],
  error: ['warning', 'alert', 'exclamation'],
  danger: ['warning', 'alert'],
  success: ['check'],
  done: ['check'],
  ok: ['check'],
  tick: ['check'],
  add: ['plus'],
  create: ['plus'],
  new: ['plus', 'new'],
  show: ['eye-open'],
  visible: ['eye-open'],
  hide: ['eye-close'],
  hidden: ['eye-close'],
  date: ['calendar'],
  money: ['dollar', 'coin'],
  payment: ['bank-card', 'dollar', 'payment-methods'],
  card: ['bank-card', 'product-card'],
  profile: ['user'],
  person: ['user'],
  account: ['user'],
  team: ['users'],
  globe: ['earth', 'world'],
  language: ['earth'],
  reload: ['refresh'],
  sync: ['refresh'],
  attach: ['link'],
  url: ['link', 'external-link'],
  map: ['location', 'pin-map'],
  pin: ['pin-map', 'location'],
  dropdown: ['chevron-down', 'triangle-down'],
  expand: ['chevron-down'],
  collapse: ['chevron-up'],
  back: ['backward', 'chevron-left', 'arrow-left'],
  next: ['forward', 'chevron-right', 'arrow-right'],
  previous: ['backward', 'chevron-left'],
  drag: ['draggable'],
  sort: ['sort', 'arrows'],
  image: ['image', 'no-image'],
  photo: ['image'],
  picture: ['image'],
  file: ['document', 'file-extension'],
  doc: ['document'],
  dark: ['moon'],
  light: ['sun'],
  star: ['sparkle'],
  magic: ['sparkle'],
  ai: ['sparkle'],
  phone: ['phone', 'cellphone'],
  mobile: ['cellphone'],
  message: ['chat', 'send'],
  shipping: ['truck'],
  delivery: ['truck'],
  lock: ['safe-lock', 'key'],
  password: ['key', 'safe-lock'],
  security: ['safe-lock', 'key'],
  invoice: ['receipt', 'invoice'],
  shop: ['store', 'shopping_cart'],
  home: ['store', 'layout']
}
const DEFAULT_GUIDES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../guides')

export function loadCatalog(publicDir, { guidesDir = DEFAULT_GUIDES_DIR } = {}) {
  const jsonDir = path.join(publicDir, 'json/components')
  const rawComponentsDir = path.join(publicDir, 'raw/docs/components')
  const rawExamplesDir = path.join(publicDir, 'raw/docs/examples')

  const missing = Object.values(INDEX_FILES)
    .map((f) => path.join(publicDir, f))
    .filter((f) => !fs.existsSync(f))
  if (missing.length) {
    throw new Error(
      `OrchidUI docs not found (${missing.join(', ')}). Run \`npm run build:json\` from the repo root first.`
    )
  }

  const meta = {}
  const components = []
  for (const pkg of PACKAGES) {
    const index = readJson(path.join(publicDir, INDEX_FILES[pkg]))
    meta[pkg] = { total: index.total, generatedAt: index.generatedAt }
    for (const c of index.components) components.push({ ...c, package: pkg })
  }

  // Exact (normalized) names win over "Oc"-stripped aliases.
  const byKey = new Map()
  for (const c of components) byKey.set(normalize(c.name), c)
  for (const c of components) {
    const alias = stripOc(normalize(c.name))
    if (!byKey.has(alias)) byKey.set(alias, c)
  }

  const detailCache = new Map()
  function getDetail(comp) {
    if (!detailCache.has(comp.name)) {
      const f = path.join(jsonDir, `${comp.name}.detail.json`)
      detailCache.set(comp.name, fs.existsSync(f) ? readJson(f) : null)
    }
    return detailCache.get(comp.name)
  }

  /** Accepts "Button", "button", "OcButton", "oc-button", "Date Picker"… */
  function resolveComponent(input) {
    const n = normalize(input)
    if (!n) return null
    return byKey.get(n) ?? byKey.get(stripOc(n)) ?? null
  }

  /** Closest component names for a failed lookup. */
  function suggestComponents(input, limit = 5) {
    const n = stripOc(normalize(input))
    if (!n) return []
    const scored = components.map((c) => {
      const cn = stripOc(normalize(c.name))
      let score = levenshtein(n, cn)
      if (cn.includes(n) || n.includes(cn)) score -= 3
      return { name: c.name, score }
    })
    const searchHits = search({ query: input, limit }).results.map((r) => r.name)
    const fuzzy = scored
      .sort((a, b) => a.score - b.score)
      .filter((s) => s.score <= Math.max(3, Math.floor(n.length / 2)))
      .map((s) => s.name)
    return [...new Set([...fuzzy, ...searchHits])].slice(0, limit)
  }

  function importStatement(comp) {
    return `import { ${comp.name} } from '${comp.package}'`
  }

  /**
   * Ranked search. Multi-word queries are tokenized ("date picker" finds
   * DatePicker); results that match more words rank higher.
   */
  function search({ query, tags, package: pkg, limit = 10 } = {}) {
    let pool = components
    if (pkg) pool = pool.filter((c) => c.package === pkg)
    if (tags) {
      const wantedTags = tokenize(tags)
      pool = pool.filter((c) =>
        wantedTags.every((variants) =>
          (c.tags ?? []).some((tag) => variants.some((v) => normalize(tag).includes(v)))
        )
      )
    }

    const tokens = tokenize(query)
    if (!tokens.length) {
      const sorted = [...pool]
      return { total: sorted.length, results: limit ? sorted.slice(0, limit) : sorted }
    }

    const compacts = [tokens.map((t) => t[0]).join(''), tokens.map((t) => t.at(-1)).join('')]
    const scored = []
    for (const c of pool) {
      const name = normalize(c.name)
      const bare = stripOc(name)
      const tagList = (c.tags ?? []).map(normalize)
      const useFor = (c.use_for ?? []).join(' ').toLowerCase()
      const desc = (c.description ?? '').toLowerCase()

      let score = 0
      if (compacts.some((q) => bare === q || name === q)) score += 100
      else if (compacts[0].length > 2 && bare.startsWith(compacts[0])) score += 50
      else if (compacts[0].length > 2 && bare.includes(compacts[0])) score += 30

      let matched = 0
      for (const variants of tokens) {
        let best = 0
        for (const t of variants) {
          let s = 0
          if (bare.includes(t)) s += 10
          // "stepper" → Step, "dropdowns" → Dropdown: the name is a prefix of the word
          else if (bare.length >= 4 && t.startsWith(bare)) s += 8
          if (tagList.includes(t)) s += 8
          else if (tagList.some((tag) => tag.includes(t))) s += 4
          if (useFor.includes(t)) s += 3
          if (desc.includes(t)) s += 2
          best = Math.max(best, s)
        }
        if (best) matched++
        score += best
      }
      if (!score) continue
      // Prefer components that match every word of the query.
      if (matched === tokens.length) score += 20 * tokens.length
      scored.push({ c, score })
    }

    scored.sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name))
    const results = scored.map((s) => s.c)
    return { total: results.length, results: limit ? results.slice(0, limit) : results }
  }

  function getComponentDoc(comp) {
    return readText(path.join(rawComponentsDir, `${comp.name}.md`))
  }

  // ── Examples ────────────────────────────────────────────────────────────────

  const exampleFiles = fs.existsSync(rawExamplesDir)
    ? fs.readdirSync(rawExamplesDir).filter((f) => f.endsWith('.md'))
    : []
  const exampleSet = new Map(
    exampleFiles.map((f) => [f.slice(0, -3).toLowerCase(), f.slice(0, -3)])
  )

  /** Examples of one component, in documented order, with titles/descriptions. */
  function listExamples(comp) {
    const detail = getDetail(comp)
    const fromDetail = (detail?.examples ?? []).map((e) => ({
      name: `${comp.name}-${e.id}`,
      title: e.title,
      ...(e.description && { description: e.description }),
      ...(e.highlights?.length && { highlights: e.highlights }),
      ...(e.source && { source: e.source })
    }))
    const known = new Set(fromDetail.map((e) => e.name))
    // Any example file on disk not listed in detail.json. Component names never
    // contain "-", so the "<Component>-" prefix cannot match another component.
    const prefix = `${comp.name}-`.toLowerCase()
    const extra = [...exampleSet.values()]
      .filter((n) => n.toLowerCase().startsWith(prefix) && !known.has(n))
      .sort()
      .map((name) => ({ name }))
    return [...fromDetail, ...extra].filter((e) => exampleSet.has(e.name.toLowerCase()))
  }

  /** Every example grouped by component name (only components that have examples). */
  function listAllExamples() {
    const grouped = {}
    for (const c of components) {
      const ex = listExamples(c).map((e) => e.name)
      if (ex.length) grouped[c.name] = ex
    }
    return grouped
  }

  /**
   * Resolve an example reference such as "Button-default", "button-default",
   * "OcButton-Default", "Button/default" or "DataTable WithCustomCells".
   * Only names that exist in the generated catalog are accepted, so user input
   * never becomes a file path.
   */
  function resolveExample(input) {
    const raw = String(input ?? '')
      .trim()
      .replace(/\.md$/i, '')
    if (!raw) return null
    const direct = exampleSet.get(raw.toLowerCase())
    if (direct) return direct

    const m = raw.match(/^([A-Za-z0-9]+)[\s\-_./:]+(.+)$/)
    if (!m) return null
    const comp = resolveComponent(m[1])
    if (!comp) return null
    return exampleSet.get(`${comp.name}-${kebab(m[2])}`.toLowerCase()) ?? null
  }

  function getExample(input) {
    const name = resolveExample(input)
    if (!name) return null
    return { name, markdown: readText(path.join(rawExamplesDir, `${name}.md`)) }
  }

  function suggestExamples(input, limit = 8) {
    const raw = String(input ?? '').trim()
    const compPart = raw.split(/[\s\-_./:]+/)[0]
    const comp = resolveComponent(compPart)
    if (comp)
      return listExamples(comp)
        .slice(0, limit)
        .map((e) => e.name)
    const n = normalize(raw)
    return [...exampleSet.values()]
      .map((name) => ({ name, d: levenshtein(n, normalize(name)) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, limit)
      .map((x) => x.name)
  }

  // ── Optional generated assets (icons, tokens, coverage) ────────────────────

  function readOptionalJson(rel) {
    const f = path.join(publicDir, rel)
    return fs.existsSync(f) ? readJson(f) : null
  }
  const icons = readOptionalJson('json/icons.json')
  const tokens = readOptionalJson('json/tokens.json')
  const coverageList = readOptionalJson('json/coverage.json') ?? []
  const coverageByName = new Map(coverageList.map((c) => [c.name, c]))
  const iconNames = new Set((icons?.icons ?? []).map((i) => i.name))

  function getCoverage(comp) {
    return coverageByName.get(comp.name) ?? null
  }

  /**
   * Icon search. Every query word must appear in the icon name (folder
   * included, case-insensitive), directly or through a common synonym
   * ("close" → x, "delete" → bin). Direct matches rank first.
   */
  function searchIcons({ query, folder, limit = 50 } = {}) {
    if (!icons) return null
    let pool = icons.icons
    if (folder !== undefined) pool = pool.filter((i) => i.folder === folder)
    const words = String(query ?? '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
    if (words.length) {
      const scored = []
      for (const icon of pool) {
        const name = icon.name.toLowerCase()
        const tokens = name.split(/[-/_]/)
        const synonymHit = (syn) => (/[-_]/.test(syn) ? name.includes(syn) : tokens.includes(syn))
        let score = 0
        const all = words.every((w) => {
          let s = 0
          if (tokens.includes(w)) s = 3
          else if (tokens.some((t) => t.startsWith(w))) s = 2
          else if ((ICON_SYNONYMS[w] ?? []).some(synonymHit)) s = 2
          else if (name.includes(w)) s = 1
          score += s
          return s > 0
        })
        if (all) scored.push({ icon, score })
      }
      pool = scored
        .sort(
          (a, b) =>
            b.score - a.score ||
            a.icon.name.length - b.icon.name.length ||
            a.icon.name.localeCompare(b.icon.name)
        )
        .map((x) => x.icon)
    }
    return { total: pool.length, icons: limit ? pool.slice(0, limit) : pool }
  }

  function iconFolders() {
    const counts = {}
    for (const i of icons?.icons ?? []) counts[i.folder] = (counts[i.folder] ?? 0) + 1
    return counts
  }

  /** Icon names an example references that are not in the icon set. */
  function unknownIconsIn(markdown) {
    if (!icons) return []
    const found = new Set()
    for (const m of markdown.matchAll(/<Icon\b[^>]*?\sname="([^"{}]+)"/g)) found.add(m[1])
    for (const m of markdown.matchAll(/\s(?:left-icon|right-icon|icon)="([^"{}]+)"/g))
      found.add(m[1])
    for (const m of markdown.matchAll(/\b(?:leftIcon|rightIcon|icon)\s*:\s*'([a-z0-9/_-]+)'/g))
      found.add(m[1])
    return [...found].filter((n) => !iconNames.has(n) && !/^(true|false)$/.test(n))
  }

  // ── Where each component appears in other components' examples ─────────────

  const appearsIn = new Map()
  for (const file of exampleFiles) {
    const exampleName = file.slice(0, -3)
    const owner = exampleName.split('-')[0]
    const md = fs.readFileSync(path.join(rawExamplesDir, file), 'utf-8')
    for (const m of md.matchAll(/<([A-Z][A-Za-z0-9]+)[\s/>]/g)) {
      const comp = byKey.get(normalize(m[1]))
      if (!comp || comp.name !== m[1] || comp.name === owner) continue
      if (!appearsIn.has(comp.name)) appearsIn.set(comp.name, new Set())
      appearsIn.get(comp.name).add(exampleName)
    }
  }

  /** Examples of *other* components that use this one. */
  function examplesUsing(comp) {
    return [...(appearsIn.get(comp.name) ?? [])].sort()
  }

  // ── Guides ──────────────────────────────────────────────────────────────────

  function getGuide(topic) {
    return readText(path.join(guidesDir, `${topic}.md`))
  }

  return {
    components,
    meta,
    docsBaseUrl: DOCS_BASE_URL,
    icons,
    tokens,
    getCoverage,
    searchIcons,
    iconFolders,
    unknownIconsIn,
    examplesUsing,
    getGuide,
    resolveComponent,
    suggestComponents,
    importStatement,
    search,
    getDetail,
    getComponentDoc,
    listExamples,
    listAllExamples,
    resolveExample,
    getExample,
    suggestExamples
  }
}
