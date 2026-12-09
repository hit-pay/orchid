/**
 * MCP server definition for OrchidUI: server instructions + tools.
 * Transport-agnostic — used by the HTTP server (server.js) and stdio (stdio.js).
 *
 * The original tool names (search-components, get-component,
 * get-component-metadata, list-examples, get-example) are kept stable so
 * existing agent configs keep working; get-guide, search-icons and
 * get-design-tokens add the context that is not tied to one component.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { GUIDE_TOPICS, PACKAGES, SECTIONS, extractSections } from './catalog.js'

export const SERVER_NAME = 'orchidui'
export const SERVER_VERSION = '1.2.0'

export const INSTRUCTIONS = `OrchidUI is HitPay's Vue 3 component library (Tailwind CSS, \`oc-*\` design tokens), published as two npm packages:
- @orchidui/core — forms, inputs, tables, modals, layout, navigation, feedback.
- @orchidui/dashboard — charts, rich text editor, color picker, code block, Lottie.

Recommended workflow:
1. First time in a task: get-guide "conventions" (how props, v-model, events, icons and tokens work). Use get-guide "setup" when installing OrchidUI or when components render unstyled.
2. search-components with a plain-language query ("date picker", "confirm dialog", "paginated table"). Call it with no query to list every component.
3. get-component for the doc of the component you picked (import line, use cases, examples, API, and which components it is built from / used inside). Pass sections (e.g. ["props","examples"]) to keep it small. get-component-metadata gives the same API as JSON.
4. get-example for complete, copy-ready Vue SFC code (list-examples shows the names).
5. search-icons for any icon name, get-design-tokens for oc-* colors, spacing, typography and radius classes.

Rules for writing code with OrchidUI:
- Import with the exact name and package the tools report, e.g. \`import { Button, Modal } from '@orchidui/core'\`. Never import from repo-internal paths (@/orchidui-core, packages/...).
- Use only props, events and slots listed in the docs; do not invent them. Enum props accept only their listed values.
- Icon names must exist in search-icons; an unknown name renders nothing.
- Spacing is non-standard (p-4 = 0.75rem); check get-design-tokens before writing layout classes.
- Prefer adapting a get-example snippet over writing a component from scratch. Examples marked "(playground)" come from Storybook defaults — replace the placeholder values.

Component names are matched case-insensitively; "OcButton", "button" and "Button" all work.`

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
}

function text(t) {
  return { content: [{ type: 'text', text: t }] }
}

function json(value) {
  return text(JSON.stringify(value, null, 2))
}

function error(message) {
  return { content: [{ type: 'text', text: message }], isError: true }
}

function notFoundComponent(catalog, input) {
  const suggestions = catalog.suggestComponents(input)
  return error(
    `Component "${input}" not found.` +
      (suggestions.length ? ` Did you mean: ${suggestions.join(', ')}?` : '') +
      ' Use search-components to find components by what they do.'
  )
}

/** Point example links in docs at the get-example tool instead of a URL the agent cannot fetch. */
function linkExamplesToTool(md) {
  return md
    .replace(
      /\[Full example\]\(https?:\/\/[^)]*\/raw\/docs\/examples\/([^)]+)\.md\)/g,
      'Full code: get-example `$1`'
    )
    .replace(
      /\[([^\]]+)\]\(https?:\/\/[^)]*\/raw\/docs\/examples\/([^)]+)\.md\)/g,
      '$1 (get-example `$2`)'
    )
}

/** Insert the import line right after the doc's description quote. */
function withImportLine(md, importLine) {
  const lines = md.split('\n')
  const quoteIdx = lines.findIndex((l) => l.startsWith('> '))
  const at = quoteIdx === -1 ? 1 : quoteIdx + 1
  lines.splice(at, 0, '', `**Import:** \`${importLine}\``)
  return lines.join('\n')
}

function summary(c, extra = {}) {
  return {
    name: c.name,
    package: c.package,
    description: c.description,
    ...(c.kind === 'composite' && { kind: c.kind }),
    ...(c.tags?.length && { tags: c.tags }),
    ...(c.use_for?.length && { use_for: c.use_for }),
    ...extra
  }
}

