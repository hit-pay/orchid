# OrchidUI: laporan review stabilitas & MCP

- **Tanggal:** 9 Desember 2026
- **Branch:** `chore/mcp-ai-friendly` (dibuat dari `development` @ `2881280c`)
- **Cakupan:** MCP server (`mcp-server/`), pipeline docs (`json/`, `generate-llms.mjs`), build & publish (`packages/*`, `.github/`, `Dockerfile`, `fly.toml`), serta kualitas kode dan test secara umum.

## Ringkasan

| Area | Status | Catatan |
|------|--------|---------|
| MCP: mudah dipahami AI | ✅ **Selesai (fase 1)** | Instruksi server, deskripsi tool, pencarian, resolusi nama, dan error message diperbaiki. 33 test baru. |
| MCP: stabilitas runtime | ✅ **Selesai (fase 1)** | Memory leak per request dihapus, path traversal ditutup, transport stdio ditambahkan. |
| Pipeline docs (data untuk AI) | ✅ **Fase 1 + 1b** | Event dan `NewTable` yang hilang sudah diperbaiki. Contoh kode diambil dari playground, link Storybook diperbaiki, relasi antar komponen ditambahkan. Gap konten di source masih ada (lihat P2). |
| Konteks MCP di luar komponen | ✅ **Fase 1b** | 3 tool baru: `get-guide`, `search-icons`, `get-design-tokens`. `get-example` memberi peringatan untuk nama ikon yang tidak ada. |
| Publish npm | 🔴 **Rusak** | Workflow Publish gagal di 4 run terakhir sejak 21 Sep 2026. Versi 2.0.0 belum pernah terbit. |
| Import CSS paket | 🔴 **Rusak** | `exports` menunjuk `dist/style.css`, padahal file hasil build bernama `core.css` / `dashboard.css`. |
| CI quality gate | 🟠 Tidak ada | Lint dan test tidak dijalankan di PR. Push ke `development` langsung publish. |
| Lint / test | 🟠 Lemah | 39 error lint. Hanya 2 file test (6 test) untuk 145 komponen. |

---

## Fase 1: MCP agar mudah dipahami AI agent (sudah dikerjakan)

### Masalah yang ditemukan

Saya menguji server lama dengan MCP client sungguhan, seperti cara agent AI memakainya:

| # | Masalah | Dampak ke agent AI |
|---|---------|-------------------|
| 1 | Tidak ada `instructions` dari server | Agent tidak tahu alur kerjanya (search → doc → example), dari paket mana harus import, dan aturan pakainya. |
| 2 | Pencarian memakai satu substring utuh | `"date picker"` menghasilkan `[]` karena nama komponennya `DatePicker`. Query natural-language hampir selalu gagal. |
| 3 | Pencarian tanpa query mengembalikan 44 KB JSON tanpa limit | Context window agent terbuang. |
| 4 | Nama harus persis | `OcButton` atau `date-picker` menghasilkan 404 tanpa saran apa pun. |
| 5 | `get-component` membungkus Markdown di dalam string JSON | Semua newline jadi `\n`, sehingga sulit dibaca model dan boros token. |
| 6 | Link contoh di dokumentasi berupa URL `https://…/raw/docs/examples/…` | Agent tidak bisa (atau tidak boleh) fetch URL itu. Seharusnya diarahkan ke tool `get-example`. |
| 7 | Tidak ada baris import di dokumentasi | Agent harus menebak `@orchidui/core` atau `@orchidui/dashboard`. |
| 8 | Bug pada `sections`: `["api","props"]` hanya mengembalikan Props | API yang diminta jadi tidak lengkap. |
| 9 | **Path traversal** di `get-example`: input `exampleName` langsung digabung ke path file | `../components/Button` berhasil membaca file di luar folder examples. File `.md` lain di disk juga bisa dijangkau. |
| 10 | **Memory leak**: opsi `{ sessionId }` bukan opsi SDK (yang benar `sessionIdGenerator`), sehingga server berjalan stateless tetapi tetap menyimpan transport baru ke `Map` di setiap request | RSS naik terus, dari 145 MB ke 220 MB setelah 1.600 request. Fly VM hanya punya 256 MB, jadi akhirnya OOM. |
| 11 | Tidak ada tool annotations (`readOnlyHint`, dsb.) | Client tidak tahu bahwa tool ini aman, sehingga lebih sering meminta konfirmasi ke user. |
| 12 | Hanya tersedia transport HTTP | Agent lokal (misalnya Claude Code) harus menjalankan server secara terpisah. |
| 13 | Pipeline docs membuang 164 deskripsi event yang sudah ditulis di JSDoc `defineEmits({...})` | `vue-component-meta` hanya membaca JSDoc untuk `defineEmits<...>()` versi type. Untuk beberapa komponen (misalnya `Select`) daftar event-nya bahkan kosong. |
| 14 | Komponen `NewTable` hilang dari katalog | Parser barrel tidak mengenali `export { X } from './x.js'`. `Table` dan `DataTable` merujuk `NewTable` yang tidak bisa ditemukan agent. |

