# md-macros

A Markdown parser and macro engine for Node.js, written in TypeScript.

[![lint, build, and test](https://github.com/lzilioli/md-macros/actions/workflows/nodejs.yml/badge.svg?branch=stable)](https://github.com/lzilioli/md-macros/actions/workflows/nodejs.yml)

md-macros does two jobs:

1. **Parse Markdown.** `parseMacrosFromMd` reads a document and gives back everything in it: headings, tasks, list items, links, images, reference definitions, Obsidian wiki links, tags, code, block quotes and macro calls. Each one comes with where it sits in the file (offset and line number).
2. **Expand macros.** `replaceMacrosInMd` finds calls like `[[macro:youtube url="..."]]` and replaces each one with whatever your macro function returns.

It also ships a small CLI that builds this README from `README.tmpl.md`.

[[macro:mdToc]]

# Installation

The package is published to the GitHub Packages registry. Point the `@lzilioli` scope at it, then install:

```bash
echo "@lzilioli:registry=https://npm.pkg.github.com" >> .npmrc
npm install @lzilioli/md-macros
```

GitHub Packages needs a login even for public packages. Use a personal access token with the `read:packages` scope (`npm login --scope=@lzilioli --registry=https://npm.pkg.github.com`).

md-macros needs Node.js 20 or newer.

# Parsing Markdown

`parseMacrosFromMd(md: string): ParsedMacros` takes a Markdown string and returns one object with an array (or map) for each kind of thing it found:

| Key | What it holds |
|:----|:--------------|
| `headers` | ATX headings (`#` to `######`): text, level and line. |
| `tasks` | Checkbox items (`- [ ]`, `- [x]`, `1. [ ]`): whether they're done, how deep they're indented, and their parent, which is the task above them or the heading they sit under. |
| `lists` | Every list item, task or not, as CommonMark reads the list: marker (`-`, `*`, `+`, `1.`, `2)`), the character in a task's box, first and last line, column, the line of the item it's nested under, the range of the outermost list, and an Obsidian block id (`^my-id`) at the end of the item. |
| `links` | Inline links (`[text](url "title")`), reference links (`[text][key]`) and shortcut references (`[key]`). Reference links get their URL from the matching definition. |
| `img` | Images, in the same three styles as links. |
| `references` | Reference definitions (`[key]: url "title"`), keyed by name. When a key is defined twice, the first one wins, as in CommonMark. |
| `wikiLinks` | Obsidian wiki links in every form: `[[Target]]`, `[[Target\|Alias]]`, `[[Target#Heading]]`, `[[#Heading]]` (same note), `[[Target#^block-id]]` (block reference) and `![[Target]]` (embed). |
| `tags` | Hashtags (`#tag`, `#nested/tag`). Tags inside code or block quotes are left out, and so are numbers like `#1`. |
| `codeBlocks` | Fenced and indented code blocks and inline code spans, with their content and first and last line. |
| `quotes` | Block quotes. |
| `custom` | Macro calls (`[[macro:name key="value"]]`): the macro's name and its arguments. `"true"` and `"false"` become booleans. |

Everything that comes from a spot in the file carries `index` (offset in the string) and `line` (0-based), so you can point back at the source or edit it in place.

The parser is forgiving. It is meant to read real notes, so it never gives up on a whole document because of one odd spot: a link title without quotes is kept as written, and a duplicate reference key is ignored. Wiki links and tags inside code are skipped, the way Obsidian does it.

## Example

```typescript
[[macro:inlineFile path="examples/parse-macros-from-md-usage.ts"]]
```

<details>
<summary>What <code>parseMacrosFromMd</code> returns for the document above</summary>

```typescript
[[macro:inlineFile path="tests/expected-parsed-macros.ts"]]
```

</details>

# Macros

## Overview

There have been lots of requests and proposals over the years for an official spec for a rich and extensible version of markdown. People want to be able to write clean and succinct text in their markdown files, and have it rendered into complex html components, without the need for  inline html in their markdown files.

* https://stackoverflow.com/questions/24580042/github-markdown-are-macros-and-variables-possible
* https://github.com/howardroark/Markdown-Macros

To John Gruber's (the creator of Markdown) credit, he designed Markdown to be lightweight, and he has stuck to his original spec. It is unlikely we will see an overhaul to the markdown specification that would bring features like macros or more rich rendering capabilities to the markdown language itself.

The best thing about markdown is that it's plain text. It is easy to `pre-` or `post-` process any markdown text without interfering with other steps of the text processing pipeline. This is how `mdmacros` works. Technically, this module can work on any text, not just markdown.

### Sample Use Case

If you want to embed a YouTube video in a markdown document without `mdmacros`, you'd do this:

```md
This is my regular markdown document. If I wanted to include
a youtube video embed, this is what I would do today:

<iframe width="560" height="315" src="<youtube-embed-url>"
    frameborder="0" allowfullscreen></iframe>
```

This is not ideal for two reasons:

1. This can get hairy for complex markup
2. Your content creators shouldnt have to know html to create rich, interactive content.

`md-macros` lets you define your own macros that enable you to simplify the same file to this:

```md
This is my super clean markdown document thanks to md-macros!
This is all I need to type in order to include a video.
[[macro:youtube url="<youtube-embed-url>"]]
```

A clear improvement.

## Macro syntax

A macro call is the word `macro:` and a macro name inside double square brackets, followed by any arguments, written like HTML attributes:

```md
[[macro:youtube url="https://www.youtube.com/embed/abc123"]]
[[macro:greeting greeting="Hello" name="User" loud=true]]
```

- The `macro:` prefix is required. It keeps macro calls apart from wiki links, which use the same brackets.
- A call can span several lines.
- Argument names keep their capital letters: `myArg="x"` arrives as `myArg`.
- Argument values `"true"` and `"false"` arrive as booleans. Every other value arrives as text, so `count="3"` is the string `"3"` until a schema turns it into a number.
- Put a backslash in front of a call (`\[[macro:...]]`) to leave it as text. This README does that to show calls without running them.

## replaceMacrosInMd

```typescript
async function replaceMacrosInMd(
	md: string,
	macros: MacroSet = bundledMacros,
	skipMacroNamePatterns: string[] = []
): Promise<string>
```

Finds every macro call in `md`, runs the matching macro from `macros`, and puts the result where the call was.

- Every call is checked before any macro runs. A call to a macro that isn't in `macros`, a missing required argument, an argument name the macro doesn't declare, or a value its schema refuses is an error.
- When there are errors, nothing runs. It throws one error that lists every bad call with its line number:

  ```
  md-macros found 2 problems with macro calls:
    line 3: imageCallout: missing required argument "title"
    line 9: imageCallout: unknown argument "widht"
  ```

- It throws if a macro in `macros` wasn't made with `defineMacro`.
- `skipMacroNamePatterns` are [minimatch](https://www.npmjs.com/package/minimatch) patterns matched against macro names. Calls they match are left in the text untouched. `['*']` skips everything, and `['!mdToc']` skips everything except `mdToc`. That lets you expand macros in several passes.
- Macros run one at a time, in the order they appear.

```typescript
[[macro:inlineFile path="examples/replace-macros-in-md-usage.ts"]]
```

## Writing your own macros

Make a macro with `defineMacro`. It takes a [zod](https://zod.dev) object listing the macro's arguments, and a `run` function that returns a Promise for a string:

```typescript
import { defineMacro, z } from '@lzilioli/md-macros';

const imageCallout = defineMacro({
	args: z.object({
		path: z.string(),
		title: z.string(),
		width: z.coerce.number().optional(),
	}),
	run: async ({ path, title, width }) => `<img src="${path}" title="${title}" width="${width}">`,
});
```

1. `args` declares every argument the macro takes. md-macros makes the schema strict, so an argument name it doesn't list is an error. That catches typos like `widht`. Use `.optional()` and `.default()` for optional arguments, `z.coerce.number()` for numbers, and `.refine()` for rules that involve more than one argument, like "pass `path` or `url`".
2. `run` gets the arguments after they pass the schema, typed from it. It never sees a call with bad arguments.
3. `run`'s second argument, `mdText`, is the whole original document, before any replacements. Macros like `mdToc` use it to look at the rest of the file.

Build schemas with the `z` that md-macros exports, so they come from the same copy of zod that checks them. TypeScript only knows which arguments are required when your project has `strict` turned on, as zod requires. Without it, every argument's type is optional, but calls are still checked when the markdown runs.

`replaceMacrosInMd` only accepts macros made with `defineMacro`. Plain functions are refused.

```typescript
[[macro:inlineFile path="examples/creating-macros-usage.ts"]]
```

## Bundled macros

The package exports three ready-made macros as `macros`. Each is a `defineMacro` result, so `macros.inlineFile.run({ path: 'notes.md' }, '')` calls one directly.

### youtube

Returns an `<iframe>` embed for a YouTube video.

- `url` (required): the video's embed URL.

### mdToc

Replaces the call with a table of contents built from the document's headings. The table of contents at the top of this README comes from `\[[macro:mdToc]]`.

- `anchors` (optional): how the heading links are written.
  - `"github"` (default): the anchors GitHub gives headings, so the links work on GitHub. Repeated headings get `-1`, `-2` and so on.
  - `"kebab"`: lodash's `kebabCase` of the heading text. This was the only style before 11.2.0. Use `\[[macro:mdToc anchors="kebab"]]` to keep it.
  - Any other value is an error.

### inlineFile

Replaces the call with the contents of a file. This README uses it for every code sample, so the samples are the same files the tests run.

- `path` (required): the file to read, relative to the folder you run from. It throws if the file isn't there.

# Command line

The `mdmacros` command expands `mdToc` and `inlineFile` calls in a file and writes the result to another file:

```bash
npx mdmacros README.tmpl.md README.md
```

It runs `mdToc` first, then `inlineFile`, so the table of contents only lists the template's own headings and not headings inside inlined files. Any other macro call is left as it is.

This README is built that way from [`README.tmpl.md`](README.tmpl.md).

# Types

```typescript
[[macro:inlineFile path="./lib/typedefs.ts"]]
```

# Changelog

See [CHANGELOG.md](CHANGELOG.md).