function list(names, max) {
  if (names.length <= max) return names.join(', ')
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`
}

/** Context that is not in the generated doc: examples elsewhere, playground note. */
function contextNotes(catalog, comp, { explainMissing = true } = {}) {
  const notes = []
  const examples = catalog.listExamples(comp)
  const usingIt = catalog.examplesUsing(comp)

  if (examples.some((e) => e.source === 'playground')) {
    notes.push(
      'Examples marked "(playground)" are generated from the Storybook playground with default args; replace the placeholder values.'
    )
  }
  if (usingIt.length) {
    notes.push(`Also used in these examples (get-example): ${list(usingIt, 8)}`)
  }
  if (explainMissing && !examples.length && !usingIt.length) {
    notes.push(
      comp.used_by?.length
        ? `No example code exists for ${comp.name}. It is a building block of ${list(comp.used_by, 3)}; prefer that component.`
        : `No example code exists for ${comp.name}. Write it from the props/events/slots below and check get-guide "conventions".`
    )
  }
  return notes
}

function docsCoverage(catalog, comp) {
  const c = catalog.getCoverage(comp)
  if (!c) return undefined
  return {
    has_storybook_page: c.hasStory,
    written_examples: c.examples,
    playground_examples: c.playgroundExamples,
    undocumented: {
      props: `${c.propsUndocumented}/${c.props}`,
      events: `${c.eventsUndocumented}/${c.events}`,
      slots: `${c.slotsUndocumented}/${c.slots}`
    }
  }
}

const TOKEN_CATEGORIES = [
  'colors',
  'spacing',
  'typography',
  'radius',
  'shadow',
  'breakpoints',
  'css-variables'
]

function table(header, rows) {
  return [
    `| ${header.join(' | ')} |`,
    `|${header.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.join(' | ')} |`)
  ].join('\n')
}

function formatTokens(tokens, category) {
  const sections = []
  const want = (c) => (category ? category === c : c !== 'css-variables')

  if (want('colors')) {
    sections.push(
      '## Colors\n\nUse as `text-<name>`, `bg-<name>`, `border-<name>`, e.g. `text-oc-text-400`, `bg-oc-primary-50`. A name without a shade is the default shade.\n\n' +
        table(
          ['Name', 'Value', 'CSS variable'],
          Object.entries(tokens.colors).map(([n, v]) => [
            `\`${n}\``,
            v.value.startsWith('var(')
              ? '⚠️ variable not defined in the reference CSS — avoid'
              : v.value,
            v.var
          ])
        )
    )
  }
  if (want('spacing')) {
    sections.push(
      '## Spacing\n\n**Non-standard scale** for steps 1–9 (applies to p-*, m-*, gap-*, w-*, h-*, …). Other steps keep Tailwind defaults.\n\n' +
        table(
          ['Step', 'Value'],
          Object.entries(tokens.spacing).map(([k, v]) => [`\`${k}\``, v])
        )
    )
  }
  if (want('typography')) {
    sections.push(
      '## Typography\n\nFont sizes (`text-<size>`). Base body text is `text-base` = 0.875rem.\n\n' +
        table(
          ['Class', 'Size', 'Line height'],
          Object.entries(tokens.fontSize).map(([k, v]) => [
            `\`text-${k}\``,
            v.size,
            v.lineHeight ?? ''
          ])
        ) +
        '\n\nFont families: ' +
        Object.entries(tokens.fontFamily)
          .map(([k, v]) => `\`font-${k}\` (${[].concat(v).join(', ')})`)
          .join(', ') +
        '; default body font is Inter (set by the host stylesheet).'
    )
  }
  if (want('radius')) {
    sections.push(
      '## Border radius\n\n' +
        table(
          ['Class', 'Value'],
          Object.entries(tokens.borderRadius).map(([k, v]) => [
            k === 'DEFAULT' ? '`rounded`' : `\`rounded-${k}\``,
            v
          ])
        )
    )
  }
  if (want('shadow')) {
    sections.push(
      '## Shadows\n\n' +
        table(
          ['Class', 'Value'],
          Object.entries(tokens.boxShadow).map(([k, v]) => [`\`shadow-${k}\``, v])
        )
    )
  }
  if (want('breakpoints')) {
    sections.push(
      '## Breakpoints\n\nReplace Tailwind defaults.\n\n' +
        table(
          ['Prefix', 'Min width'],
          Object.entries(tokens.screens).map(([k, v]) => [`\`${k}:\``, v])
        )
    )
  }
  if (want('css-variables')) {
    const vars = Object.entries(tokens.cssVariables)
    sections.push(
      '## CSS variables\n\nThe package CSS uses these but does not define them; the host app must (see get-guide "setup"). Reference values:\n\n```css\n:root {\n' +
        vars.map(([k, v]) => `  ${k}: ${v};`).join('\n') +
        '\n}\n```'
    )
  }
  return sections.join('\n\n')
}

