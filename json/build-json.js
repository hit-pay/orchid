/**
 * Build static component documentation JSON into /public/json/ (read by
 * generate-llms.mjs and the MCP server).
 *
 * Output:
 *   orchid-core.json, orchid-dashboard.json — component index (description, tags, kind,
 *                                             use_for, understand_with, related, parts, used_by)
 *   components/<Name>.detail.json           — props/events/slots/rules + example manifest
 *   components/<Name>.<id>.json             — one example with full code
 *   icons.json                              — every valid <Icon name="…"> value
 *   tokens.json                             — Tailwind theme / design tokens with resolved values
 *   coverage.json                           — per-component docs coverage
 */

import { createCheckerByJson } from 'vue-component-meta'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

import {
  TAGS,
  DESCRIPTIONS,
  CORE_COMPONENT_NAMES,
  DASHBOARD_COMPONENT_NAMES
} from './lib/component-meta.js'
import { parseIndexFile } from './lib/parse-index.js'
import {
  parseStoryOptions,
  parseStoryExamples,
  parseStoryRelatedComponents,
  parseStoryMeta,
  resolveStoryPath
} from './lib/parse-stories.js'
import { buildProps, buildRules, formatDetail, formatExample } from './lib/format-json.js'
import { parseEmitDocs } from './lib/parse-emits.js'
import { buildRelations } from './lib/relations.js'
import { buildIconIndex, buildTokenIndex } from './lib/assets.js'

