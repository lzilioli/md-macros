import { defineMacro, macros, MacroDefinition, MacroSet, replaceMacrosInMd, z } from "./index";
import assert from "assert";

// A macro that echoes its checked arguments as JSON, to see what run() received.
const echo: MacroDefinition<{text: string; count: number; loud: boolean; myArg?: string}> = defineMacro({
	args: z.object({
		text: z.string(),
		count: z.coerce.number().int().default(1),
		loud: z.boolean().default(false),
		myArg: z.string().optional(),
	}),
	run: async (args: {text: string; count: number; loud: boolean; myArg?: string}): Promise<string> => JSON.stringify(args),
});

export async function test(): Promise<void> {
	describe( 'replaceMacrosInMd', () => {
		it('throws if macro is missing', async () => {
			await assert.rejects(
				replaceMacrosInMd(`[[macro:sampleMacro]]`, {}),
				new Error('md-macros found 1 problem with macro calls:\n  line 1: sampleMacro: no macro named "sampleMacro" was passed'),
			);
		});

		it('does not treat built-in object properties as macros', async () => {
			await assert.rejects(
				replaceMacrosInMd(`[[macro:constructor]]`, {}),
				/no macro named "constructor" was passed/,
			);
		});

		it('refuses a plain function macro', async () => {
			const plainFunction: MacroSet = {
				sampleMacro: (async () => 'hi') as unknown as MacroDefinition,
			};
			await assert.rejects(
				replaceMacrosInMd(`[[macro:sampleMacro]]`, plainFunction),
				new Error('macro sampleMacro must be made with defineMacro(). Plain functions are not accepted since md-macros 12.0.0.'),
			);
		});

		it('passes checked, typed arguments to run', async () => {
			const result: string = await replaceMacrosInMd(`[[macro:echo text="hi" count="3" loud="true"]]`, {echo});
			assert.deepStrictEqual(JSON.parse(result), {text: 'hi', count: 3, loud: true});
		});

		it('fills in schema defaults', async () => {
			const result: string = await replaceMacrosInMd(`[[macro:echo text="hi"]]`, {echo});
			assert.deepStrictEqual(JSON.parse(result), {text: 'hi', count: 1, loud: false});
		});

		it('keeps capital letters in argument names', async () => {
			const result: string = await replaceMacrosInMd(`[[macro:echo text="hi" myArg="kept"]]`, {echo});
			assert.deepStrictEqual(JSON.parse(result), {text: 'hi', count: 1, loud: false, myArg: 'kept'});
		});

		it('refuses an argument name the schema does not list', async () => {
			await assert.rejects(
				replaceMacrosInMd(`[[macro:echo text="hi" txet="typo"]]`, {echo}),
				new Error('md-macros found 1 problem with macro calls:\n  line 1: echo: unknown argument "txet"'),
			);
		});

		it('refuses an argument that does not match its schema', async () => {
			await assert.rejects(
				replaceMacrosInMd(`[[macro:echo text="hi" count="three"]]`, {echo}),
				/line 1: echo: argument "count": /,
			);
		});

		it('lists every bad call with its line number, and runs nothing', async () => {
			let runs: number = 0;
			const counted: MacroDefinition<{text: string}> = defineMacro({
				args: z.object({text: z.string()}),
				run: async ({text}: {text: string}): Promise<string> => {
					runs++;
					return text;
				},
			});
			const md: string = [
				'[[macro:counted text="fine"]]',
				'',
				'[[macro:counted]]',
				'[[macro:counted text="ok" extra="1" other="2"]]',
				'[[macro:nope]]',
			].join('\n');
			await assert.rejects(
				replaceMacrosInMd(md, {counted}),
				new Error([
					'md-macros found 3 problems with macro calls:',
					'  line 3: counted: missing required argument "text"',
					'  line 4: counted: unknown arguments "extra", "other"',
					'  line 5: nope: no macro named "nope" was passed',
				].join('\n')),
			);
			assert.strictEqual(runs, 0);
		});

		it('keeps checks added with refine', async () => {
			const either: MacroDefinition<{path?: string; url?: string}> = defineMacro({
				args: z.object({path: z.string().optional(), url: z.string().optional()})
					.refine((args: {path?: string; url?: string}) => args.path !== undefined || args.url !== undefined, {message: 'pass path or url'}),
				run: async ({path, url}: {path?: string; url?: string}): Promise<string> => `${path}|${url}`,
			});
			await assert.rejects(
				replaceMacrosInMd(`[[macro:either]]`, {either}),
				new Error('md-macros found 1 problem with macro calls:\n  line 1: either: pass path or url'),
			);
			assert.strictEqual(await replaceMacrosInMd(`[[macro:either url="u"]]`, {either}), 'undefined|u');
		});

		it('does not check skipped macros', async () => {
			const md: string = `[[macro:echo text="hi"]] [[macro:other whatever="x"]]`;
			const result: string = await replaceMacrosInMd(md, {echo}, ['other']);
			assert.strictEqual(result, `${JSON.stringify({text: 'hi', count: 1, loud: false})} [[macro:other whatever="x"]]`);
		});

		it('works with no args', async () => {
			const macroText: string = `[[macro:test]]`;
			const EXPECTED: string = 'BLAH BLAH';
			const finalText: string = await replaceMacrosInMd(macroText, {
				test: defineMacro({args: z.object({}), run: async () => EXPECTED}),
			});
			assert.equal(finalText, EXPECTED);
		});

		it('passes the original text as the last argument', async () => {
			const EXPECTED: string = 'BLAH BLAH';
			const markdownText: string = `[[macro:test yo="${EXPECTED}"]]`;
			const finalText: string = await replaceMacrosInMd(markdownText, {
				test: defineMacro({
					args: z.object({yo: z.string()}),
					run: async ({yo}: {yo: string}, mdText: string): Promise<string> => {
						assert.equal(mdText, markdownText);
						return yo;
					},
				}),
			});
			assert.equal(finalText, EXPECTED);
		});

		it('captures multiple macros', async () => {
			const macro0Text: string = `[[macro:youtube url="test1"]]`;
			const macro1Text: string = `[[macro:youtube
				url="test2"
			]]`;
			const md: string = `test string ${macro0Text}
				test string ${macro1Text}`;
			const finalText: string = await replaceMacrosInMd(md);
			assert.equal(finalText, `test string <iframe
width="560"
height="315"
src="test1"
frameborder="0"
allowfullscreen
></iframe>
				test string <iframe
width="560"
height="315"
src="test2"
frameborder="0"
allowfullscreen
></iframe>`);
		});

		it('allows macro calls within links', async () => {
			const md: string = `[[macro:youtube url="test1"]]

[this is the link text]([[macro:postLink slug="this-the-slug"]])
[this is the link text]([[macro:postLink slug="this-the-slug2"]] "with a title")

[1]: www.example.com`;
			const finalText: string = await replaceMacrosInMd(md, {
				postLink: defineMacro({
					args: z.object({slug: z.string()}),
					run: async ({slug}: {slug: string}): Promise<string> => `/blog/posts/${slug}`,
				}),
				youtube: macros.youtube
			});
			assert.equal(finalText, `<iframe
width="560"
height="315"
src="test1"
frameborder="0"
allowfullscreen
></iframe>

[this is the link text](/blog/posts/this-the-slug)
[this is the link text](/blog/posts/this-the-slug2 "with a title")

[1]: www.example.com`);
		});

		it('replaces macros within links', async () => {
			const md: string = `[hello2]([[macro:getLink test="what"]] "test title tex2t")
[macroWHashAndTitle]([[macro:getLink test="macro-hash-title"]]#ze-hash "mht")
[macroWHash]([[macro:getLink test="macro-hash"]]#ze-hash2)
[hello](www.example.com "test title text")
![huh](www.example.com/test.png "test img title text")]
[hello][wat]
![hello][wat2]

[wat]: www.example3.com
[wat2]: www.example4.com "Test title"
`;
			const actual: string = await replaceMacrosInMd(md, {
				getLink: defineMacro({
					args: z.object({test: z.string()}),
					run: async ({test}: {test: string}): Promise<string> => `/path/to/${test}`,
				}),
			});
			const expected: string = `[hello2](/path/to/what "test title tex2t")
[macroWHashAndTitle](/path/to/macro-hash-title#ze-hash "mht")
[macroWHash](/path/to/macro-hash#ze-hash2)
[hello](www.example.com "test title text")
![huh](www.example.com/test.png "test img title text")]
[hello][wat]
![hello][wat2]

[wat]: www.example3.com
[wat2]: www.example4.com "Test title"
`;
			assert.deepEqual(actual, expected);
		})

		it('works with the example from the readme', async () => {
			const readmeMacros: MacroSet = {
				hello: defineMacro({args: z.object({}), run: async () => 'hello'}),
				world: defineMacro({args: z.object({}), run: async () => 'world'}),
				greeting: defineMacro({
					args: z.object({name: z.string(), greeting: z.string()}),
					run: async ({name, greeting}: {name: string; greeting: string}): Promise<string> => `${greeting}, ${name}:`,
				}),
			};

			const md: string = `[[macro:greeting greeting="Hello" name="User"]]\n\t[[macro:hello]] [[macro:world]]`;

			const rendered: string = await replaceMacrosInMd(md, readmeMacros);
			assert.equal(
				rendered,
				`Hello, User:\n\thello world`
			);
		});

		it('inserts output containing $ patterns as written', async () => {
			const dollars: MacroSet = {
				price: defineMacro({ args: z.object({}), run: async (): Promise<string> => "costs $5, $& and $1 and $'" }),
			};
			assert.strictEqual(
				await replaceMacrosInMd('Before [[macro:price]] after', dollars),
				"Before costs $5, $& and $1 and $' after",
			);
		});

		it('replaces the real call, not an escaped copy before it', async () => {
			const hi: MacroSet = {
				hi: defineMacro({ args: z.object({}), run: async (): Promise<string> => 'HI' }),
			};
			assert.strictEqual(
				await replaceMacrosInMd('Write \\[[macro:hi]] to get [[macro:hi]].', hi),
				'Write \\[[macro:hi]] to get HI.',
			);
		});

		it('replaces repeated calls in order', async () => {
			let n: number = 0;
			const counter: MacroSet = {
				n: defineMacro({ args: z.object({}), run: async (): Promise<string> => String(++n) }),
			};
			assert.strictEqual(await replaceMacrosInMd('[[macro:n]] [[macro:n]] [[macro:n]]', counter), '1 2 3');
		});
	} );
}