export function createMcpServer(catalog) {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: INSTRUCTIONS }
  )

  // ── search-components ───────────────────────────────────────────────────────
  server.registerTool(
    'search-components',
    {
      title: 'Search OrchidUI components',
      description:
        'Find OrchidUI components by what they do. Start here when you do not know the exact component name. ' +
        'Matches each word of the query against component names, tags, use cases and descriptions, ' +
        'and returns the best matches first. Call with no arguments to list every component (name, package, description). ' +
        'Next step: get-component with one of the returned names.',
      inputSchema: {
        search: z
          .string()
          .optional()
          .describe(
            'Plain-language query, e.g. "date picker", "confirm dialog", "upload file", "bar chart". Omit to list all components.'
          ),
        tags: z
          .string()
          .optional()
          .describe('Only return components with this tag, e.g. "form", "table", "chart".'),
        package: z.enum(PACKAGES).optional().describe('Only return components from this package.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe(
            'Maximum results. Default 10 for a query, all components when no query is given.'
          )
      },
      annotations: READ_ONLY
    },
    async ({ search, tags, package: pkg, limit }) => {
      const hasQuery = Boolean(search?.trim())
      const effectiveLimit = limit ?? (hasQuery ? 10 : 0)
      const { total, results } = catalog.search({
        query: search,
        tags,
        package: pkg,
        limit: effectiveLimit
      })

      if (!hasQuery) {
        return json({
          total,
          components: results.map((c) => ({
            name: c.name,
            package: c.package,
            description: c.description
          })),
          next: 'Call get-component with a name for its full documentation.'
        })
      }

      if (!total) {
        return json({
          query: search,
          total: 0,
          results: [],
          hint: 'No match. Try fewer or more general words (e.g. "input", "table", "modal"), or call search-components with no arguments to see every component.'
        })
      }

      return json({
        query: search,
        total,
        showing: results.length,
        results: results.map((c) => summary(c)),
        next: 'Call get-component with the best match; increase limit to see more results.'
      })
    }
  )

  // ── get-component ───────────────────────────────────────────────────────────
  server.registerTool(
    'get-component',
    {
      title: 'Get component documentation',
      description:
        'Get the documentation of one OrchidUI component as Markdown: description, import statement, when to use it, ' +
        'which components it is built from / used inside, up to 3 inline code examples, ' +
        'the API (props with types/defaults/allowed values, events, slots, rules), and other examples that use it. ' +
        'Large components (e.g. DataTable) can be 15 KB+; pass sections to fetch only what you need.',
      inputSchema: {
        componentName: z
          .string()
          .min(1)
          .describe(
            'Component name, e.g. "Button", "DataTable", "DatePicker". Case-insensitive; an "Oc" prefix is accepted.'
          ),
        sections: z
          .array(z.enum(SECTIONS))
          .optional()
          .describe(
            'Only return these sections. "overview" = description/import/use cases (always included), ' +
              '"examples" = inline code examples, "api" = props+events+slots+rules, or pick "props", "events", "slots", "rules" individually. Omit for the full doc.'
          )
      },
      annotations: READ_ONLY
    },
    async ({ componentName, sections }) => {
      const comp = catalog.resolveComponent(componentName)
      if (!comp) return notFoundComponent(catalog, componentName)

      let md = catalog.getComponentDoc(comp)
      if (!md)
        return error(
          `Documentation for "${comp.name}" is missing. Try get-component-metadata instead.`
        )

      md = withImportLine(md, catalog.importStatement(comp))
      if (sections?.length) md = extractSections(md, sections)
      md = linkExamplesToTool(md)

      const examples = catalog.listExamples(comp).map((e) => e.name)
      // The generated doc already explains a missing example; only add what it lacks.
      const footer = [
        ...(examples.length ? [`All examples (get-example): ${examples.join(', ')}`] : []),
        ...contextNotes(catalog, comp, { explainMissing: !md.includes('No standalone example') })
      ]
      if (!footer.length) return text(md)
      return text(md.trimEnd() + '\n\n---\n\n' + footer.join('\n\n'))
    }
  )

  // ── get-component-metadata ──────────────────────────────────────────────────
  server.registerTool(
    'get-component-metadata',
    {
      title: 'Get component API as JSON',
      description:
        'Get the structured API of one OrchidUI component as JSON: props (type, required, default, allowed values, description), ' +
        'events, slots (with scoped-slot bindings in `type`), rules, the import statement, built_from / used_inside relations, ' +
        'example names, and docs_coverage (how much of the API is documented). No code. ' +
        'Use this to check exact prop names/values before writing code; use get-component for prose docs with examples.',
      inputSchema: {
        componentName: z
          .string()
          .min(1)
          .describe('Component name, e.g. "Select". Case-insensitive; an "Oc" prefix is accepted.')
      },
      annotations: READ_ONLY
    },
    async ({ componentName }) => {
      const comp = catalog.resolveComponent(componentName)
      if (!comp) return notFoundComponent(catalog, componentName)

      const detail = catalog.getDetail(comp)
      if (!detail)
        return error(`Metadata for "${comp.name}" is missing. Try get-component instead.`)

      return json({
        name: comp.name,
        package: comp.package,
        import: catalog.importStatement(comp),
        description: comp.description,
        ...(comp.understand_with?.length && { understand_with: comp.understand_with }),
        ...(comp.related?.length && { related: comp.related }),
        ...(comp.parts?.length && { built_from: comp.parts }),
        ...(comp.used_by?.length && { used_inside: comp.used_by }),
        storybook: detail.storybook ?? null,
        props: detail.props ?? {},
        events: detail.events ?? {},
        slots: detail.slots ?? {},
        rules: detail.rules ?? [],
        examples: catalog.listExamples(comp).map((e) => e.name),
        examples_using_it: catalog.examplesUsing(comp).slice(0, 10),
        docs_coverage: docsCoverage(catalog, comp)
      })
    }
  )

  // ── list-examples ───────────────────────────────────────────────────────────
  server.registerTool(
    'list-examples',
    {
      title: 'List code examples',
      description:
        "List the code examples available for get-example. With componentName: that component's examples with title, " +
        'description and key points. Without: every example name grouped by component.',
      inputSchema: {
        componentName: z
          .string()
          .optional()
          .describe('Component name, e.g. "Select". Case-insensitive. Omit to list all examples.')
      },
      annotations: READ_ONLY
    },
    async ({ componentName }) => {
      if (!componentName?.trim()) {
        const grouped = catalog.listAllExamples()
        return json({
          total: Object.values(grouped).reduce((n, list) => n + list.length, 0),
          examples: grouped,
          next: 'Call get-example with an example name, e.g. "Button-default".'
        })
      }

      const comp = catalog.resolveComponent(componentName)
      if (!comp) return notFoundComponent(catalog, componentName)

      const examples = catalog.listExamples(comp)
      if (!examples.length) {
        const usingIt = catalog.examplesUsing(comp)
        return json({
          component: comp.name,
          examples: [],
          ...(usingIt.length && { examples_using_it: usingIt }),
          hint: usingIt.length
            ? `"${comp.name}" has no examples of its own, but the examples above use it.`
            : contextNotes(catalog, comp).join(' ')
        })
      }
      return json({
        component: comp.name,
        examples,
        next: 'Call get-example with one of these names.'
      })
    }
  )

  // ── get-example ─────────────────────────────────────────────────────────────
  server.registerTool(
    'get-example',
    {
      title: 'Get example code',
      description:
        'Get one complete, runnable Vue 3 SFC example (Markdown with a ```vue block) showing how to use an OrchidUI component. ' +
        'Example names have the form "<Component>-<example-id>", e.g. "Button-default", "Select-multi-select", "DataTable-basic". ' +
        'Use list-examples or get-component to see the available names.',
      inputSchema: {
        exampleName: z
          .string()
          .min(1)
          .describe('Example name, e.g. "Select-multi-select". Case-insensitive.')
      },
      annotations: READ_ONLY
    },
    async ({ exampleName }) => {
      const ex = catalog.getExample(exampleName)
      if (!ex?.markdown) {
        const suggestions = catalog.suggestExamples(exampleName)
        return error(
          `Example "${exampleName}" not found.` +
            (suggestions.length ? ` Available: ${suggestions.join(', ')}.` : '') +
            ' Use list-examples to see every example name.'
        )
      }
      const unknownIcons = catalog.unknownIconsIn(ex.markdown)
      const warning = unknownIcons.length
        ? `\n> ⚠️ This example uses icon names that are not in the OrchidUI icon set and will render nothing: ${unknownIcons.map((n) => `\`${n}\``).join(', ')}. Pick real names with search-icons.\n`
        : ''
      return text(ex.markdown.trimEnd() + '\n' + warning)
    }
  )

  // ── get-guide ───────────────────────────────────────────────────────────────
  server.registerTool(
    'get-guide',
    {
      title: 'Get an OrchidUI guide',
      description:
        'Library-wide guidance that is not tied to one component. ' +
        '"conventions": how to use props (is* booleans, enums), v-model, events, slots, icons, tokens and which component to prefer — read once before writing OrchidUI code. ' +
        '"setup": install, imports, stylesheet, required CSS variables, <Theme> wrapper, serving icon SVGs, Tailwind config — read when adding OrchidUI to an app or when components render unstyled or icons are missing.',
      inputSchema: {
        topic: z.enum(GUIDE_TOPICS).describe('Which guide: "conventions" or "setup".')
      },
      annotations: READ_ONLY
    },
    async ({ topic }) => {
      const md = catalog.getGuide(topic)
      return md ? text(md) : error(`Guide "${topic}" is missing from the server.`)
    }
  )

  // ── search-icons ────────────────────────────────────────────────────────────
  server.registerTool(
    'search-icons',
    {
      title: 'Search icon names',
      description:
        'Find valid icon names for <Icon name="…" /> and icon props such as left-icon / right-icon. ' +
        'Only names returned here exist; any other name renders nothing. ' +
        'Matches words in the icon name (e.g. "arrow", "chevron down", "copy"). Call with no query to list every icon.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe(
            'Words to look for in the icon name, e.g. "arrow", "close", "upload". Omit to list all.'
          ),
        folder: z
          .string()
          .optional()
          .describe(
            'Only icons in this sub-folder, e.g. "flags", "payment-methods", "text-editor". Use "" for the main set. Icons in a folder are referenced with the folder, e.g. name="flags/sg".'
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(500)
          .optional()
          .describe('Maximum results. Default 50, or all when no query.')
      },
      annotations: READ_ONLY
    },
    async ({ query, folder, limit }) => {
      const hasQuery = Boolean(query?.trim())
      const result = catalog.searchIcons({ query, folder, limit: limit ?? (hasQuery ? 50 : 0) })
      if (!result) return error('Icon index is missing. Run `npm run build:json` on the server.')
      const body = {
        ...(hasQuery && { query }),
        total: result.total,
        icons: result.icons.map((i) => i.name),
        usage: '<Icon name="NAME" />  or  <Button left-icon="NAME" />',
        ...(!hasQuery && folder === undefined && { folders: catalog.iconFolders() })
      }
      if (!result.total) {
        body.hint =
          'No icon name contains those words. Try a shorter word (e.g. "arrow" instead of "arrow-left-circle"), or omit query to see all icons.'
      }
      return json(body)
    }
  )

  // ── get-design-tokens ───────────────────────────────────────────────────────
  server.registerTool(
    'get-design-tokens',
    {
      title: 'Get design tokens',
      description:
        'OrchidUI design tokens as Tailwind classes with their values: oc-* colors, the (non-standard) spacing scale, ' +
        'font sizes, border radius, shadows and breakpoints. Use before writing layout or styling classes around OrchidUI components. ' +
        '"css-variables" returns the --oc-* variables the host app must define.',
      inputSchema: {
        category: z
          .enum(TOKEN_CATEGORIES)
          .optional()
          .describe('Only this category. Omit for all categories except css-variables.')
      },
      annotations: READ_ONLY
    },
    async ({ category }) => {
      if (!catalog.tokens)
        return error('Token index is missing. Run `npm run build:json` on the server.')
      return text(formatTokens(catalog.tokens, category))
    }
  )

  return server
}
