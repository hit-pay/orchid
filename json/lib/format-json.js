import path from 'path'
import { DESCRIPTIONS } from './component-meta.js'

/**
 * Storybook autodocs URL. Storybook derives the id from the *stories* file path
 * (e.g. Form/DatePicker/OcDatePicker.stories.js → form-datepicker-ocdatepicker),
 * so components without a stories file have no docs page → null.
 */
export function storybookUrl(storyFilePath, packageRoot) {
  if (!storyFilePath) return null
  const rel = path.relative(packageRoot, storyFilePath)
  const withoutExt = rel.replace(/\.stories\.[jt]sx?$/, '')
  const parts = withoutExt.split(path.sep)
  // Storybook drops a file name that repeats its folder: Foo/Foo.stories.js → "foo"
  if (parts.length > 1 && parts.at(-1).toLowerCase() === parts.at(-2).toLowerCase()) parts.pop()
  const slug = parts.join('-').toLowerCase()
  return `https://orchidui.vercel.app/storybook/?path=/docs/${slug}--docs`
}

function extractEnumValues(schema) {
  if (!schema || typeof schema === 'string' || schema.kind !== 'enum') return null
  if (!schema.schema?.length) return null
  const literals = schema.schema.filter(
    (s) =>
      typeof s === 'string' &&
      ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"')))
  )
  if (!literals.length) return null
  return literals.map((s) => s.slice(1, -1))
}

export function buildProps(meta, storyOptions) {
  const props = {}
  for (const prop of meta.props ?? []) {
    if (prop.global) continue

    const schemaValues = extractEnumValues(prop.schema)
    const storyValues = storyOptions[prop.name]?.length > 0 ? storyOptions[prop.name] : null
    const values = schemaValues ?? storyValues

    const type = values ? 'enum' : prop.type || 'any'

    const p = { type, required: prop.required ?? false }

    if (prop.default !== undefined && prop.default !== 'undefined') {
      p.default = prop.default.replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1')
    }
    if (values) p.values = values
    if (prop.description) p.description = prop.description
    if (prop.tags?.length) {
      const deprecated = prop.tags.find((t) => t.name === 'deprecated')
      if (deprecated) p.deprecated = deprecated.text || true
    }

    props[prop.name] = p
  }
  return props
}

export function buildRules(props) {
  const rules = []
  const required = Object.entries(props)
    .filter(([, p]) => p.required)
    .map(([n]) => n)
  if (required.length) rules.push(`Required props: ${required.join(', ')}`)
  for (const [name, prop] of Object.entries(props)) {
    if (prop.type === 'enum') rules.push(`"${name}" must be one of: ${prop.values.join(', ')}`)
  }
  return rules
}

export function formatDetail(
  exportName,
  storyFilePath,
  packageRoot,
  props,
  meta,
  rules,
  examples,
  patches,
  emitDocs = {}
) {
  const events = {}
  for (const e of meta.events ?? []) {
    // Object-syntax emits only expose a generic `(event, ...args: any[])` signature — no type info, so omit it.
    const hasRealType = e.signature && !/\.\.\.args: any\[\]/.test(e.signature)
    events[e.name] = {
      description: e.description || emitDocs[e.name] || '',
      ...(hasRealType ? { type: e.signature } : {})
    }
  }
  // Events vue-component-meta missed but declared in defineEmits
  for (const [name, description] of Object.entries(emitDocs)) {
    if (!events[name]) events[name] = { description }
  }

  const slots = {}
  for (const s of meta.slots ?? []) {
    slots[s.name] = {
      description: s.description || '',
      ...(s.type && s.type !== '(props?: {}) => any' ? { type: s.type } : {})
    }
  }

  const exampleManifest = examples.map(({ id, title, description, highlights, source }) => ({
    id,
    title,
    ...(description && { description }),
    ...(highlights?.length && { highlights }),
    ...(source && { source })
  }))

  const detail = {
    name: exportName,
    storybook: storybookUrl(storyFilePath, packageRoot),
    props,
    events,
    slots,
    rules,
    examples: exampleManifest
  }

  if (!patches) return detail

  if (patches.props) {
    for (const [name, patch] of Object.entries(patches.props)) {
      detail.props[name] = { ...(detail.props[name] ?? {}), ...patch }
    }
  }
  if (patches.events) {
    for (const [name, patch] of Object.entries(patches.events)) {
      detail.events[name] = { ...(detail.events[name] ?? {}), ...patch }
    }
  }
  if (patches.slots) {
    for (const [name, patch] of Object.entries(patches.slots)) {
      detail.slots[name] = { ...(detail.slots[name] ?? {}), ...patch }
    }
  }

  return detail
}

export function formatExample(exportName, example) {
  return {
    component: exportName,
    id: example.id,
    title: example.title,
    ...(example.description && { description: example.description }),
    ...(example.highlights?.length && { highlights: example.highlights }),
    ...(example.source && { source: example.source }),
    code: example.code
  }
}
