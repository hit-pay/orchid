/**
 * End-to-end: a real MCP client talks to the server over an in-memory
 * transport, exactly as an AI agent would.
 */
import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { loadCatalog } from '../lib/catalog.js'
import { createMcpServer } from '../lib/mcp.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function connect(publicDir) {
  const server = createMcpServer(loadCatalog(publicDir))
  const client = new Client({ name: 'test', version: '1' })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(a), client.connect(b)])
  return client
}

const textOf = (r) => r.content.map((c) => c.text).join('\n')

describe('MCP server (fixtures)', () => {
  let client
  before(async () => (client = await connect(path.join(__dirname, 'fixtures/public'))))
  after(() => client.close())

  test('publishes usage instructions for agents', () => {
    const instructions = client.getInstructions()
    assert.match(instructions, /search-components/)
    assert.match(instructions, /@orchidui\/core/)
  })

  test('exposes the stable tools plus guide/icon/token tools, all read-only and described', async () => {
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map((t) => t.name).sort(), [
      'get-component',
      'get-component-metadata',
      'get-design-tokens',
      'get-example',
      'get-guide',
      'list-examples',
      'search-components',
      'search-icons'
    ])
    for (const t of tools) {
      assert.ok(t.description.length > 80, `${t.name} description too short`)
      assert.equal(t.annotations?.readOnlyHint, true, `${t.name} readOnlyHint`)
      for (const [prop, schema] of Object.entries(t.inputSchema.properties ?? {})) {
        assert.ok(schema.description, `${t.name}.${prop} has no description`)
      }
    }
  })

  test('search-components ranks and wraps results', async () => {
    const r = await client.callTool({
      name: 'search-components',
      arguments: { search: 'date picker' }
    })
    const body = JSON.parse(textOf(r))
    assert.equal(body.results[0].name, 'DatePicker')
    assert.ok(body.next)
  })

  test('search-components with no query lists the catalog compactly', async () => {
    const body = JSON.parse(
      textOf(await client.callTool({ name: 'search-components', arguments: {} }))
    )
    assert.equal(body.total, 8)
    assert.deepEqual(Object.keys(body.components[0]).sort(), ['description', 'name', 'package'])
  })

  test('get-component returns markdown with import line and tool-based example links', async () => {
    const r = await client.callTool({
      name: 'get-component',
      arguments: { componentName: 'ocbutton' }
    })
    const md = textOf(r)
    assert.ok(!r.isError)
    assert.match(md, /^# Button/)
    assert.match(md, /\*\*Import:\*\* `import \{ Button \} from '@orchidui\/core'`/)
    assert.match(md, /get-example `Button-default`/)
    assert.doesNotMatch(md, /raw\/docs\/examples/)
    assert.match(md, /All examples \(get-example\): Button-default, Button-with-icon/)
  })

  test('get-component with sections', async () => {
    const md = textOf(
      await client.callTool({
        name: 'get-component',
        arguments: { componentName: 'Button', sections: ['props'] }
      })
    )
    assert.match(md, /### Props/)
    assert.doesNotMatch(md, /### Events/)
  })

  test('unknown component is an error with suggestions', async () => {
    const r = await client.callTool({
      name: 'get-component',
      arguments: { componentName: 'Datepickr' }
    })
    assert.equal(r.isError, true)
    assert.match(textOf(r), /Did you mean: .*DatePicker/)
  })

  test('get-component-metadata returns structured JSON with import and examples', async () => {
    const body = JSON.parse(
      textOf(
        await client.callTool({
          name: 'get-component-metadata',
          arguments: { componentName: 'Button' }
        })
      )
    )
    assert.equal(body.import, "import { Button } from '@orchidui/core'")
    assert.deepEqual(body.props.variant.values, ['primary', 'secondary'])
    assert.deepEqual(body.examples, ['Button-default', 'Button-with-icon'])
  })

  test('list-examples per component and overall', async () => {
    const one = JSON.parse(
      textOf(
        await client.callTool({ name: 'list-examples', arguments: { componentName: 'button' } })
      )
    )
    assert.equal(one.examples[0].title, 'Default')
    const none = JSON.parse(
      textOf(
        await client.callTool({ name: 'list-examples', arguments: { componentName: 'DatePicker' } })
      )
    )
    assert.deepEqual(none.examples, [])
    assert.ok(none.hint)
    const all = JSON.parse(textOf(await client.callTool({ name: 'list-examples', arguments: {} })))
    assert.deepEqual(all.examples, { Button: ['Button-default', 'Button-with-icon'] })
  })

  test('get-example returns code; traversal attempts are rejected', async () => {
    const ok = await client.callTool({
      name: 'get-example',
      arguments: { exampleName: 'button-default' }
    })
    assert.match(textOf(ok), /```vue/)
    const bad = await client.callTool({
      name: 'get-example',
      arguments: { exampleName: '../secret' }
    })
    assert.equal(bad.isError, true)
    assert.doesNotMatch(textOf(bad), /SECRET/)
  })
})

describe('MCP server: context tools (fixtures)', () => {
  let client
  before(async () => (client = await connect(path.join(__dirname, 'fixtures/public'))))
  after(() => client.close())

  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args })
    return { r, t: textOf(r) }
  }

  test('get-guide serves both guides', async () => {
    assert.match((await call('get-guide', { topic: 'setup' })).t, /# OrchidUI setup/)
    assert.match((await call('get-guide', { topic: 'conventions' })).t, /v-model/)
  })

  test('search-icons matches words and lists everything without a query', async () => {
    const hit = JSON.parse((await call('search-icons', { query: 'chevron' })).t)
    assert.deepEqual(hit.icons, ['chevron-down'])
    const all = JSON.parse((await call('search-icons', {})).t)
    assert.equal(all.total, 6)
    assert.deepEqual(all.folders, { '': 5, flags: 1 })
    const folder = JSON.parse((await call('search-icons', { folder: 'flags' })).t)
    assert.deepEqual(folder.icons, ['flags/SG'])
    const caseInsensitive = JSON.parse((await call('search-icons', { query: 'sg' })).t)
    assert.deepEqual(caseInsensitive.icons, ['flags/SG'])
    // synonyms match whole name parts: "close" → x, never "tax"
    const close = JSON.parse((await call('search-icons', { query: 'close' })).t)
    assert.deepEqual(close.icons, ['x'])
    const none = JSON.parse((await call('search-icons', { query: 'zzz' })).t)
    assert.equal(none.total, 0)
    assert.ok(none.hint)
  })

  test('get-design-tokens renders categories and flags undefined variables', async () => {
    const spacing = (await call('get-design-tokens', { category: 'spacing' })).t
    assert.match(spacing, /Non-standard scale/)
    assert.match(spacing, /\| `4` \| \.75rem \|/)
    const all = (await call('get-design-tokens', {})).t
    assert.match(all, /`oc-text-400` \| #61667c/)
    assert.match(all, /`oc-primary-600` \| ⚠️/)
    assert.doesNotMatch(all, /## CSS variables/)
    assert.match(
      (await call('get-design-tokens', { category: 'css-variables' })).t,
      /--oc-text-400: #61667c;/
    )
  })

  test('get-example warns about icon names that do not exist', async () => {
    const { t } = await call('get-example', { exampleName: 'Button-default' })
    assert.match(t, /not in the OrchidUI icon set.*`nope`/)
    const ok = (await call('get-example', { exampleName: 'Button-with-icon' })).t
    assert.doesNotMatch(ok, /icon set/)
  })

  test('components point to other examples that use them', async () => {
    const md = (await call('get-component', { componentName: 'Tabs' })).t
    assert.match(md, /Also used in these examples \(get-example\): Button-default/)
    const list = JSON.parse((await call('list-examples', { componentName: 'Tabs' })).t)
    assert.deepEqual(list.examples_using_it, ['Button-default'])
  })

  test('building blocks without examples point to their parent once', async () => {
    const md = (await call('get-component', { componentName: 'Step' })).t
    assert.equal(md.match(/No standalone example/g).length, 1)
    assert.doesNotMatch(md, /No example code exists/)
    const list = JSON.parse((await call('list-examples', { componentName: 'Step' })).t)
    assert.match(list.hint, /building block of Tabs/)
  })

  test('get-component-metadata reports relations and docs coverage', async () => {
    const body = JSON.parse((await call('get-component-metadata', { componentName: 'Button' })).t)
    assert.deepEqual(body.built_from, ['Icon'])
    assert.equal(body.docs_coverage.written_examples, 2)
    assert.equal(body.docs_coverage.undocumented.props, '1/1')
  })
})

// Runs against the real generated docs when `npm run build:json` has been run.
const REAL_PUBLIC = path.resolve(__dirname, '../../public')
const hasRealDocs = fs.existsSync(path.join(REAL_PUBLIC, 'json/orchid-core.json'))

describe(
  'generated docs integrity',
  { skip: !hasRealDocs && 'run `npm run build:json` first' },
  () => {
    test('every component has a doc, metadata, and resolvable examples', () => {
      const catalog = loadCatalog(REAL_PUBLIC)
      const problems = []
      for (const comp of catalog.components) {
        if (catalog.resolveComponent(comp.name) !== comp)
          problems.push(`${comp.name}: name does not resolve to itself`)
        if (!catalog.getComponentDoc(comp)) problems.push(`${comp.name}: missing markdown doc`)
        if (!catalog.getDetail(comp)) problems.push(`${comp.name}: missing detail.json`)
        for (const ex of catalog.listExamples(comp)) {
          if (!catalog.getExample(ex.name)?.markdown)
            problems.push(`${ex.name}: example does not resolve`)
        }
      }
      assert.deepEqual(problems, [])
    })

    test('every component with a Storybook story has example code', () => {
      const catalog = loadCatalog(REAL_PUBLIC)
      const missing = catalog.components
        .filter((c) => catalog.getCoverage(c)?.hasStory && !catalog.listExamples(c).length)
        .map((c) => c.name)
      assert.deepEqual(missing, [])
    })

    test('Storybook links exist only for components that have a story', () => {
      const catalog = loadCatalog(REAL_PUBLIC)
      const wrong = catalog.components
        .filter((c) => Boolean(catalog.getDetail(c).storybook) !== catalog.getCoverage(c).hasStory)
        .map((c) => c.name)
      assert.deepEqual(wrong, [])
    })

    test('example code imports only the public packages', () => {
      const catalog = loadCatalog(REAL_PUBLIC)
      const leaking = Object.values(catalog.listAllExamples())
        .flat()
        .filter((name) =>
          /@\/orchidui-|packages\/(core|dashboard)\/src/.test(catalog.getExample(name).markdown)
        )
      assert.deepEqual(leaking, [])
    })

    test('icon and token indexes are generated', () => {
      const catalog = loadCatalog(REAL_PUBLIC)
      assert.ok(catalog.icons.total > 100)
      assert.ok(Object.keys(catalog.tokens.colors).length > 50)
      assert.ok(catalog.searchIcons({ query: 'check' }).total > 0)
    })

    test('understand_with references point at real components', () => {
      const catalog = loadCatalog(REAL_PUBLIC)
      const dangling = catalog.components.flatMap((c) =>
        (c.understand_with ?? [])
          .filter((n) => !catalog.resolveComponent(n))
          .map((n) => `${c.name} → ${n}`)
      )
      assert.deepEqual(dangling, [])
    })
  }
)
