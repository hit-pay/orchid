# OrchidUI coding conventions

Follow these rules when writing Vue code with OrchidUI. They apply to every component.

## Look it up, don't guess

- Only use props, events and slots that `get-component-metadata` lists for the component. If a
  prop is missing from the list, the component does not support it.
- An `enum` prop accepts only the values in its `values` list, e.g. Button `variant`:
  `primary` | `secondary` | `destructive`.
- Icon names (`<Icon name>`, `left-icon`, `right-icon`, `icon`, …) must come from `search-icons`.
- The quickest correct start is a `get-example` snippet adapted to your case.

## Imports

- `import { Name } from '@orchidui/core'` or `'@orchidui/dashboard'`. Use the package that
  `get-component` reports.
- Use the exact export name, which a few components spell with the prefix (`OcSection`,
  `OcModalPage`, `OcOverviewPieChart`, …). The tools always show the right name.

## Props

- Write props in kebab-case in templates: `:is-loading="saving"`, `left-icon="plus"`.
- Boolean props start with `is`: `isLoading`, `isDisabled`, `isTransparent`, `isRequired`. Write
  them as bare attributes (`is-disabled`) or bind them (`:is-disabled="!canSave"`).
- Some components take a single options object, e.g. `DataTable :options="…"`,
  `FormBuilder :json-form="…"`, `Modal :confirm-button-props="{ label: 'Save' }"`. Read the
  prop's `type` and `description` for its shape.

## v-model

- Components with a `modelValue` prop support `v-model`.
- An event named `update:<prop>` means `v-model:<prop>` works, e.g. `NewTable`'s
  `update:selected` gives `v-model:selected="rows"`. Check the events list in
  `get-component-metadata`.

## Events and slots

- Listen only to events in the component's events list: `@addition-click`, `@update:model-value`.
  You can write camelCase event names in kebab-case (`loadMore` → `@load-more`).
- Named slots use `<template #name>`. A slot's `type` in `get-component-metadata` lists its
  bindings, e.g. DataTable's `bulk-actions` slot `{ selectedRows: unknown[] }` is used as
  `<template #bulk-actions="{ selectedRows }">`.

## Composition

- Prefer the highest-level component that fits:
  - `DataTable` (search, filters, pagination) over `Table` / `NewTable`.
  - `FormBuilder` for config-driven forms.
  - `ConfirmationModal` for confirm/delete prompts, rather than a hand-built `Modal`.
- Components marked **"Used inside: X"** with no standalone example are building blocks of X
  (e.g. `TableHeader` in `Table`, `Option` in `Select`). Use X unless you are building a custom
  layout.
- Wrap the app in `<Theme>` once at the root. Do not wrap individual components. See
  `get-guide setup`.

## Styling

- For your own layout, use OrchidUI tokens rather than raw Tailwind colors: `text-oc-text-400`,
  `bg-oc-bg-dark`, `border-oc-gray-200`, `text-oc-error`. Use `get-design-tokens` for the full
  list.
- The spacing scale is non-standard (`p-4` = 0.75rem, `p-5` = 1rem). Check
  `get-design-tokens spacing`.