### Yang diubah

**`mcp-server/`** dipecah agar bisa dites:

- `lib/catalog.js` berisi pemuatan data, resolusi nama, pencarian berperingkat, dan ekstraksi section. Modul ini tidak bergantung pada MCP maupun HTTP.
- `lib/mcp.js` berisi `instructions` server dan 5 tool. **Nama tool tetap sama**, jadi konfigurasi agent yang sudah ada tetap jalan.
- `server.js` menjalankan HTTP dalam mode stateless yang benar: server dan transport dibuat per request lalu ditutup saat response selesai. Tersedia juga `/health` yang menampilkan jumlah komponen dan versi.
- `stdio.js` (baru) memungkinkan agent lokal menjalankan server sendiri, misalnya `claude mcp add orchidui -- node …/mcp-server/stdio.js`.
- `test/` (baru) berisi 33 test dengan `node:test`. Ada test unit catalog, test end-to-end lewat MCP client sungguhan (in-memory), dan test integritas atas docs hasil generate (semua komponen dan contoh harus bisa di-resolve, serta tidak boleh ada referensi `understand_with` yang menggantung).

Perubahan perilaku tool:

| Tool | Sebelum | Sesudah |
|------|---------|---------|
| `search-components` | Substring utuh, array mentah, tanpa limit | Query dipecah per kata, diberi skor (nama > tag > use_for > deskripsi), mendukung bentuk jamak ("buttons"), dan kata yang diawali nama komponen ("stepper" → `Step`). Default 10 hasil (`limit`), output `{query,total,showing,results,next}`. Tanpa query, hasilnya katalog ringkas berisi nama, paket, dan deskripsi. |
| `get-component` | JSON berisi string Markdown | Markdown langsung, ditambah baris `**Import:**`. Link contoh diubah menjadi `get-example \`Name\``. Footer berisi daftar semua contoh. Section baru `overview`, dan section yang tidak ada dilaporkan secara eksplisit. |
| `get-component-metadata` | props/events/slots/rules | Ditambah `import`, `examples`, `understand_with`, `related`, dan `storybook`. |
| `list-examples` | Array nama file | Per komponen: nama, judul, deskripsi, dan highlights. Tanpa argumen: dikelompokkan per komponen. Jika komponen tidak punya contoh, tool mengembalikan petunjuk (hint). |
| `get-example` | Path dari input user | Hanya menerima nama yang ada di katalog. Input longgar didukung (`button default`, `OcButton-Default`, `Select multiSelect`). Jika tidak ditemukan, tool menyarankan contoh yang tersedia. |
| Semua tool | — | Punya `title`, deskripsi "kapan dipakai dan apa langkah berikutnya", deskripsi untuk setiap parameter, dan annotation `readOnlyHint` / `idempotentHint`. |

**`json/` (pipeline docs):**

- `lib/parse-emits.js` (baru) membaca nama event dan JSDoc dari `defineEmits({...})` / `defineEmits([...])`. Hasilnya digabung di `format-json.js`, dan signature generik `(...args: any[])` yang tidak informatif dibuang.
- `lib/parse-index.js` sekarang mendukung `export { A, B as C } from '…'`. Duplikasi `parseIndexFile` yang identik dengan `parseBarrelFile` juga dihapus.

**Lainnya:**