const SCHEMA_PATCHES = {
  FormBuilder: {
    props: {
      jsonForm: {
        type: 'FormField[]',
        itemShape: {
          name: 'string | Array<{ key: string }>',
          type: 'string — built-in types: Input, NumberInput, TextArea, PhoneInput, CardInput, Select, Checkbox, CheckboxesGroup, RadioGroup, Toggle, DatePicker, TimePicker, RangeInput, Slider, SectionItem, LinkInput, SelectOptions',
          props: 'Record<string, any> — forwarded to the field component',
          defaultValue: 'any — initial value for this field',
          show_if: 'string | string[] — field name(s) that control visibility',
          show_if_value: 'any | any[] — required value(s) of show_if field(s) to show this field',
          show_if_not: 'any — hide this field when show_if field equals this value',
          show_if_min: 'number | string — show this field when show_if field is >= this value'
        }
      }
    },
    events: {
      onUpdate: {
        description:
          'Emitted when any field value changes. The parent component must update values[form.name] = value externally. For range fields (name is an array), each key in form.name corresponds to the matching index in value.',
        type: '(form: FormField, value: any) => void'
      }
    },
    slots: {
      '[type]': {
        description:
          'Dynamic slot for any field type not in the built-in list. The slot name equals the field\'s type string (e.g. use <template #MyWidget> for a field with type: "MyWidget"). Bindings: form (field config object from jsonForm), value (current field value), error (error message string), onUpdate (function(form, value) to emit the change).'
      }
    }
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ORCHID_ROOT = path.resolve(__dirname, '..')
const CORE_ROOT = path.resolve(ORCHID_ROOT, 'packages/core/src')
const DASHBOARD_ROOT = path.resolve(ORCHID_ROOT, 'packages/dashboard/src')
const OUTPUT_DIR = path.resolve(ORCHID_ROOT, 'public/json')
const COMPONENTS_DIR = path.join(OUTPUT_DIR, 'components')

const CORE_ALIASES = {
  '@/orchidui-core': CORE_ROOT,
  '@': CORE_ROOT
}

const DASHBOARD_ALIASES = {
  '@/orchidui-dashboard': DASHBOARD_ROOT,
  '@/orchidui-core': CORE_ROOT,
  '@': DASHBOARD_ROOT
}

function buildTsPaths(aliases) {
  const paths = {}
  for (const [alias, absTarget] of Object.entries(aliases)) {
    const rel = path.relative(ORCHID_ROOT, absTarget)
    paths[alias] = [rel]
    paths[`${alias}/*`] = [`${rel}/*`]
  }
  return paths
}

function createChecker(aliases) {
  return createCheckerByJson(
    ORCHID_ROOT,
    {
      compilerOptions: {
        baseUrl: '.',
        paths: buildTsPaths(aliases)
      },
      include: ['packages/**/*.vue']
    },
    {
      schema: {}
    }
  )
}

const PRETTIER_OPTIONS = {
  parser: 'vue',
  semi: false,
  singleQuote: true,
  printWidth: 100,
  trailingComma: 'none'
}

let prettier = null
try {
  prettier = await import('prettier')
} catch {
  console.warn('  (prettier not installed — example code will not be reformatted)')
}

/**
 * Make an example snippet safe to copy into an app: use the public package
 * names instead of the repo-internal aliases, and normalize formatting
 * (code generated from playground templates is badly indented).
 */
async function finalizeSnippet(snippet) {
  let code = snippet
    .replace(/(['"])@\/orchidui-core\1/g, "'@orchidui/core'")
    .replace(/(['"])@\/orchidui-dashboard\1/g, "'@orchidui/dashboard'")
  if (prettier) {
    try {
      code = (await prettier.format(code, PRETTIER_OPTIONS)).trim()
    } catch {
      // keep unformatted code rather than drop the example
    }
  }
  return code
}

function countUndocumented(record) {
  return Object.values(record ?? {}).filter((x) => !x.description).length
}

async function buildPackageDocs(label, entries, outputFile, packageRoot, aliases, relations) {
  console.log(`\nBuilding ${label}...`)
  console.log(`  Found ${entries.length} exported components`)

  const checker = createChecker(aliases)

  const indexComponents = []
  const coverage = []
  let success = 0
  let failed = 0

  for (const { exportName, vueFilePath } of entries) {
    if (!fs.existsSync(vueFilePath)) {
      console.warn(`  ✗ ${exportName}: file not found`)
      failed++
      continue
    }

    try {
      const meta = checker.getComponentMeta(vueFilePath)
      const storyOptions = parseStoryOptions(vueFilePath)
      const storyMeta = parseStoryMeta(vueFilePath)
      let examples = parseStoryExamples(vueFilePath)
      // No written examples: fall back to the Storybook playground, so every
      // component with a story has at least one copyable snippet.
      if (!examples.length) examples = parseStoryExamples(vueFilePath, { playgroundsOnly: true })
      for (const example of examples) {
        example.code.snippet = await finalizeSnippet(example.code.snippet)
      }
      const related = parseStoryRelatedComponents(vueFilePath, exportName)
      const { parts, used_by } = relations.get(exportName) ?? { parts: [], used_by: [] }

      const props = buildProps(meta, storyOptions)
      const rules = buildRules(props)

      const storyFilePath = resolveStoryPath(vueFilePath)
      const detail = formatDetail(
        exportName,
        storyFilePath,
        packageRoot,
        props,
        meta,
        rules,
        examples,
        SCHEMA_PATCHES[exportName],
        parseEmitDocs(vueFilePath)
      )

      fs.writeFileSync(
        path.join(COMPONENTS_DIR, `${exportName}.detail.json`),
        JSON.stringify(detail)
      )

      for (const example of examples) {
        fs.writeFileSync(
          path.join(COMPONENTS_DIR, `${exportName}.${example.id}.json`),
          JSON.stringify(formatExample(exportName, example))
        )
      }

      const hasStory = Boolean(storyFilePath)
      indexComponents.push({
        name: exportName,
        description:
          storyMeta.description ?? DESCRIPTIONS[exportName] ?? `OrchidUI ${exportName} component.`,
        tags: storyMeta.keywords ?? TAGS[exportName] ?? [],
        kind: storyMeta.kind,
        ...(storyMeta.use_for?.length && { use_for: storyMeta.use_for }),
        ...(storyMeta.understand_with?.length && { understand_with: storyMeta.understand_with }),
        ...(related?.length && { related }),
        ...(parts.length && { parts }),
        ...(used_by.length && { used_by })
      })

      coverage.push({
        name: exportName,
        hasStory,
        examples: examples.filter((e) => e.source !== 'playground').length,
        playgroundExamples: examples.filter((e) => e.source === 'playground').length,
        hasUseFor: Boolean(storyMeta.use_for?.length),
        props: Object.keys(detail.props).length,
        propsUndocumented: countUndocumented(detail.props),
        events: Object.keys(detail.events).length,
        eventsUndocumented: countUndocumented(detail.events),
        slots: Object.keys(detail.slots).length,
        slotsUndocumented: countUndocumented(detail.slots)
      })

      console.log(`  ✓ ${exportName}`)
      success++
    } catch (err) {
      console.warn(`  ✗ ${exportName}: ${err.message}`)
      failed++
    }
  }

  checker.close?.()

  const index = {
    version: '1.0',
    library: label === 'orchid-core' ? '@orchidui/core' : '@orchidui/dashboard',
    generatedAt: new Date().toISOString().split('T')[0],
    total: indexComponents.length,
    components: indexComponents
  }

  fs.writeFileSync(outputFile, JSON.stringify(index))
  console.log(`  → ${outputFile} (${success} components, ${failed} failed)`)
  return coverage
}

function uniqueEntries(indexPath, aliases) {
  const seen = new Set()
  return parseIndexFile(indexPath, aliases)
    .filter(({ exportName }) => !seen.has(exportName) && seen.add(exportName))
    .map((e) => ({ ...e, aliases }))
}

function printCoverage(coverage) {
  const n = coverage.length
  const sum = (key) => coverage.reduce((acc, c) => acc + c[key], 0)
  const count = (fn) => coverage.filter(fn).length
  console.log('\nDocs coverage (what AI agents get):')
  console.log(`  components with written examples:     ${count((c) => c.examples > 0)}/${n}`)
  console.log(
    `  components with only playground code:  ${count((c) => !c.examples && c.playgroundExamples > 0)}`
  )
  console.log(
    `  components with no example code:       ${count((c) => !c.examples && !c.playgroundExamples)}`
  )
  console.log(`  components without a stories file:     ${count((c) => !c.hasStory)}`)
  console.log(`  components without use_for:            ${count((c) => !c.hasUseFor)}`)
  console.log(`  props without description:             ${sum('propsUndocumented')}/${sum('props')}`)
  console.log(`  events without description:            ${sum('eventsUndocumented')}/${sum('events')}`)
  console.log(`  slots without description:             ${sum('slotsUndocumented')}/${sum('slots')}`)
}

async function main() {
  // Start from an empty output folder so removed components/examples do not linger
  fs.rmSync(COMPONENTS_DIR, { recursive: true, force: true })
  fs.mkdirSync(COMPONENTS_DIR, { recursive: true })

  const coreEntries = uniqueEntries(path.join(CORE_ROOT, 'index.js'), CORE_ALIASES)
  const dashboardEntries = uniqueEntries(path.join(DASHBOARD_ROOT, 'index.js'), DASHBOARD_ALIASES)

  // sfc-builder decides which imports a generated example needs from these sets;
  // keep them in sync with what the packages really export.
  for (const e of coreEntries) CORE_COMPONENT_NAMES.add(e.exportName)
  for (const e of dashboardEntries) DASHBOARD_COMPONENT_NAMES.add(e.exportName)

  const relations = buildRelations([...coreEntries, ...dashboardEntries])

  const coverage = [
    ...(await buildPackageDocs(
      'orchid-core',
      coreEntries,
      path.join(OUTPUT_DIR, 'orchid-core.json'),
      CORE_ROOT,
      CORE_ALIASES,
      relations
    )),
    ...(await buildPackageDocs(
      'orchid-dashboard',
      dashboardEntries,
      path.join(OUTPUT_DIR, 'orchid-dashboard.json'),
      DASHBOARD_ROOT,
      DASHBOARD_ALIASES,
      relations
    ))
  ]

  const icons = buildIconIndex(path.join(ORCHID_ROOT, 'public/icons/orchidui'))
  fs.writeFileSync(path.join(OUTPUT_DIR, 'icons.json'), JSON.stringify(icons))
  console.log(`\nIcons: ${icons.total}`)

  const tokens = buildTokenIndex(
    path.join(ORCHID_ROOT, 'tailwind.config.js'),
    path.join(ORCHID_ROOT, 'src/scss/main.scss')
  )
  fs.writeFileSync(path.join(OUTPUT_DIR, 'tokens.json'), JSON.stringify(tokens))
  console.log(`Design tokens: ${Object.keys(tokens.colors).length} colors`)

  fs.writeFileSync(path.join(OUTPUT_DIR, 'coverage.json'), JSON.stringify(coverage))
  printCoverage(coverage)

  console.log('\nDone.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
