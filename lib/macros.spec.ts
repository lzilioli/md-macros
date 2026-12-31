import { defineMacro } from './define-macro';
import { MacroDefinition } from './typedefs';
import * as macros from './macros';
import { replaceMacrosInMd } from './replace-macros-in-md';
import assert from 'assert';
import mock from 'mock-fs';
import { z } from 'zod';

export async function test(): Promise<void> {
	describe( 'youtube macro', () => {

		it('throws if no url', async () => {
			await assert.rejects(
				replaceMacrosInMd('[[macro:youtube]]', {youtube: macros.youtube}),
				new Error('md-macros found 1 problem with macro calls:\n  line 1: youtube: missing required argument "url"'),
			);
		});

		it('throws if url is empty', async () => {
			await assert.rejects(
				replaceMacrosInMd('[[macro:youtube url=""]]', {youtube: macros.youtube}),
				/line 1: youtube: argument "url": /,
			);
		});

        it('replaces the url properly', async () => {
			const url: string = 'TESTING';
			const result: string = await macros.youtube.run({url}, '');
			assert.strictEqual(
				result,
				`<iframe
width="560"
height="315"
src="${url}"
frameborder="0"
allowfullscreen
></iframe>`
			);
		});

	} );

	describe( 'inlineFile macro', () => {

		afterEach(()=>{
			mock.restore();
		})

		it('throws if no path', async () => {
			await assert.rejects(
				replaceMacrosInMd('[[macro:inlineFile]]', {inlineFile: macros.inlineFile}),
				new Error('md-macros found 1 problem with macro calls:\n  line 1: inlineFile: missing required argument "path"'),
			);
		});

        it('returns the contents of the file', async () => {
			const inlineText: string = 'TEST INLINE';
			mock({
				'test': {
					'test.md': inlineText
				}
			})
			const path: string = 'test/test.md';
			const result: string = await macros.inlineFile.run({path}, '');
			assert.strictEqual(
				result,
				inlineText
			);
		});

		it('throws if the fine cant be found', async () => {
			mock({
				'test': {}
			})
			const path: string = 'test/test.md';
			await assert.rejects(
				macros.inlineFile.run({path}, ''),
				new Error('File not found: test/test.md'),
			);
		});

        it('works in a greater context', async () => {
			const inlineText: string = `



			TEST INLINE




`;
			mock({
				'test': {
					'test.md': inlineText
				}
			})
			const path: string = 'test/test.md';
			const fileInline: string = `[[macro:inlineFile path="${path}"]]`;
			const mdBeforeInline: string = 'What it to babeyyyyyy ';
			const mdAfterInline: string = 'Its pickle rickk!';
			const mdText: string = `${mdBeforeInline}${fileInline}${mdAfterInline}`;
			const result: string = await replaceMacrosInMd(mdText, {
				inlineFile: macros.inlineFile
			});
			assert.strictEqual(
				result,
				`${mdBeforeInline}${inlineText.trim()}${mdAfterInline}`
			);
        });

		it('should parse boolean parameters as actual booleans', async () => {
			const testMacro: MacroDefinition<{flag?: boolean | string}> = defineMacro({
				args: z.object({flag: z.union([z.boolean(), z.string()])}),
				run: async ({flag}: {flag?: boolean | string}): Promise<string> => `flag=${flag} type=${typeof flag}`,
			});

			// Test without quotes - should parse as boolean true
			const withoutQuotes: string = await replaceMacrosInMd('[[macro:test flag=true]]', {
				test: testMacro
			});
			assert.strictEqual(withoutQuotes, 'flag=true type=boolean');

			// Test with quotes - should also parse as boolean true
			const withQuotes: string = await replaceMacrosInMd('[[macro:test flag="true"]]', {
				test: testMacro
			});
			assert.strictEqual(withQuotes, 'flag=true type=boolean');

			// Test false values
			const falseWithoutQuotes: string = await replaceMacrosInMd('[[macro:test flag=false]]', {
				test: testMacro
			});
			assert.strictEqual(falseWithoutQuotes, 'flag=false type=boolean');

			const falseWithQuotes: string = await replaceMacrosInMd('[[macro:test flag="false"]]', {
				test: testMacro
			});
			assert.strictEqual(falseWithQuotes, 'flag=false type=boolean');

			// Test non-boolean string values remain strings
			const stringValue: string = await replaceMacrosInMd('[[macro:test flag="other"]]', {
				test: testMacro
			});
			assert.strictEqual(stringValue, 'flag=other type=string');
		});
	} );

	describe( 'mdToc macro', () => {

		it('returns the table of contents', async () => {
			const result: string = await macros.mdToc.run({anchors: 'github'}, `Hello this is a markdown file.

This is a short document, but it needs a

[[macro:mdToc]]

# Some Other Section

This section contains uses another [[macro:macro]], which remains untouched.

It doesnt do a whole lot, but its got a couple of sections.

# This is the first section

This is the contents of the first section

## It has a child

with some text too

# Yep!

I love it here

## Nope

jk

### Ok, it works!

finally...`);

			const expected: string = `# Table of Contents

-   [Some Other Section](#some-other-section)
-   [This is the first section](#this-is-the-first-section)
    -   [It has a child](#it-has-a-child)
-   [Yep!](#yep)
    -   [Nope](#nope)
        -   [Ok, it works!](#ok-it-works)`;
			assert.strictEqual(
				result,
				expected
			);
		});

		it('does not leak TABLE_OF_CONTENTS_GOES_HERE text', async () => {
			const result: string = await macros.mdToc.run({anchors: 'github'}, `---
title: A markown file with some front matter
---
#aTag

[[macro:mdToc]]

# A heading

Hello

# Another One!

Boss`);

			const expected: string = `# Table of Contents

-   [A heading](#a-heading)
-   [Another One!](#another-one)`;
			assert.strictEqual(
				result,
				expected
			);
		});

		it('returns the full markdown file properly', async () => {
			const result: string = await replaceMacrosInMd(`Hello this is a markdown file.

This is a short document, but it needs a

[[macro:mdToc]]

# Some Other Section

This section contains uses another [[macro:macro]], which remains untouched.

It doesnt do a whole lot, but its got a couple of sections.

# This is the first section

This is the contents of the first section

## It has a child

with some text too

# Yep!

I love it here

## Nope

jk

### Ok, it works!

finally...`, {mdToc: macros.mdToc}, ['macro']);
			const expected: string = `Hello this is a markdown file.

This is a short document, but it needs a

# Table of Contents

-   [Some Other Section](#some-other-section)
-   [This is the first section](#this-is-the-first-section)
    -   [It has a child](#it-has-a-child)
-   [Yep!](#yep)
    -   [Nope](#nope)
        -   [Ok, it works!](#ok-it-works)

# Some Other Section

This section contains uses another [[macro:macro]], which remains untouched.

It doesnt do a whole lot, but its got a couple of sections.

# This is the first section

This is the contents of the first section

## It has a child

with some text too

# Yep!

I love it here

## Nope

jk

### Ok, it works!

finally...`;
console.log(result)
			assert.strictEqual(
				result,
				expected
			);
		});

		const anchorsDoc: string = `[[macro:mdToc]]

# replaceMacrosInMd

## Usage

# Breaking changes in v7.0.0

## Usage

# Table of Contents`;

		it('builds GitHub-style anchors by default', async () => {
			const result: string = await macros.mdToc.run({anchors: 'github'}, anchorsDoc);
			assert.strictEqual(result, `# Table of Contents

-   [replaceMacrosInMd](#replacemacrosinmd)
    -   [Usage](#usage)
-   [Breaking changes in v7.0.0](#breaking-changes-in-v700)
    -   [Usage](#usage-1)
-   [Table of Contents](#table-of-contents-1)`);
		});

		it('builds GitHub-style anchors when anchors="github"', async () => {
			const result: string = await replaceMacrosInMd('[[macro:mdToc anchors="github"]]\n\n# Hello, World!', {mdToc: macros.mdToc});
			assert.strictEqual(result, `# Table of Contents

-   [Hello, World!](#hello-world)

# Hello, World!`);
		});

		it('builds kebab-case anchors when anchors="kebab"', async () => {
			const result: string = await macros.mdToc.run({anchors: 'kebab'}, anchorsDoc);
			assert.strictEqual(result, `# Table of Contents

-   [replaceMacrosInMd](#replace-macros-in-md)
    -   [Usage](#usage)
-   [Breaking changes in v7.0.0](#breaking-changes-in-v-7-0-0)
    -   [Usage](#usage)
-   [Table of Contents](#table-of-contents)`);
		});

		it('leaves out # lines inside fenced code blocks', async () => {
			const doc: string = [
				'[[macro:mdToc]]',
				'',
				'# Install',
				'',
				'```bash',
				'# not a heading',
				'```',
				'',
				'~~~~',
				'```',
				'# still code',
				'~~~~',
				'',
				'## Use',
			].join('\n');
			const result: string = await replaceMacrosInMd(doc, {mdToc: macros.mdToc});
			assert.ok(result.startsWith(`# Table of Contents

-   [Install](#install)
    -   [Use](#use)
`), result);
		});

		it('throws on an unknown anchors value', async () => {
			await assert.rejects(
				replaceMacrosInMd('[[macro:mdToc anchors="slug"]]', {mdToc: macros.mdToc}),
				/line 1: mdToc: argument "anchors": /,
			);
		});
	} );
}