- `Dockerfile` sekarang ikut menyalin `lib/` dan `stdio.js`. Tanpa ini, image akan crash saat start.
- `package.json` mendapat script baru `mcp:stdio` dan `test:mcp`.
- `README.md` mendapat bagian MCP: daftar tool dan cara menghubungkan agent.

### Hasil (diukur)

| Metrik | Sebelum | Sesudah |
|--------|---------|---------|
| Komponen di katalog MCP vs export runtime | 144 / 145 (`NewTable` hilang) | **145 / 145** (dicek dengan meng-import paket di vitest) |
| Event yang terdeteksi | 141 | **180** |
| Event yang punya deskripsi | 1 | **142** |
| `search "date picker"` | `[]` | `DatePicker`, `ComplexDatePicker`, `Calendar`, … |
| `search "tabs"` / `"stepper"` / `"OcButton"` | — | `Tabs` / `Step` / `Button` di posisi #1 |
| `get-component "OcButton"` | 404 | Dokumentasi `Button` |
| `get-component "datepickr"` | 404 | Error + "Did you mean: DatePicker, TimePicker?" |
| `get-example "../components/Button"` | **Membaca file di luar folder** | Ditolak |
| RSS setelah 400 / 800 / 1.200 / 1.600 request | 145 / 183 / 204 / 220 MB (naik terus) | 132 / 156 / 165 / 145 MB (stabil) |
| Test MCP | 0 | **33 lulus** |
| Test lama (`npm test`) | 6 lulus | 6 lulus |

### Cara verifikasi

```bash
npm run build:json     # regenerate docs (sekarang 145 komponen, 0 gagal)
npm run test:mcp       # 44 test, termasuk integritas docs hasil generate
npm run mcp            # http://localhost:3333/mcp, cek juga /health
```

### Catatan kompatibilitas

- Nama tool dan parameter lama tidak berubah. Yang ada hanya parameter tambahan (`limit` dan section `overview`).
- **Format output berubah**: `get-component` sekarang Markdown (sebelumnya JSON), dan `search-components` sekarang berupa objek dengan `results` (sebelumnya array). Bagi agent AI ini lebih mudah dipakai. Tapi kalau ada script yang mem-parse output lama secara programatik, script itu perlu disesuaikan. Di repo ini tidak ada script seperti itu.
- `GET` dan `DELETE /mcp` sekarang mengembalikan 405. Ini perilaku standar untuk server stateless, dan client Streamable HTTP menanganinya dengan benar.

---

## Fase 1b: audit konteks MCP untuk AI (sudah dikerjakan, komponen tidak diubah)

Pertanyaan yang dijawab: (1) apakah semua komponen sudah masuk MCP, (2) apakah setiap komponen punya docs dan contoh yang bisa dipakai agent, dan (3) apakah tool-nya sudah cukup.
Semua perbaikan dilakukan di pipeline docs (`json/`, `generate-llms.mjs`) dan `mcp-server/`. **Tidak ada file di `packages/*/src` yang diubah.**

### 1. Apakah semua komponen sudah masuk MCP?

Ya. **145/145** komponen sudah masuk (132 core + 13 dashboard). Daftarnya sudah dicek sama persis dengan export runtime kedua paket.

### 2. Apakah docs dan contohnya bisa dipakai agent?

Sebelumnya belum. Hasil audit dan perbaikannya:

