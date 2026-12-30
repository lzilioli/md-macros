import { defineMacro } from './define-macro';
import { parseHeadersFromMd } from './parse-macros-from-md';
import { replaceMacrosInMd } from './replace-macros-in-md';
import { MacroDefinition, ParsedHeader } from './typedefs';
import * as fs from 'fs';
import { constant, kebabCase, times } from 'lodash';
import * as util from 'util';
import { z } from 'zod';
const readFileAsync: (path: string) => Promise<Buffer> = util.promisify(fs.readFile);
const fileExistsAsync: (path: string) => Promise<boolean> = util.promisify(fs.exists);

/**
 * Requires `url` argument. Returns a rendered iframe with args.url
 * as the src and reasonable height/width/fullscreen/border defaults
 * for youtube video embeds.
 */
export const youtube: MacroDefinition<{url: string}> = defineMacro({
    args: z.object({
        url: z.string().min(1),
    }),
    run: async ({ url }: {url: string}): Promise<string> => `<iframe
width="560"
height="315"
src="${url}"
frameborder="0"
allowfullscreen
></iframe>`,
});

const TOC_HEADING: string = 'Table of Contents';

/**
 * The anchor GitHub gives a heading: lowercased, everything but letters,
 * numbers, underscores, spaces and hyphens removed, spaces turned into
 * hyphens. A repeated anchor gets -1, -2, ... appended, as on GitHub.
 */
function githubAnchor(text: string, seen: Map<string, number>): string {
    const base: string = text
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
        .replace(/ /g, '-');
    const count: number = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
}

const mdTocArgs: z.ZodObject<{anchors: z.ZodDefault<z.ZodEnum<{github: 'github'; kebab: 'kebab'}>>}> = z.object({
    anchors: z.enum(['github', 'kebab']).default('github'),
});

// Stands in for mdToc while mdToc reads the document's headings.
const mdTocPlaceholder: MacroDefinition<z.output<typeof mdTocArgs>> = defineMacro({
    args: mdTocArgs,
    run: async (): Promise<string> => 'TABLE_OF_CONTENTS_GOES_HERE',
});

/**
 * Replaces the macro call with a table of contents for the document.
 *
 * Optional `anchors` argument:
 * - "github" (default): anchors match the ones GitHub generates for headings.
 * - "kebab": lodash kebabCase of the heading text (the behavior before 11.2.0).
 */
export const mdToc: MacroDefinition<z.output<typeof mdTocArgs>> = defineMacro({
    args: mdTocArgs,
    run: async ({ anchors: anchorStyle }: {anchors: 'github' | 'kebab'}, mdText: string): Promise<string> => {
        const modifiedMdText: string = await replaceMacrosInMd(mdText, {
            mdToc: mdTocPlaceholder,
        }, ['!mdToc']);
        const headers: ParsedHeader[] = parseHeadersFromMd(modifiedMdText);
        // The table's own heading takes its anchor first on GitHub.
        const seenAnchors: Map<string, number> = new Map();
        githubAnchor(TOC_HEADING, seenAnchors);
        const toc: string = headers.map((header: ParsedHeader): string => {
            const anchor: string = anchorStyle === 'github'
                ? githubAnchor(header.text, seenAnchors)
                : kebabCase(header.text);
            return `${times(header.level - 1, constant('    ')).join('')}-   [${header.text}](#${anchor})`;
        }).join('\n');
        const tocText: string = `# ${TOC_HEADING}

${toc}`;
        return tocText;
    },
});

/**
 * Requires `path` argument. Returns the file's contents, trimmed.
 */
export const inlineFile: MacroDefinition<{path: string}> = defineMacro({
    args: z.object({
        path: z.string().min(1),
    }),
    run: async ({ path }: {path: string}): Promise<string> => {
        const exists: boolean = await fileExistsAsync(path);
        if (!exists) {
            throw new Error(`File not found: ${path}`);
        }
        return (await readFileAsync(path)).toString().trim();
    },
});
