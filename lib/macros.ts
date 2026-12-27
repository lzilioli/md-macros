import { parseHeadersFromMd } from './parse-macros-from-md';
import { replaceMacrosInMd } from './replace-macros-in-md';
import { MacroMethod, ParsedHeader } from './typedefs';
import * as fs from 'fs';
import { constant, kebabCase, times } from 'lodash';
import * as util from 'util';
const readFileAsync: (path: string) => Promise<Buffer> = util.promisify(fs.readFile);
const fileExistsAsync: (path: string) => Promise<boolean> = util.promisify(fs.exists);

/**
 * Requires `url` argument. Returns a rendered iframe with args.url
 * as the src and reasonable height/width/fullscreen/border defaults
 * for youtube video embeds.
 */
export const youtube: MacroMethod = (args: {url: string}): Promise<string> => {
    if (!args.url) {
        throw new Error('youtube macro requires url argument');
    }
    return Promise.resolve(`<iframe
width="560"
height="315"
src="${args.url}"
frameborder="0"
allowfullscreen
></iframe>`);
}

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

/**
 * Replaces the macro call with a table of contents for the document.
 *
 * Optional `anchors` argument:
 * - "github" (default): anchors match the ones GitHub generates for headings.
 * - "kebab": lodash kebabCase of the heading text (the behavior before 11.2.0).
 */
export const mdToc: MacroMethod = async (args: {anchors?: string}, mdText: string): Promise<string> => {
    const anchorStyle: string = args.anchors === undefined ? 'github' : args.anchors;
    if (anchorStyle !== 'github' && anchorStyle !== 'kebab') {
        throw new Error(`mdToc macro: anchors must be "github" or "kebab", got "${anchorStyle}"`);
    }
    const modifiedMdText: string = await replaceMacrosInMd(mdText, {
        mdToc: () => Promise.resolve('TABLE_OF_CONTENTS_GOES_HERE')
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
}

export const inlineFile: MacroMethod = async(args: {path: string}): Promise<string> => {
    if (!args.path) {
        throw new Error(`inlineFile macro requires path argument`)
    }
    const exists: boolean = await fileExistsAsync(args.path);
    if (!exists) {
        throw new Error(`File not found: ${args.path}`);
    }
    return await (await readFileAsync(args.path)).toString().trim();
}