| Masalah | Sebelum | Sesudah | Cara memperbaiki (tanpa mengubah komponen) |
|---------|---------|---------|---------------------------------------------|
| Komponen tanpa kode contoh | 55 | **34** | Komponen yang hanya punya story playground (Modal, Tabs, Pagination, Accordion, ConfirmationModal, Popper, FilterSearch, …, 21 komponen) sekarang mendapat contoh yang di-generate dari playground dengan args default. Contoh ini ditandai "(playground)". |
| Sub-komponen tanpa story (34) | Tidak ada konteks sama sekali | Ditandai **"Used inside: X"** dan disarankan memakai komponen induknya | Relasi `parts` / `used_by` dibaca dari import di source (contoh: `TableHeader` → `Table`, `Option` → `Select`, `SidebarHead` → `Sidebar`). |
| Contoh lain yang memakai komponen ini | Tidak terlihat | `get-component` / `list-examples` menampilkan "Also used in these examples" | Indeks dibuat dari kode semua contoh. |
| Link Storybook | 40/145 **mati** | **111/111 valid** (34 komponen tanpa story mendapat `null`) | Link sekarang dibentuk dari path file story, mengikuti aturan id Storybook. Sudah dicek terhadap `storybook/index.json`. |
| Deskripsi contoh salah (terambil dari `args`, misalnya `PageTitle` "123", Modal "Modal Description") | 36 contoh | 0 | Parser hanya membaca properti level atas dari story. |
| Contoh yang meng-import alias internal `@/orchidui-core` | 2 | 0 | Diganti ke nama paket publik saat build. |
| Format kode contoh hasil generate | Indentasi berantakan | Diformat Prettier | — |
| Contoh yang memakai **nama ikon yang tidak ada** (`home`, `settings`, `mail`, `star`, …) | 19 nama, tanpa peringatan | `get-example` menampilkan ⚠️ beserta daftar nama tersebut | Divalidasi terhadap indeks ikon. |
| Dokumentasi tentang setup, ikon, dan token | Tidak ada | Lihat tool baru di bawah | — |

`npm run build:json` sekarang mencetak ringkasan coverage dan menulis `public/json/coverage.json`. `get-component-metadata` juga mengembalikan `docs_coverage` per komponen, sehingga agent tahu seberapa lengkap dokumentasinya.

### 3. Apakah tool-nya sudah cukup?

Belum. Agent masih menebak hal-hal yang tidak terikat pada satu komponen. Tiga tool baru ditambahkan (jadi total 8, semuanya read-only):

| Tool baru | Masalah yang diselesaikan |
|-----------|---------------------------|
| `get-guide` (`conventions` / `setup`) | Agent tidak tahu aturan umum: `is*`, `update:x` → `v-model:x`, slot binding, komponen mana yang sebaiknya dipakai. Agent juga tidak tahu syarat setup: variabel CSS `--oc-*` harus disediakan host, SVG ikon harus di-serve, `<Theme>`, serta known issue `exports` CSS. Isi guide berupa Markdown di `mcp-server/guides/` dan semua faktanya sudah dicek ke kode. |
| `search-icons` | Ada 196 ikon dan tidak ada cara mengetahui namanya. Nama yang salah tidak menampilkan apa pun. Tool ini mendukung sinonim untuk kata umum (`close` → `x`, `delete` → `bin`, `edit` → `pencil`, `settings` → `setting`) dan folder (`flags/SG`, `payment-methods/visa`). |
| `get-design-tokens` | Kelas `oc-*`, nilai warna, **spacing non-standar** (`p-4` = 0.75rem), radius, shadow, breakpoint, dan daftar variabel CSS dengan nilai referensinya. Dibuat dari `tailwind.config.js` dan `src/scss/main.scss`. |

Tool yang sudah ada juga diperkaya: `get-component` sekarang menampilkan relasi "Built from" / "Used inside", catatan untuk contoh playground, dan contoh lain yang memakai komponen tersebut. `get-component-metadata` mendapat `built_from`, `used_inside`, `examples_using_it`, dan `docs_coverage`. `llms.txt` tidak lagi menyuruh import `style.css` yang tidak ada.

Test bertambah dari 33 menjadi **44**. Test integritas data asli sekarang juga memastikan: setiap komponen yang punya story punya kode contoh, link Storybook hanya ada jika story-nya ada, contoh tidak meng-import alias internal, dan indeks ikon serta token ter-generate.

### Temuan baru yang butuh perubahan di komponen/konten (tidak dikerjakan)

- **P0: variabel CSS `--oc-*` tidak ikut dalam paket.** `dist/core.css` dan `dist/dashboard.css` memakai `var(--oc-…)`, tetapi tidak mendefinisikannya. Definisinya hanya ada di `src/scss/main.scss` milik situs docs. Setiap aplikasi konsumen harus menyalinnya sendiri. Sebaiknya file token dikirim di dalam paket (misalnya `dist/tokens.css`).
- **`oc-primary-600` rusak.** Kelas ini ada di `tailwind.config.js`, tetapi `--oc-primary-600` tidak didefinisikan, sehingga kelas tersebut tidak menghasilkan warna. `get-design-tokens` menandainya ⚠️.
- **19 nama ikon di contoh tidak ada di set ikon.** Contohnya `home`, `settings`, `mail`, `star`, `bell`, `lock`, `eye`, `clock`, dan `info-circle`, dipakai di contoh Draggable, DraggableList, Dropdown, DropdownItem, EmptyPage, Input, dan Header. Contoh tersebut perlu diperbaiki, atau ikonnya ditambahkan.
- 34 komponen tidak punya story (kebanyakan sub-komponen). 158/159 slot dan 189/1031 props belum punya deskripsi. 120/145 komponen belum punya `use_for`.

