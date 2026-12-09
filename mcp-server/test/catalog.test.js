import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadCatalog, extractSections, kebab, normalize } from '../lib/catalog.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const catalog = loadCatalog(path.join(__dirname, 'fixtures/public'))

describe('helpers', () => {
  test('normalize / kebab', () => {
    assert.equal(normalize('Date Picker'), 'datepicker')
    assert.equal(normalize('oc-button'), 'ocbutton')
    assert.equal(kebab('WithCustomCells'), 'with-custom-cells')
    assert.equal(kebab('multi select'), 'multi-select')
  })
})

describe('resolveComponent', () => {
  test('accepts case, spacing and Oc-prefix variants', () => {
    for (const input of ['Button', 'button', 'OcButton', 'oc-button', ' BUTTON ']) {
      assert.equal(catalog.resolveComponent(input)?.name, 'Button', input)
    }
    assert.equal(catalog.resolveComponent('date picker')?.name, 'DatePicker')
  })

  test('resolves components whose export name keeps the Oc prefix', () => {
    assert.equal(catalog.resolveComponent('Section')?.name, 'OcSection')
    assert.equal(catalog.resolveComponent('OcSection')?.name, 'OcSection')
  })

  test('returns null and useful suggestions for unknown names', () => {
    assert.equal(catalog.resolveComponent('Datepickr'), null)
    assert.ok(catalog.suggestComponents('Datepickr').includes('DatePicker'))
    assert.equal(catalog.resolveComponent(''), null)
  })

  test('reports the package of dashboard components', () => {
    assert.equal(catalog.resolveComponent('BarChart')?.package, '@orchidui/dashboard')
    assert.equal(
      catalog.importStatement(catalog.resolveComponent('BarChart')),
      "import { BarChart } from '@orchidui/dashboard'"
    )
  })
})

describe('search', () => {
  test('multi-word query finds the compound component name first', () => {
    const { results } = catalog.search({ query: 'date picker' })
    assert.equal(results[0].name, 'DatePicker')
  })

  test('matches tags and descriptions, plural words included', () => {
    assert.equal(catalog.search({ query: 'confirm dialog' }).results[0].name, 'ConfirmationModal')
    assert.equal(catalog.search({ query: 'buttons' }).results[0].name, 'Button')
  })

  test('plural words do not become a prefix of another name', () => {
    assert.equal(catalog.search({ query: 'tabs' }).results[0].name, 'Tabs')
  })

  test('a word that starts with a component name finds it ("stepper" → Step)', () => {
    assert.equal(catalog.search({ query: 'stepper' }).results[0].name, 'Step')
  })

  test('an Oc-prefixed query ranks the component first', () => {
    assert.equal(catalog.search({ query: 'OcButton' }).results[0].name, 'Button')
  })

  test('no query returns every component; limit applies', () => {
    assert.equal(catalog.search({}).total, 8)
    assert.equal(catalog.search({ limit: 2 }).results.length, 2)
  })

  test('package and tag filters', () => {
    assert.deepEqual(
      catalog.search({ package: '@orchidui/dashboard' }).results.map((c) => c.name),
      ['BarChart']
    )
    assert.deepEqual(
      catalog
        .search({ tags: 'form' })
        .results.map((c) => c.name)
        .sort(),
      ['Button', 'DatePicker']
    )
  })

  test('unmatched query returns nothing', () => {
    assert.equal(catalog.search({ query: 'zzzqqq' }).total, 0)
  })
})

describe('examples', () => {
  test('lists examples in documented order with titles', () => {
    const list = catalog.listExamples(catalog.resolveComponent('Button'))
    assert.deepEqual(
      list.map((e) => e.name),
      ['Button-default', 'Button-with-icon']
    )
    assert.equal(list[0].description, 'Basic button.')
  })

  test('resolves loose example references', () => {
    for (const input of [
      'Button-default',
      'button-default',
      'OcButton-Default',
      'Button/default',
      'Button default',
      'Button-default.md'
    ]) {
      assert.equal(catalog.resolveExample(input), 'Button-default', input)
    }
    assert.equal(catalog.resolveExample('Button WithIcon'), 'Button-with-icon')
  })

  test('never reads files outside the examples directory', () => {
    for (const input of [
      '../secret',
      '../../raw/docs/secret',
      '/etc/passwd',
      '..',
      'Button-../../secret'
    ]) {
      assert.equal(catalog.getExample(input), null, input)
    }
  })
})

describe('extractSections', () => {
  const md = catalog.getComponentDoc(catalog.resolveComponent('Button'))

  test('keeps the header and only the requested API subsection', () => {
    const out = extractSections(md, ['props'])
    assert.match(out, /^# Button/)
    assert.match(out, /### Props/)
    assert.doesNotMatch(out, /### Events/)
    assert.doesNotMatch(out, /## Examples/)
  })

  test('"api" wins over individual subsections', () => {
    const out = extractSections(md, ['api', 'props'])
    assert.match(out, /### Props/)
    assert.match(out, /### Events/)
    assert.match(out, /### Rules/)
  })

  test('explicitly reports sections the component does not have', () => {
    assert.match(extractSections(md, ['slots']), /This component has no slots/)
  })

  test('overview alone returns only the header', () => {
    const out = extractSections(md, ['overview'])
    assert.match(out, /Action button/)
    assert.doesNotMatch(out, /## /)
  })
})

test('loadCatalog explains how to fix a missing build', () => {
  assert.throws(() => loadCatalog('/nonexistent'), /npm run build:json/)
})
