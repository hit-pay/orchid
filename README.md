# OrchidUI

- Docs: https://orchidui.vercel.app
- Storybook: https://orchidui.vercel.app/storybook/

## Setup

```bash
npm install
npm run dev        # Storybook dev server
npm run build:json # Regenerate docs + llms.txt
npm run mcp        # Start MCP server (port 3333)
```

---

## MCP Server (for AI agents)

`mcp-server/` serves the generated docs (`npm run build:json` must run first) to AI agents over the
[Model Context Protocol](https://modelcontextprotocol.io). The server sends usage instructions on
connect, so agents know the workflow without extra prompting.

| Tool | Use it to |
|------|-----------|
| `search-components` | Find components by what they do (`"date picker"`, `"confirm dialog"`). No arguments = list all. |
| `get-component` | Markdown doc of one component: import line, use cases, examples, props/events/slots. `sections` trims it. |
| `get-component-metadata` | Same API as structured JSON (exact prop names, enum values, example names). |
| `list-examples` | Example names for a component (or all, grouped). |
| `get-example` | One complete Vue SFC example, e.g. `Select-multi-select`. Warns about icon names that don't exist. |
| `get-guide` | Library-wide guides: `conventions` (props, v-model, events, icons, tokens) and `setup` (install, CSS variables, `<Theme>`, icon hosting). |
| `search-icons` | Valid icon names for `<Icon name>` / `left-icon` etc. |
| `get-design-tokens` | `oc-*` colors, the non-standard spacing scale, typography, radius, shadows, breakpoints, CSS variables. |

Components without written examples get one generated from their Storybook playground (marked
"(playground)"); story-less building blocks point to the component that uses them. The guides live in
`mcp-server/guides/*.md` — edit them like any doc. `npm run build:json` prints a docs-coverage summary.

Component and example names are matched case-insensitively and accept an `Oc` prefix
(`OcButton` → `Button`); unknown names return "did you mean" suggestions.

```bash
# HTTP (stateless Streamable HTTP)
npm run mcp                                   # http://localhost:3333/mcp
claude mcp add --transport http orchidui http://localhost:3333/mcp

# stdio — the agent starts the server itself, nothing to keep running
claude mcp add orchidui -- node /absolute/path/to/orchid/mcp-server/stdio.js

npm run test:mcp                              # tool tests (+ integrity check of generated docs)
```

---

## Writing Stories

Each component has a `.stories.js` file. This file is the **single source of truth** for component metadata, examples, and AI documentation.

### Default Export (Component Metadata)

```js
export default {
  component: MyComponent,
  tags: ['autodocs'],          // required for Storybook autodocs — do not remove

  // ── AI/docs metadata ────────────────────────────────────────────────────
  kind: 'leaf',                // 'leaf' (standalone) | 'composite' (composes other components)
  description: 'One sentence describing what this component does.',
  keywords: ['tag1', 'tag2'], // used for search in MCP and llms.txt
  use_for: [                   // when should a developer reach for this component?
    'use case one',
    'use case two',
  ],
  understand_with: ['OtherComponent'], // related components worth reading alongside this one
}
```

> `description` and `keywords` here replace `component-meta.js`. If omitted, the build falls back to `component-meta.js`.

### Documenting Props and Slots in the Component File

Storybook reads JSDoc comments from `defineProps` and `defineEmits` in the `.vue` file and displays them as descriptions in the autodocs controls panel. **Write docs there — not in `argTypes`.**

```vue
<script setup>
const props = defineProps({
  /** Whether the button is in a loading state. */
  isLoading: {
    type: Boolean,
    default: false
  },
  /**
   * Visual style variant.
   * Use 'primary' for the main action, 'secondary' for supporting actions.
   */
  variant: {
    type: String,
    default: 'primary'
  }
})

const emit = defineEmits({
  /** Fired when the button is clicked and not disabled or loading. */
  click: []
})
</script>
```

For slots, use a `<!-- @slot -->` comment directly above the `<slot>` tag:

```vue
<template>
  <!-- @slot Default content inside the button. -->
  <slot />

  <!-- @slot Icon displayed to the left of the label. -->
  <slot name="left-icon" />
</template>
```

**Rules:**
- Write one short sentence for simple props; use a full block comment for props with non-obvious behaviour
- Do **not** duplicate these descriptions in `argTypes` — if both exist, the `argTypes` value wins and the JSDoc is silently ignored

---

### Playground (Autodocs)

Every component should have one `Playground` export that uses Storybook `args` controls. This is what powers the interactive controls panel on the **autodocs** page.

```js
export const Playground = {
  argTypes: {
    // Direct component props — omit `description`, Storybook reads it from JSDoc in the .vue file
    isDisabled: { control: 'boolean' },
    size: {
      control: 'select',
      options: ['small', 'medium', 'large'],
    },

    // Story-only controls (not component props) — add description manually
    showSlotContent: {
      control: 'boolean',
      description: 'Toggle the default slot content on/off',
    },
  },
  args: {
    isDisabled: false,
    size: 'medium',
    showSlotContent: true,
  },
  render: (args) => ({
    components: { MyComponent },
    setup() {
      return { args }
    },
    template: `
      <div class="p-6">
        <MyComponent :is-disabled="args.isDisabled" :size="args.size">
          <template v-if="args.showSlotContent">Slot content</template>
        </MyComponent>
      </div>
    `
  })
}
```

**Rules:**
- `Playground` must have `argTypes` and no `code` property — the build pipeline skips it automatically
- Descriptions for **direct component props** are omitted from `argTypes` — Storybook reads the JSDoc from `defineProps` in the `.vue` file
- Descriptions for **story-only controls** (args that don't match a component prop) must be written manually
- `tags: ['autodocs']` on the default export is required — this is what enables the autodocs page

### Examples

Each named export is one example. Extract the Vue code to a separate file in `examples/` and import it with `?raw`:

```
MyComponent/
  MyComponent.vue
  MyComponent.stories.js
  examples/
    Default.vue
    WithSlots.vue
```

```js
import DefaultExample from './examples/Default.vue'
import DefaultRaw    from './examples/Default.vue?raw'

export const Default = {
  description: 'One sentence describing this specific example.',
  highlights: [             // optional — key points for AI context
    'prop-name — what it does',
    '#slot-name — when to use it',
  ],
  code: DefaultRaw,         // shown in docs + used by build:json
  render: () => ({
    components: { DefaultExample },
    template: `<div class="p-6"><DefaultExample /></div>`
  })
}
```

**Rules:**
- `code` must be `SomeNameRaw` (a `?raw` import) — the build pipeline detects this pattern
- The `examples/*.vue` file should use `import { ... } from '@orchidui/core'` (not the internal alias)
- Keep the render template minimal — just wrap the example component in a `<div class="p-6">`

### Full Example — DataTable

```js
// OcDataTable.stories.js
import { DataTable } from '@/orchidui-core'
import BasicExample from './examples/Basic.vue'
import BasicRaw     from './examples/Basic.vue?raw'

export default {
  component: DataTable,
  tags: ['autodocs'],
  kind: 'composite',
  description: 'Data table with filtering, pagination, search, and bulk actions.',
  keywords: ['table', 'data', 'filter', 'pagination', 'crud'],
  use_for: ['resource list', 'CRUD table', 'paginated data display'],
  understand_with: ['FormBuilder', 'Modal', 'Chip'],
}

export const Basic = {
  description: 'Minimal DataTable with search, tabs, and pagination.',
  highlights: ['options.tableOptions — headers + fields', 'update:filter event to trigger data fetch'],
  code: BasicRaw,
  render: () => ({
    components: { BasicExample },
    template: `<div class="p-6"><BasicExample /></div>`
  })
}
```

### Build Output

Running `npm run build:json` generates:

| Output | Description |
|--------|-------------|
| `public/json/orchid-core.json` | Component index with description, tags, kind |
| `public/json/components/<Name>.detail.json` | Props, events, slots, example list |
| `public/json/components/<Name>.<id>.json` | Individual example with full code |
| `public/raw/docs/components/<Name>.md` | Full component doc (markdown) |
| `public/raw/docs/examples/<Name>-<id>.md` | Individual example (markdown) |
| `public/llms.txt` | AI discovery index |
| `public/llms-full.txt` | All-in-one AI reference |