---

## Temuan stabilitas keseluruhan (belum dikerjakan)

Diurutkan berdasarkan prioritas. Belum ada yang diubah di branch ini.

### P0: Kritis

**1. Publish ke npm gagal sejak 21 Sep 2026.**
Workflow `Publish` gagal di 4 run terakhir (#1308, #1309, #1320, #1326) dengan error
`npm error 404 Not Found - PUT https://registry.npmjs.org/@orchidui%2fcore`. Ini pola khas trusted publishing (OIDC) yang belum atau tidak lagi dikonfigurasi untuk repo/workflow ini di npm, atau versi npm di runner terlalu lama untuk OIDC. Akibatnya `package.json` sudah di 2.0.0, sementara npm masih `latest 1.113.0` / `beta 1.115.2`, sehingga perubahan sejak September belum sampai ke konsumen.
*Aksi:* cek pengaturan "Trusted publisher" di npmjs.com untuk `@orchidui/core` dan `@orchidui/dashboard` (nama repo, nama file workflow `publish.yml`, environment). Pastikan juga npm ≥ 11.5 di runner.

**2. Import CSS paket tidak bisa di-resolve.**
`packages/core/package.json` dan `packages/dashboard/package.json` hanya mengekspor `./dist/style.css`. Sejak Vite 6, nama file CSS hasil build lib mengikuti nama paket, yaitu `core.css` / `dashboard.css`. Saya cek tarball yang sudah terbit (`@orchidui/core@1.113.0` dan `1.115.2`): keduanya hanya berisi `dist/core.css`. Jadi `import '@orchidui/core/dist/style.css'` gagal karena filenya tidak ada, dan `…/dist/core.css` juga diblokir oleh `exports`. `llms.txt` dan instruksi MCP pun menyebut `style.css`.
*Aksi (pilih satu):* set `build.lib.cssFileName: 'style'` di kedua `vite.config.js`, atau tambahkan entri `exports` untuk `./dist/core.css`. Sebelum memilih, cek dulu bagaimana aplikasi konsumen saat ini meng-import CSS-nya.

### P1: Tinggi

**3. Tidak ada CI quality gate.** Satu-satunya workflow langsung `npm publish` setiap ada push ke `development`/`sandbox`. Tidak ada lint, test, atau build check di PR.
*Aksi:* tambahkan workflow PR yang menjalankan `npm ci`, `npm run lint` (tanpa `--fix`), `npm test`, `npm run build:core && build:dashboard`, lalu `npm run build:json && npm run test:mcp`. Jadikan workflow ini syarat sebelum publish.

**4. Deploy MCP tidak otomatis dan statusnya tidak jelas.** `fly.toml` ada, tetapi tidak ada deploy di CI, dan `https://orchidui-mcp.fly.dev/health` tidak merespons saat dicek. Akibatnya docs MCP bisa basi dibanding kode.
*Aksi:* tambahkan job `flyctl deploy` setelah merge ke `development`, dan pastikan URL produksi resmi tercatat di README. Build Docker belum bisa saya tes karena Docker tidak tersedia di mesin ini. Layout runtime-nya sudah saya simulasikan dan berjalan dengan benar.

**5. Lint: 39 error dan 54 warning.**
- 21 `no-unused-vars` dan 2 `vue/no-unused-vars`.
- 13 `vue/multi-word-component-names`. Ini sebagian besar disengaja (nama seperti `Button`), jadi sebaiknya rule-nya dimatikan di config.
- 1 `vue/require-v-for-key` di `packages/dashboard/src/Dashboard/Charts/BarRaceChart/OcBarRaceChart.vue:4`. Ini bug render yang nyata.
- 1 parsing error di `OcTextEditor.vue:96` (static class field). Ini masalah config, bukan kode: `.eslintrc.cjs` belum memakai `parserOptions.ecmaVersion: 2022`.
- `no-undef 'EyeDropper'` adalah false positive karena sudah ada feature detection (`window.EyeDropper`).

Catatan: script `npm run lint` memakai `--fix`, sehingga tidak cocok untuk CI.

**6. Coverage test minim.** Hanya ada `components.test.js` (semua export terdefinisi) dan `FloatContent.test.js`.
*Aksi:* tambahkan test perilaku untuk komponen dengan logika paling kompleks dan paling sering dipakai: `Select`, `DataTable`/`NewTable`, `FormBuilder`, `DatePicker`, `Modal`, `Input`.

### P2: Kualitas konten docs (langsung memengaruhi kualitas jawaban AI)

Masalah di bagian ini ada di isi dokumentasi, bukan di MCP. Kodenya sudah benar, tetapi datanya tipis:

| Gap | Jumlah | Contoh |
|-----|--------|--------|
| Komponen yang hanya punya contoh playground (belum ada contoh yang ditulis manual) | **21** | `Modal`, `ConfirmationModal`, `Tabs`, `Accordion`, `Pagination`, `Tag`, `FilterSearch`, `Popper`, `ComplexDatePicker` |
| Komponen tanpa story/contoh sama sekali | **34** | `TableHeader`, `Option`, `SidebarHead`, `Step`, `ExpandingTable`, `HeaderLeft` |
| Slot tanpa deskripsi (`<!-- @slot -->` hanya dipakai di 1 file) | **158 / 159** | — |
| Props tanpa JSDoc | **189 / 1031** | — |
| Komponen tanpa `use_for` | **120 / 145** | — |
| Event tanpa JSDoc | **38 / 182** | — |
| Nama ikon di contoh yang tidak ada di set ikon | **19** | `home`, `settings`, `mail` |

*Aksi:* tulis contoh manual untuk `Modal`, `ConfirmationModal`, `Tabs`, dan `Pagination` sebagai pengganti contoh playground. Setelah itu tambahkan `@slot` untuk komponen composite. Bisa juga ditambahkan check di `build:json` yang menampilkan warning (atau gagal di CI) untuk komponen baru yang tidak punya contoh/deskripsi.

### P3: Kebersihan & maintainability

7. ~~`json/package.json` mendeklarasikan dependency MCP yang tidak dipakai.~~ Sudah diperbaiki di fase 1b: dependency tersebut dibuang, dan `prettier` ditambahkan secara eksplisit.
8. Parser di `json/lib/parse-stories.js` dan `parse-index.js` berbasis regex, jadi rapuh terhadap perubahan format story. Test integritas yang baru akan menangkap sebagian regresi. Dalam jangka panjang, pertimbangkan parser AST (misalnya `@babel/parser` atau `oxc-parser`).
9. Di `.gitignore`, komentar dan pattern bergabung menjadi satu baris (`# MCPnode_modules`). Efeknya tidak ada karena `node_modules` sudah di-ignore di atasnya, tapi tetap membingungkan.
10. Ada folder kosong yang tidak sengaja dibuat di root, `publichttps:`.
11. `engines.node` bernilai `^24.22.1 || >=26.12.1`, sementara Node lokal masih 26.11.1, sehingga npm menampilkan warning. Samakan dengan `.nvmrc`.

---

## Roadmap usulan

| Fase | Fokus | Item |
|------|-------|------|
| **1** ✅ | MCP ramah AI | Semua bagian "Fase 1" di atas |
| **1b** ✅ | Konteks MCP | Contoh dari playground, relasi antar komponen, link Storybook, `get-guide`, `search-icons`, `get-design-tokens` |
| **2** | Rilis & stabilitas | P0-1 (publish), P0-2 (CSS export), kirim token `--oc-*` di dalam paket, P1-3 (CI gate), P1-4 (deploy MCP otomatis) |
| **3** | Konten docs untuk AI | P2: contoh untuk 55 komponen (mulai dari Modal/Tabs/Pagination), `@slot`, `use_for`, check kelengkapan di build |
| **4** | Kualitas kode | P1-5 lint bersih (lalu wajib di CI), P1-6 test perilaku komponen inti, P3 |
