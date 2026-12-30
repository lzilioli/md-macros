# md-macros

A Markdown parser and macro engine for Node.js, written in TypeScript.

[![lint, build, and test](https://github.com/lzilioli/md-macros/actions/workflows/nodejs.yml/badge.svg?branch=stable)](https://github.com/lzilioli/md-macros/actions/workflows/nodejs.yml)

md-macros does two jobs:

1. **Parse Markdown.** `parseMacrosFromMd` reads a document and gives back everything in it: headings, tasks, list items, links, images, reference definitions, Obsidian wiki links, tags, code, block quotes and macro calls. Each one comes with where it sits in the file (offset and line number).
2. **Expand macros.** `replaceMacrosInMd` finds calls like `[[macro:youtube url="..."]]` and replaces each one with whatever your macro function returns.

It also ships a small CLI that builds this README from `README.tmpl.md`.

# Table of Contents

-   [md-macros](#md-macros)
-   [Installation](#installation)
-   [Parsing Markdown](#parsing-markdown)
    -   [Example](#example)
-   [Macros](#macros)
    -   [Overview](#overview)
        -   [Sample Use Case](#sample-use-case)
    -   [Macro syntax](#macro-syntax)
    -   [replaceMacrosInMd](#replacemacrosinmd)
    -   [Writing your own macros](#writing-your-own-macros)
    -   [Bundled macros](#bundled-macros)
        -   [youtube](#youtube)
        -   [mdToc](#mdtoc)
        -   [inlineFile](#inlinefile)
-   [Command line](#command-line)
-   [Types](#types)
-   [Changelog](#changelog)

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
import { ParsedMacros, parseMacrosFromMd } from '@lzilioli/md-macros';

export async function parseMacrosFromMdUsageExample(): Promise<void> {
    const md: string = `
Hello #tag

[Link](/home)
Here is some inline code \`code\`

YouTube macro: [[macro:youtube url="<youtube embed url>"]]

Image: ![alt text](www.example.com/example.png "Title Text")

[Reference style link][link1]

# Todo List

- [ ] What?
- [X] This is cool
    - [ ] This is a child task

# Multiple lists per note

- [ ] Nice!

[link1]: https://www.example.com

# Wiki Links!

[[Link Target#header|Title Text]]
[[Link Target]]
[[Link Target#header]]
[[Link Target|Title Text]]
    `;

    const EXPECTED_PARSED_MACROS: ParsedMacros = parseMacrosFromMd(md);

    console.log(EXPECTED_PARSED_MACROS)
}
```

<details>
<summary>What <code>parseMacrosFromMd</code> returns for the document above</summary>

```typescript
import { ParsedMacros } from '../lib/typedefs';
import { EMPTY_PARSE_RESULTS } from '../lib/EMPTY_PARSE_RESULTS';

export const EXPECTED_PARSED_MACROS: ParsedMacros = {
    ...EMPTY_PARSE_RESULTS,
    custom: [{
        name: 'youtube',
        args: { url: '<youtube embed url>' },
        fullMatch: '[[macro:youtube url="<youtube embed url>"]]',
        index: 75,
        line: 6,
    }],
    headers: [{
        content: "# Todo List",
        index: 213,
        length: 11,
        level: 1,
        line: 12,
        text: "Todo List",
    }, {
        content: "# Multiple lists per note",
        index: 289,
        length: 25,
        level: 1,
        line: 18,
        text: "Multiple lists per note",
    }, {
        "content": "# Wiki Links!",
        "index": 363,
        "length": 13,
        "level": 1,
        "line": 24,
        "text": "Wiki Links!",
    }],
    img: [{
        isReferenceStyle: false,
        altText: "alt text",
        src: "www.example.com/example.png",
        title: "Title Text",
        fullMatch: "![alt text](www.example.com/example.png \"Title Text\")",
        index: 127,
        line: 8,
    }],
    quotes: [],
    references: {
        "link1": {
            "fullMatch": "[link1]: https://www.example.com",
            "title": "",
            "value": "https://www.example.com",
        }
    },
    links: [{
        altText: 'Link',
        fullMatch: '[Link](/home)',
        href: '/home',
        isReferenceStyle: false,
        title: "",
        index: 13,
        line: 3,
    }, {
        altText: "",
        fullMatch: "[Reference style link][link1]",
        href: "https://www.example.com",
        isReferenceStyle: true,
        referenceKey: "link1",
        title: "Reference style link",
        index: 182,
        line: 10,
    }],
    wikiLinks: [
    {
        "fullMatch": "[[Link Target#header|Title Text]]",
        "index": 378,
        "line": 26,
        "header": "header",
        "blockId": "",
        "targetName": "Link Target",
        "title": "Title Text",
        "isEmbed": false,
    },
    {
        "fullMatch": "[[Link Target]]",
        "index": 412,
        "line": 27,
        "header": "",
        "blockId": "",
        "targetName": "Link Target",
        "title": "Link Target",
        "isEmbed": false,
    },
    {
        "fullMatch": "[[Link Target#header]]",
        "index": 428,
        "line": 28,
        "header": "header",
        "blockId": "",
        "targetName": "Link Target",
        "title": "Link Target",
        "isEmbed": false,
    },
    {
        "fullMatch": "[[Link Target|Title Text]]",
        "index": 451,
        "line": 29,
        "header": "",
        "blockId": "",
        "targetName": "Link Target",
        "title": "Title Text",
        "isEmbed": false,
    }
    ],
    codeBlocks: [{
        content: '`code`',
        type: 'inline',
        index: 46,
        length: 6,
        line: 4,
        endLine: 4,
    }],
    tags: [{
        fullMatch: ' #tag',
        index: 6,
        length: 5,
        tag: '#tag',
        line: 1,
    }],
    tasks: [{
        completed: false,
        content: "- [ ] What?\n",
        indentLevel: 0,
        index: 226,
        length: 11,
        line: 14,
        parent: {
            content: "# Todo List",
            index: 213,
            length: 11,
            level: 1,
            line: 12,
            text: "Todo List",
        }
    }, {
        completed: true,
        content: "- [X] This is cool\n",
        indentLevel: 0,
        index: 238,
        length: 18,
        line: 15,
        parent: {
            content: "# Todo List",
            index: 213,
            length: 11,
            level: 1,
            line: 12,
            text: "Todo List",
        }
    }, {
        completed: false,
        content: "    - [ ] This is a child task\n",
        indentLevel: 2,
        index: 257,
        length: 30,
        line: 16,
        parent: {
            completed: true,
            content: "- [X] This is cool\n",
            indentLevel: 0,
            index: 238,
            length: 18,
            line: 15,
            parent: {
                content: "# Todo List",
                index: 213,
                length: 11,
                level: 1,
                line: 12,
                text: "Todo List",
            }
        }
    }, {
        completed: false,
        content: "- [ ] Nice!\n",
        indentLevel: 0,
        index: 316,
        length: 11,
        line: 20,
        parent: {
            content: "# Multiple lists per note",
            index: 289,
            length: 25,
            level: 1,
            line: 18,
            text: "Multiple lists per note",
        }
    }],
    lists: [
        {
            "index": 226,
            "length": 11,
            "content": "- [ ] What?",
            "line": 14,
            "endLine": 14,
            "column": 0,
            "marker": "-",
            "task": " ",
            "parentLine": null,
            "listLine": 14,
            "listEndLine": 16,
            "blockId": ""
        },
        {
            "index": 238,
            "length": 18,
            "content": "- [X] This is cool",
            "line": 15,
            "endLine": 15,
            "column": 0,
            "marker": "-",
            "task": "X",
            "parentLine": null,
            "listLine": 14,
            "listEndLine": 16,
            "blockId": ""
        },
        {
            "index": 261,
            "length": 26,
            "content": "- [ ] This is a child task",
            "line": 16,
            "endLine": 16,
            "column": 4,
            "marker": "-",
            "task": " ",
            "parentLine": 15,
            "listLine": 14,
            "listEndLine": 16,
            "blockId": ""
        },
        {
            "index": 316,
            "length": 11,
            "content": "- [ ] Nice!",
            "line": 20,
            "endLine": 20,
            "column": 0,
            "marker": "-",
            "task": " ",
            "parentLine": null,
            "listLine": 20,
            "listEndLine": 20,
            "blockId": ""
        }
    ],
};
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
import {replaceMacrosInMd, macros} from '@lzilioli/md-macros';

export async function replaceMacrosInMdUsageExample(): Promise<void> {
    const md: string = `Hello [[macro:youtube url="<youtube embed url>"]]`;

    const rendered: string = await replaceMacrosInMd(md, {youtube: macros.youtube});

    console.log(rendered)
    /*
        Hello <iframe
            width="560"
            height="315"
            src="<youtube embed url>"
            frameborder="0"
            allowfullscreen
        ></iframe>
    */

    // How to skip an undefined macro
    const renderedWithSkipped: string = await replaceMacrosInMd(
        md,
        {},
        // tells the component to skip over the youtube macro
        // matched against macro names using minimatch
        // https://www.npmjs.com/package/minimatch
        ['*']
    );
    console.log(renderedWithSkipped);
    // Hello [[macro:youtube url="<youtube embed url>"]]
}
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
import {defineMacro, MacroSet, replaceMacrosInMd, z} from '@lzilioli/md-macros';

export async function creatingMacrosUsageExample(): Promise<void> {
    const macros: MacroSet = {
        // A macro with no arguments still declares an (empty) schema
        hello: defineMacro({
            args: z.object({}),
            run: async (): Promise<string> => 'hello',
        }),
        world: defineMacro({
            args: z.object({}),
            run: async (_args: object, mdText: string): Promise<string> => {
                // this example shows that mdText (the original text) is passed as
                // the second argument to the macro
                console.log(mdText);
                /*
                    [[macro:greeting greeting="Hello" name="User"]]
                        [[macro:hello]] [[macro:world]]
                 */
                return 'world';
            },
        }),
        // A macro that takes arguments. The schema is checked before any
        // macro runs, so `name` and `greeting` arrive as strings, and a call
        // with a missing or misspelled argument throws, naming its line.
        greeting: defineMacro({
            args: z.object({
                name: z.string(),
                greeting: z.string(),
            }),
            run: async ({name, greeting}: {name: string; greeting: string}): Promise<string> => `${greeting}, ${name}:`,
        }),
    };

    const md: string = `[[macro:greeting greeting="Hello" name="User"]]
    [[macro:hello]] [[macro:world]]`;

    await replaceMacrosInMd(md, macros)
    .then((rendered: string) => {
        console.log(rendered === `Hello, User:
    hello world`); // true
        console.log(rendered);
        /*
            Hello, User:
                hello world
        */
    });
}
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
import type { z } from 'zod';

// A macro argument's value as written in the markdown. `"true"` and `"false"`
// become booleans. Everything else stays text, so use z.coerce.number() in a
// schema to get a number.
export type MacroArgValue = string | boolean;

export interface MacroArgs {
	[name: string]: MacroArgValue;
}

// Marks objects made by defineMacro, so replaceMacrosInMd can refuse anything else.
export const MACRO_DEFINITION: unique symbol = Symbol.for('@lzilioli/md-macros/macro-definition');

// A macro made with defineMacro: a strict zod schema for its arguments, and
// the function that turns a call into text.
export interface MacroDefinition<Args extends object = object> {
	readonly [MACRO_DEFINITION]: true;
	readonly args: z.ZodType<Args>;
	run(args: Args, mdText: string): Promise<string>;
}

// The macros passed to replaceMacrosInMd, keyed by the name used in the markdown.
export interface MacroSet {
	[name: string]: MacroDefinition;
}

export interface Macro {
	name: string;
	args: MacroArgs;
	fullMatch: string;
	index: number; // offset of fullMatch in the markdown
	line: number; // 0-based line fullMatch starts on
}

// Returned from parseMacrosFromMd
export interface ParsedMacros {
	img: ParsedImage[];
	custom: Macro[];
	references: ParsedReferences;
	links: ParsedLink[];
	codeBlocks: ParsedCodeBlock[];
	tags: ParsedTag[];
	quotes: ParsedBlockQuote[];
	headers: ParsedHeader[];
	tasks: ParsedTask[];
	wikiLinks: WikiLink[];
	lists: ParsedListItem[];
}

export interface ParsedImage {
	src: string;
	title: string;
	altText: string;
	fullMatch: string;
	isReferenceStyle: boolean;
	referenceKey?: string;
	index: number; // offset of fullMatch in the markdown
	line: number; // 0-based line fullMatch starts on
}

export interface ParsedLink {
	href: string;
	title: string;
	altText: string;
	fullMatch: string;
	isReferenceStyle: boolean;
	referenceKey?: string;
	index: number; // offset of fullMatch in the markdown
	line: number; // 0-based line fullMatch starts on
}

export interface WikiLink {
	// Obsidian-style wiki links, all forms:
	//   [[Link Target]]
	//   [[Link Target|Title Text]]
	//   [[Link Target#header]]
	//   [[Link Target#header|Title Text]]
	//   [[#header]]                      (same-note link; targetName is "")
	//   [[Link Target#^blockId]]         (block reference)
	//   ![[Link Target]]                 (embed / transclusion; isEmbed is true)
	targetName: string; // "Link Target" — empty string for same-note links ([[#header]])
	header: string | ''; // the "#header" portion, "" if absent or if a block reference
	blockId: string | ''; // the "#^blockId" portion (without the caret), "" if absent
	title: string | ''; // explicit "|Title Text"; falls back to targetName (or header/blockId for same-note links)
	isEmbed: boolean; // true when the link is an embed/transclusion (prefixed with "!")
	fullMatch: string; // the full match of the wiki link, e.g. "[[Link Target#header|Title Text]]"
	index: number; // offset of fullMatch in the markdown
	line: number; // 0-based line fullMatch starts on
}

export interface ParsedReferences {
	[key: string]: {
		value: string;
		title: string;
		fullMatch: string;
	};
}

export interface ParsedTag {
	tag: string;
	fullMatch: string;
	index: number;
	length: number;
	line: number; // 0-based line the tag is on
}

export interface ParsedBlock {
	index: number;
	length: number;
	content: string;
}

export type ParsedBlockQuote = ParsedBlock;

export type ParsedCodeBlock = ParsedBlock & {
	type: 'inline' | 'block';
	/** 0-based first and last lines of the code. For a fenced block these are the fence lines. */
	line: number;
	endLine: number;
}

export type ParsedTask = ParsedBlock & {
	completed: boolean;
	line: number;
	indentLevel: number;
	/**
	 * Can be null if task is at top of page
	 */
	parent: ParsedHeader | ParsedTask | null;
}

export type ParsedHeader = ParsedBlock & {
	line: number;
	text: string;
	level: 1 | 2 | 3 | 4 | 5 | 6;
}

/**
 * One list item (`- item`, `* item`, `+ item`, `1. item`, `1) item`), task or
 * not, as CommonMark reads the list. Nested items are separate entries that
 * point at their parent.
 */
export type ParsedListItem = ParsedBlock & {
	/** 0-based line of the item's marker. */
	line: number;
	/** 0-based last line of the item's own text: continuation lines, not nested items. */
	endLine: number;
	/** 0-based column of the marker on its line. */
	column: number;
	/** The marker as written: '-', '*', '+', or an ordered marker such as '1.' or '2)'. */
	marker: string;
	/** For a task, the character between the brackets (' ', 'x', '-', '/', ...); null for a plain item. */
	task: string | null;
	/** 0-based line of the item this one is nested under; null for an item at the top of its list. */
	parentLine: number | null;
	/** 0-based first and last lines of the outermost list the item belongs to. */
	listLine: number;
	listEndLine: number;
	/** The block id at the end of the item's text (`^my-id`), without the caret; '' when there is none. */
	blockId: string;
}
```

# Changelog

See [CHANGELOG.md](CHANGELOG.md).
