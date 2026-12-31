# Changelog

All notable changes to `@lzilioli/md-macros`. Versions follow [semantic versioning](https://semver.org): a major version bump means existing code may need changes.

## 12.0.1 (2026-12-31)

**Fixes:**

- Macro output is inserted exactly as the macro returned it. Before, `$&`, `$1`, `$'` and similar patterns in the output were treated as JavaScript replacement patterns and garbled.
- Each call is replaced at its own position. Before, md-macros replaced the first matching text, so an escaped `\[[macro:x]]` that came before a real `[[macro:x]]` was replaced instead of the real call.
- `mdToc` and the parsed `headers` leave out `#` lines inside fenced code blocks (```` ``` ```` or `~~~`). Before, a shell comment in a code block showed up in the table of contents.
- The package is built with TypeScript's `strict` mode. The published types now mark required arguments as required: `macros.youtube` takes `{url: string}`, not `{url?: string}`. A few states that can't happen now throw a clear error instead of continuing with `undefined`.

## 12.0.0 (2026-12-29)

Every macro now declares its arguments with a [zod](https://zod.dev) schema, and every call is checked before any macro runs.

**Breaking changes:**

- Macros must be made with the new `defineMacro({ args, run })`. `args` is a zod object listing the macro's arguments, and `run` gets them checked and typed. `replaceMacrosInMd` refuses plain function macros, and the `MacroMethod` type is gone. To move a macro over, put its arguments in a `z.object` and its function in `run`:

  ```typescript
  // 11.x
  postLink: async (args: {slug: string}) => `/blog/${args.slug}`,
  // 12.0.0
  postLink: defineMacro({
  	args: z.object({ slug: z.string() }),
  	run: async ({ slug }: {slug: string}) => `/blog/${slug}`,
  }),
  ```

- Schemas are strict. A call with an argument name the macro doesn't declare is an error. Before, a misspelled argument like `widht="300px"` was silently dropped.
- `replaceMacrosInMd` checks every call first. If any call names an unknown macro or has bad arguments, nothing runs, and it throws one error listing every bad call with its line number. The message for an unknown macro changed to `line 5: nope: no macro named "nope" was passed`.
- The bundled `youtube`, `mdToc` and `inlineFile` are `defineMacro` results now, not functions. Call one directly with `macros.inlineFile.run({ path }, mdText)`. Their old hand-written error messages are replaced by the schema's, such as `missing required argument "url"`. `mdToc` with an `anchors` value other than `"github"` or `"kebab"` is now refused before anything runs.
- Argument names keep their capital letters. Before, `myArg="x"` arrived as `myarg`, because arguments are read as HTML attributes, which are lowercased.

**Other changes:**

- `parseMacrosFromMd` results: each `custom` macro now carries `index` and `line`, like links and images. Its `args` type is `MacroArgs` (text or boolean values) instead of `unknown`.
- New exports: `defineMacro`, `z` (the copy of zod md-macros uses, to build schemas with), and the types `MacroDefinition`, `MacroSet`, `MacroArgs` and `MacroArgValue`.
- zod 4 is a new dependency.

## 11.2.0 (2026-12-27)

- `mdToc` now writes the anchors GitHub gives headings, so table of contents links work on GitHub. Repeated headings get `-1`, `-2` and so on. The new `anchors` argument picks the style: `anchors="github"` (the default) or `anchors="kebab"` for the old lodash `kebabCase` anchors. **This changes the links in existing tables of contents.** Add `anchors="kebab"` to keep the old ones.
- Fixed the README. Since 8.0.0 its code samples showed up as raw `[[inlineFile path="..."]]` text, because the template still used the call syntax from before the `macro:` prefix. The README now also documents the parser in full.
- CI now fails when `README.md` doesn't match what `README.tmpl.md` builds.
- The package is now compiled with plain `tsc` instead of a webpack bundle. `dist/lib` holds one CommonJS file per source file. `types` now points at `dist/lib/index.d.ts`, so the functions are typed too, not only the result types, and the type declarations keep their doc comments.
- Gulp and webpack are gone from the build. The npm scripts call `tsc`, `eslint` and `mocha` directly, tests run through `tsx`, and `npm install` turns on the repo's git hooks.
- Upgraded dependencies to clear security alerts. CI no longer tests Node.js 18, which can't load the new `parse5`. Node.js 20 or newer is needed, and `package.json` now says so in `engines`.

## 11.1.0 (2026-11-22)

- New `lists` result: every list item (bullet or numbered, task or not) as CommonMark reads it, with its marker, task character, first and last line, column, parent item, outermost list and block id.
- Links, images and wiki links now carry `index` and `line`. Tags carry `line`. Code blocks carry `line` and `endLine`.

## 11.0.0 to 11.0.5 (2026-06)

- **11.0.0 (breaking):** wiki links now cover every Obsidian form: aliases, headings, same-note links (`[[#Heading]]`), block references (`[[Target#^id]]`) and embeds (`![[Target]]`). `WikiLink` gained `blockId` and `isEmbed`. Parsing became forgiving: unquoted link and reference titles are kept as written, and a duplicate reference key keeps the first definition. Before, each of these threw and stopped the whole parse.
- **11.0.1:** wiki links inside code are skipped. `[[A\|B]]`, the pipe escape Obsidian uses in tables, now reads as target `A` with alias `B`.
- **11.0.2 / 11.0.3:** 11.0.2 stopped reading CSS hex colors as tags by looking at what the tag looked like. That also dropped real tags like `#cafe`, so 11.0.3 reverted it. Tags are now left out only when they sit inside code or a block quote.
- **11.0.4:** fixed a regular expression that could hang the parser on a document with many unclosed `[[macro:` openers.
- **11.0.5:** removed two dependencies the package didn't use.

## 10.0.0 (2025-07-30)

- Moved to current Node.js versions. CI tests Node.js 18 to 24, and the old Node.js 12 and 16 builds were dropped. The build tools and ESLint were upgraded.
- 10.0.1 and 10.0.2 fixed the publish workflow.

## 9.0.0 (2024-06-05)

- New `wikiLinks` result: `[[Target]]`, `[[Target|Title]]`, `[[Target#Heading]]` and `[[Target#Heading|Title]]`.
- **9.0.1:** macro arguments `"true"` and `"false"` now reach the macro as booleans.

## 8.0.0 (2024-06-05)

- **Breaking:** a macro call must start with `macro:`. Write `[[macro:youtube url="..."]]` where you used to write `[[youtube url="..."]]`. This keeps macro calls apart from wiki links, which use the same brackets. (The version was first bumped to 7.0.0 for this change, but 7.0.0 was never released.)

## 6.0.0 (2023-01-26)

- The library is now built as a UMD bundle with an ES2022 target, instead of CommonJS with an ES6 target.

## 5.0.0 (2023-01-26)

- Updated dependencies. Headings are now parsed by md-macros itself instead of remark, which was removed.

## 4.0.0 (2023-01-22)

- New `headers` result: every heading with its text, level and line.
- Tasks now have a `parent`: the task they're nested under, or the heading they sit under.
- All types are exported from the package.

## 3.0.0 to 3.5.0 (2020-06 to 2021-01)

- **3.0.0 (breaking):** `parseMacrosFromMd` returns an object of result lists instead of only macro calls. It started with `img` for images.
- **3.0.x:** added `links` and `references`, plus reference-style and shortcut-reference links and images. Macro calls can be escaped with a backslash (`\[[macro:...]]`) so they stay as text. Task checkboxes are no longer read as links.
- **3.1.0:** shortcut-reference links inside code are skipped. **3.1.1** stopped `mdToc` from leaking a stray "Table of Contents End" heading.
- **3.2.0:** new `codeBlocks` and `tags` results. The 3.2.x releases tightened what counts as a tag: not headings, not numbers like `#1`, not text in code, and no trailing `:` or `.`. Code is now found with the CommonMark parser.
- **3.3.0:** code blocks say whether they're `inline` or `block`.
- **3.4.0:** new `quotes` result for block quotes. Tags inside quotes are left out. The 3.4.x releases fixed quote positions and stopped reading phone-number labels as tags.
- **3.5.0:** new `tasks` result for checkbox items.

## 2.0.0 (2020-05-26)

- **Breaking:** macros must be async functions that return a Promise for a string.
- New `mdToc` macro, which writes a table of contents, and the `mdmacros` command, which builds a README from a template.
- **2.0.3:** new `inlineFile` macro.
- **2.0.11:** `replaceMacrosInMd` uses the bundled macros when you don't pass any.

## 1.0.0 (2020-05-11)

- First release: `replaceMacrosInMd`, `parseMacrosFromMd` and the `youtube` macro.
