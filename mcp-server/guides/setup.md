# OrchidUI setup

> **Working in an app that already uses OrchidUI?** Check `package.json` for `@orchidui/*`, then
> follow that app's existing CSS import, token variables, `<Theme>` usage and icon hosting. Do not
> add a second setup. The steps below are for a new app, or for checking that a setup is complete.

## 1. Install

```bash
npm install @orchidui/core
# charts, rich text editor, color picker, code block, Lottie:
npm install @orchidui/dashboard   # depends on @orchidui/core
```

Peer dependency: `vue@^3.5`.

## 2. Import components where you use them

There is no global plugin and no `app.use()`. Import each component by name in `<script setup>`:

```vue
<script setup>
import { Button, Modal } from '@orchidui/core'
import { BarChart } from '@orchidui/dashboard'
</script>
```

Some heavy components (`DataTable`, `FilterSearch`, `ComplexDatePicker`, `TimePicker`, `Cropper`,
`EmojiPicker`, `CodeBlock`, `LottieAnimation`, …) are async components. Import them the same way;
they load on first render.

Never import from repo-internal paths such as `@/orchidui-core` or `packages/core/src/...`.

## 3. Stylesheet

Component styles are precompiled into the package: `dist/core.css` in `@orchidui/core` and
`dist/dashboard.css` in `@orchidui/dashboard`.

**Known issue:** the packages' `exports` map only lists `./dist/style.css`, which the current build
does not produce. Copy the stylesheet import the host app already uses. If you are setting up a new
app, check which file exists in `node_modules/@orchidui/core/dist/` before writing the import.

## 4. Design tokens (CSS variables): required

The component CSS uses CSS custom properties such as `--oc-primary-500`, `--oc-text-400`,
`--oc-border-md` and `--oc-shadow-normal`. **The package CSS does not define them.** The host app
must declare them, usually in a global `:root { … }` block. If they are missing, components render
without colors, radii or shadows.

Call `get-design-tokens` with `category: "css-variables"` to get every variable with its reference
value. The source of truth is `src/scss/main.scss` in the orchid repo.

The reference stylesheet also sets the base font (`Inter`, plus `Reddit Mono` for monospace) and
`body { color: var(--oc-text-500); background-color: var(--oc-background-light) }`.

## 5. `<Theme>` wrapper

Wrap the app root (or the OrchidUI area) in `<Theme>`:

```vue
<Theme color-mode="light">
  <RouterView />
</Theme>
```

It renders `<main class="orchid-ui bg-oc-bg-light text-oc-text-500">`. Its `colorMode` prop
(`light` | `dark`) sets the class on `<body>`. Every docs example is rendered inside `<Theme>`, and
the examples omit it.

## 6. Icons: SVG files must be served

`<Icon name="check" />`, and every icon-name prop (`left-icon`, `right-icon`, `icon`, …), fetches
`/icons/orchidui/<name>.svg` at runtime. Use the `path` prop of `Icon` to change the base URL.
The host app must serve these files. Copy them from `public/icons/orchidui/` in the orchid repo.

Use `search-icons` to find valid names. A name that is not in the icon set renders nothing.

## 7. Tailwind classes in your own markup

OrchidUI components need no Tailwind setup, because their CSS is precompiled. If **your own
templates** use OrchidUI classes such as `text-oc-text-400`, `bg-oc-bg-dark`, `rounded-md` or
`shadow-normal`, the host Tailwind config must include the OrchidUI theme (`tailwind.config.js` in
the orchid repo).

That theme **changes the spacing scale**: `p-4` is `0.75rem`, not `1rem`. See
`get-design-tokens` with `category: "spacing"`.
