import { Macro, MacroArgs, ParsedBlock, ParsedBlockQuote, ParsedCodeBlock, ParsedHeader, ParsedImage, ParsedLink, ParsedListItem, ParsedMacros, ParsedReferences, ParsedTag, ParsedTask, WikiLink } from './typedefs';
import * as cheerio from 'cheerio';
import * as commonmark from 'commonmark';
import { isArray, isUndefined, last, some } from 'lodash';
import { CodeBlockExtractor, ExtractorResults, getCodeBlockExtractor, UnplacedCodeBlock } from './static-tree-helpers';

function isIndexWithinParsedBlocks(index: number, parsedBlocks: (ParsedBlock)[]): boolean {
	return some(parsedBlocks, (block: (ParsedBlock)): boolean => {
		return index >= block.index && index <= block.index + block.length;
	});
}

/** Offsets where each line of `md` starts. */
function lineStartsOf(md: string): number[] {
	const starts: number[] = [0];
	for (let i: number = 0; i < md.length; i++) {
		if (md.charCodeAt(i) === 10) {
			starts.push(i + 1);
		}
	}
	return starts;
}

/** The 0-based line that the offset `index` is on. */
function lineOfIndex(starts: number[], index: number): number {
	let lo: number = 0;
	let hi: number = starts.length - 1;
	while (lo < hi) {
		const mid: number = (lo + hi + 1) >> 1;
		if (starts[mid] <= index) {
			lo = mid;
		} else {
			hi = mid - 1;
		}
	}
	return lo;
}

const LIST_MARKER: RegExp = /^([-*+]|\d{1,9}[.)])/;
const TASK_BOX: RegExp = /^[ \t]+\[(.)\](?=[ \t]|$)/;
const BLOCK_ID: RegExp = /(?:^|\s)\^([A-Za-z0-9-]+)[ \t]*$/;

/** The last non-blank line from `first` to `last` (0-based); `first` when all the others are blank. */
function lastNonBlankLine(splitMd: string[], first: number, last: number): number {
	let line: number = last;
	while (line > first && splitMd[line].trim() === '') {
		line--;
	}
	return line;
}

/** List items from CommonMark's `item` nodes (positions are 1-based in `sourcepos`). */
function parseListItems(itemNodes: commonmark.Node[], splitMd: string[], lineStarts: number[]): ParsedListItem[] {
	return itemNodes.map((item: commonmark.Node): ParsedListItem => {
		const line: number = item.sourcepos[0][0] - 1;
		const column: number = item.sourcepos[0][1] - 1;
		// The item's own text stops where its first nested list starts.
		let endLine: number = item.sourcepos[1][0] - 1;
		for (let child: commonmark.Node | null = item.firstChild; child; child = child.next) {
			if (child.type === 'list') {
				endLine = child.sourcepos[0][0] - 2;
				break;
			}
		}
		endLine = lastNonBlankLine(splitMd, line, endLine);
		const first: string = splitMd[line].slice(column);
		const markerMatch: RegExpExecArray | null = LIST_MARKER.exec(first);
		if (!markerMatch) {
			throw new Error(`md-macros: CommonMark reported a list item at line ${line + 1}, column ${column + 1}, but there is no list marker there`);
		}
		const taskMatch: RegExpExecArray | null = TASK_BOX.exec(first.slice(markerMatch[0].length));
		const parentItem: commonmark.Node | null = item.parent ? item.parent.parent : null;
		if (!item.parent) {
			throw new Error(`md-macros: CommonMark reported a list item at line ${line + 1} that is not inside a list`);
		}
		let outerList: commonmark.Node = item.parent;
		for (let node: commonmark.Node | null = item.parent; node; node = node.parent) {
			if (node.type === 'list') {
				outerList = node;
			}
		}
		const listLine: number = outerList.sourcepos[0][0] - 1;
		const blockIdMatch: RegExpExecArray | null = BLOCK_ID.exec(splitMd[endLine]);
		const content: string = splitMd.slice(line, endLine + 1).join('\n').slice(column);
		return {
			index: lineStarts[line] + column,
			length: content.length,
			content,
			line,
			endLine,
			column,
			marker: markerMatch[0],
			task: taskMatch ? taskMatch[1] : null,
			parentLine: parentItem && parentItem.type === 'item' ? parentItem.sourcepos[0][0] - 1 : null,
			listLine,
			listEndLine: lastNonBlankLine(splitMd, listLine, outerList.sourcepos[1][0] - 1),
			blockId: blockIdMatch ? blockIdMatch[1] : '',
		};
	});
}

export type WalkerEvent = commonmark.NodeWalkingStep;

export function parseMacrosFromMd(md: string): ParsedMacros {
	// The things we are parsing out of the file
	const codeBlocks: ParsedCodeBlock[] = [];
	const blockQuotes: ParsedBlockQuote[] = [];
	const tasks: ParsedTask[] = [];
	const custom: Macro[] = [];
	const img: ParsedImage[] = [];
	const links: ParsedLink[] = [];
	const wikiLinks: WikiLink[] = [];
	const references: ParsedReferences = {};
	const tags: ParsedTag[] = [];
	const headers: ParsedHeader[] = parseHeadersFromMd(md);
	const lineStarts: number[] = lineStartsOf(md);
	const listItemNodes: commonmark.Node[] = [];

	// Markdown parser which will help us walk the tree
	const reader: commonmark.Parser = new commonmark.Parser();
	const parsed: commonmark.Node = reader.parse(md);
	const walker: commonmark.NodeWalker = parsed.walker();

	// Variables used while walking the tree
	let event: WalkerEvent | null;
	let node: commonmark.Node;
	let index: number = 0;

	const codeBlockExtractor: CodeBlockExtractor = getCodeBlockExtractor();

	// https://github.com/commonmark/commonmark.js#usage
	while((event = walker.next())) {
		node = event.node;
		if (event.entering && node.type === 'item') {
			listItemNodes.push(node);
		}
		if (typeof node.literal === 'string') {
			index = md.indexOf(node.literal, index);
		}
		const codeBlockResults: ExtractorResults<UnplacedCodeBlock> = codeBlockExtractor(index, event);
		index = codeBlockResults.index;
		codeBlockResults.items.forEach((block: UnplacedCodeBlock) => {
			if (block.type === 'block') {
				// commonmark's source position covers the fences (1-based lines).
				const sourcepos: [[number, number], [number, number]] | undefined = node.sourcepos;
				if (!sourcepos) {
					throw new Error(`Internal error: code block at offset ${block.index} has no source position`);
				}
				codeBlocks.push({ ...block, line: sourcepos[0][0] - 1, endLine: sourcepos[1][0] - 1 });
			} else {
				codeBlocks.push({
					...block,
					line: lineOfIndex(lineStarts, block.index),
					endLine: lineOfIndex(lineStarts, block.index + block.length - 1),
				});
			}
		});
	}

	// The body group is `[^\]]+` (any run of non-`]` chars, newlines included —
	// negated classes match `\n` without the `s` flag). It deliberately is NOT
	// `(?:[\n]|[^\]])+`: that older form let `[\n]` and `[^\]]` both match a
	// newline, so on input with many *unclosed* `[[macro:` openers (e.g. a note
	// that documents macro syntax) the engine explored an exponential number of
	// partitions and pegged the CPU forever (catastrophic backtracking). The
	// single-path class matches the same text but in linear time.
	const macroRegex: RegExp = /[\\]{0,1}\[\[macro:([^\]]+)\]\]/gm;
	// Obsidian wiki links, every form. Groups:
	//   1: leading "!" (embed/transclusion) or ""
	//   2: target name (may be "" for same-note links like [[#header]])
	//   3: "^" when the "#..." part is a block reference, otherwise undefined
	//   4: the header text, or the block id (when group 3 is "^")
	//   5: the explicit |title (alias), if any
	const wikiLinkRegex: RegExp = /(!?)\[\[(?!macro:)([^\]|#]*)(?:#(\^)?([^\]|]+))?(?:\|([^\]|]+))?\]\]/g;
	const inlineImgOrLinkRegex: RegExp = /!{0,1}\[([^\]]*)\]\(([^)]+)\)/gm;
	const inlineImgPartsRexex: RegExp = /\[([^\]]*)\]\(([^)]+)\)/g;
	const referenceValsRegex: RegExp = /\[([^\]]+)\]:\s(.*)/gm;
	const referenceImgOrLinkRegex: RegExp = /!{0,1}\[([^\]]*)\]\[([^\]]+)\]/gm;
	const selfReferenceRegex: RegExp = /!{0,1}[^\]]\[([^\]]+)][^[:(\]]/gm;
	const tagRegex: RegExp = /\s(#[^\s,#,\])]+),?|^(#[^\s,#,\])]+),?/gms;

	// commonmark was added after this repo was created. At present, we only use
	// the commonmark walker for parsing code blocks out of the markdown string.
	// We did so above, before declaring the regex variables.
	// Below this comment, we parse remaining macros out of the markdown
	// the old fashioned way: with regex.
	//
	// When fixing bugs related to entities being parsed using regex, try to
	// factor their parsing into the tree walk above. In most cases, switching
	// to the commonmark parser will likely be the only code change that is
	// necessary.

	const splitMd: string[] = md.split('\n');
	const lists: ParsedListItem[] = parseListItems(listItemNodes, splitMd, lineStarts);
	let blockIdx: number = 0;
	let curBlockQuote: string[] = [];
	let curBlockQuoteStart: number = -1;
	// Parse out block quotes
	splitMd.forEach((line: string): void => {
		if (!line.startsWith('>')) {
			if (curBlockQuoteStart === -1) {
				blockIdx += line.length + 1;
				return;
			}
			curBlockQuote.push(line);
			const content: string = curBlockQuote.join('\n');
			blockQuotes.push({
				index: curBlockQuoteStart,
				length: content.length,
				content
			});
			curBlockQuote = [];
			curBlockQuoteStart = -1;
			blockIdx += line.length + 1;
			return;
		}
		if (curBlockQuoteStart === -1) {
			curBlockQuoteStart = blockIdx;
		}
		curBlockQuote.push(line);
		blockIdx += line.length + 1;
	});

	// Memoize headers (required for task parsing)
	const headerLines: Record<number, ParsedHeader> = {};
	headers.forEach((header: ParsedHeader): void => {
		headerLines[header.line] = header;
	})

	// Parse out tasks
	let taskIdx: number = 0;
	let lastTaskIndentLevel: undefined | number;
	let curTaskParent: ParsedHeader | ParsedTask | null = null;
	let previousTaskParent: (ParsedHeader | ParsedTask | null)[] = [null];
	splitMd.forEach((line: string, lineNo: number): void => {
		if (headerLines[lineNo]) {
			curTaskParent = headerLines[lineNo];
			previousTaskParent = [headerLines[lineNo]];
		}
		if (/^\s*?\d+?\. \[x? ?\].*?$|^\s*?- \[x? ?\].*?$/gi.test(line)) {
			const completed: boolean = /\[X\]/i.test(line);
			const indentMatch: RegExpExecArray | null = /^\s+/.exec(line.replace(/\t/g, '  '));
			let indentLevel: number = 0;
			if (indentMatch) {
				indentLevel = indentMatch[0].length / 2;
			}
			if (isUndefined(lastTaskIndentLevel)) {
				lastTaskIndentLevel = indentLevel;
			}
			// We have increased the indent level
			if (indentLevel > lastTaskIndentLevel) {
				previousTaskParent.push(curTaskParent);
				const previousTask: ParsedTask | undefined = last(tasks);
				if (!previousTask) {
					throw new Error(`md-macros: the task on line ${lineNo + 1} is indented, but no task came before it`);
				}
				curTaskParent = previousTask;
			} else if (indentLevel < lastTaskIndentLevel) {
				while (indentLevel < lastTaskIndentLevel && previousTaskParent.length) {
					// The loop checks the length first, so pop() always returns an entry.
					curTaskParent = previousTaskParent.pop() as ParsedHeader | ParsedTask | null;
					lastTaskIndentLevel--;
				}
			}
			lastTaskIndentLevel = indentLevel;
			tasks.push({
				index: taskIdx,
				length: line.length,
				content: `${line}\n`,
				line: lineNo,
				completed,
				indentLevel,
				parent: curTaskParent,
			});
		}
		taskIdx += line.length + 1;
	});

	let macroMatch: RegExpExecArray | null = macroRegex.exec(md);
	while (macroMatch) {
		const macroText: string = macroMatch[1].trim();
		const fullMatch: string = macroMatch[0];
		if (fullMatch.startsWith('\\')) {
			macroMatch = macroRegex.exec(md);
			continue;
		}
		let firstSpaceIndex: number = macroText.indexOf(' ');
		if (firstSpaceIndex === -1) {
			firstSpaceIndex = macroText.indexOf('\n');
		}
		let name: string;
		let argsString: string
		if (firstSpaceIndex === -1) {
			name = macroText;
			argsString = '';
		} else {
			name = macroText.substr(0, firstSpaceIndex).trim();
			argsString = macroText
				.substr(firstSpaceIndex + 1, macroText.length)
				.trim()
				.replace(/\n/g, ' ')
				.replace(/\t/g, ' ')
				.replace(/ {2}/g, ' ')
				.trim();
		}
		// Read the arguments as HTML attributes. lowerCaseAttributeNames is off
		// so an argument written as myArg keeps its capital letter.
		const $: cheerio.CheerioAPI = cheerio.load(`<div ${argsString}></div>`, {
			xml: { xmlMode: false, lowerCaseAttributeNames: false, decodeEntities: true },
		});
		const rawArgs: {[key: string]: string} | undefined = $('div').attr();

		// Coerce boolean string values to actual booleans
		const args: MacroArgs = {};
		for (const [key, value] of Object.entries(rawArgs || {})) {
			if (value === 'true') {
				args[key] = true;
			} else if (value === 'false') {
				args[key] = false;
			} else {
				args[key] = value;
			}
		}
		custom.push({
			name,
			args,
			fullMatch,
			index: macroMatch.index,
			line: lineOfIndex(lineStarts, macroMatch.index),
		});
		macroMatch = macroRegex.exec(md);
	}

	let imageOrLinkMatch: RegExpExecArray | null = inlineImgOrLinkRegex.exec(md);
	while (imageOrLinkMatch) {
		const fullMatch: string = imageOrLinkMatch[0].trim();
		const imageOrLinkIndex: number = imageOrLinkMatch.index + imageOrLinkMatch[0].indexOf(fullMatch);
		inlineImgPartsRexex.lastIndex = 0;
		const partsMatch: RegExpExecArray | null = inlineImgPartsRexex.exec(fullMatch);
		if (!partsMatch) {
			throw new Error(`md-macros: could not split the link or image "${fullMatch}" into its parts`);
		}
		const altText: string = partsMatch[1] || '';
		const urlAndTitle: string = partsMatch[2];
		let src: string;
		let title: string;
		if (urlAndTitle.startsWith('[[')) {
			const endOfMacroCall: number = urlAndTitle.indexOf(']]') + 2;
			const restOfString: string = urlAndTitle.substr(endOfMacroCall, urlAndTitle.length);
			if (restOfString.startsWith(' ')) {
				src = urlAndTitle.substr(0, endOfMacroCall).trim();
				title = restOfString.trim();
			} else {
				// split() always returns at least one entry.
				const split: string[] = restOfString.split(' ');
				src = urlAndTitle.substr(0, endOfMacroCall).trim() + split[0].trim();
				title = split.slice(1).join(' ');
			}
		} else {
			const split: string[] = urlAndTitle.split(' ');
			src = split[0];
			title = split.slice(1).join(' ').trim();
		}
		// Obsidian/CommonMark-lenient: strip wrapping quotes when present, but keep
		// an unquoted title verbatim rather than throwing. A single malformed title
		// must never abort parsing the entire document.
		if (title.length && title.startsWith('"') && title.endsWith('"')) {
			title = title.substr(1, title.length - 2);
		}
		if (fullMatch.startsWith('!')) {
			img.push({
				src,
				title,
				altText,
				fullMatch,
				isReferenceStyle: false,
				index: imageOrLinkIndex,
				line: lineOfIndex(lineStarts, imageOrLinkIndex),
			});
		} else {
			links.push({
				href: src,
				title,
				altText,
				fullMatch,
				isReferenceStyle: false,
				index: imageOrLinkIndex,
				line: lineOfIndex(lineStarts, imageOrLinkIndex),
			});
		}
		imageOrLinkMatch = inlineImgOrLinkRegex.exec(md);
	}

	let referencesMatch: RegExpExecArray | null = referenceValsRegex.exec(md);
	while (referencesMatch) {
		const isWithinCodeBlock: boolean = isIndexWithinParsedBlocks(referencesMatch.index, [
			...codeBlocks,
			...blockQuotes
		]);
		if (!isWithinCodeBlock) {
			const fullMatch: string = referencesMatch[0].trim();
			const refKey: string = referencesMatch[1].trim();
			const urlAndTitle: string = referencesMatch[2].trim();
			const split: string[] = urlAndTitle.split(' ');
			const value: string = split[0];
			let title: string = split.slice(1).join(' ').trim();
			// Lenient (see inline image/link titles above): keep an unquoted
			// reference title verbatim instead of throwing.
			if (title.length && title.startsWith('"') && title.endsWith('"')) {
				title = title.substr(1, title.length - 2);
			}
			// First definition wins (CommonMark behaviour); a duplicate key is
			// ignored rather than aborting the parse.
			if (!references[refKey]) {
				references[refKey] = {
					value,
					fullMatch,
					title
				};
			}
		}
		referencesMatch = referenceValsRegex.exec(md);
	}

	let referencesImgOrLinkMatch: RegExpExecArray | null = referenceImgOrLinkRegex.exec(md);
	while (referencesImgOrLinkMatch) {
		const fullMatch: string = referencesImgOrLinkMatch[0].trim();
		const refText: string = referencesImgOrLinkMatch[1].trim();
		const refKey: string = referencesImgOrLinkMatch[2].trim();
		const referenceIndex: number = referencesImgOrLinkMatch.index + referencesImgOrLinkMatch[0].indexOf(fullMatch);
		if (fullMatch.startsWith('!')) {
			img.push({
				src: (references[refKey] || {}).value,
				title: refText,
				altText: '',
				fullMatch,
				isReferenceStyle: true,
				referenceKey: refKey,
				index: referenceIndex,
				line: lineOfIndex(lineStarts, referenceIndex),
			});
		} else {
			links.push({
				href: (references[refKey] || {}).value,
				title: refText,
				altText: '',
				fullMatch,
				isReferenceStyle: true,
				referenceKey: refKey,
				index: referenceIndex,
				line: lineOfIndex(lineStarts, referenceIndex),
			});
		}
		referencesImgOrLinkMatch = referenceImgOrLinkRegex.exec(md);
	}

	let selfReferenceMatch: RegExpExecArray | null = selfReferenceRegex.exec(md);
	while (selfReferenceMatch) {
		const fullMatch: string = selfReferenceMatch[0].trim();
		const refKey: string = selfReferenceMatch[1].trim();
		const selfReferenceIndex: number = selfReferenceMatch.index + selfReferenceMatch[0].indexOf(fullMatch);
		if (fullMatch.startsWith('!')) {
			img.push({
				src: (references[refKey] || {}).value,
				title: refKey,
				altText: '',
				fullMatch,
				isReferenceStyle: true,
				referenceKey: refKey,
				index: selfReferenceIndex,
				line: lineOfIndex(lineStarts, selfReferenceIndex),
			});
		} else if (fullMatch !== '[ ]' && fullMatch.toLowerCase() !== '[x]') {
			const isWithinCodeBlocks: boolean = isIndexWithinParsedBlocks(selfReferenceMatch.index, codeBlocks);
			if (!isWithinCodeBlocks) {
				links.push({
					href: (references[refKey] || {}).value,
					title: refKey,
					altText: '',
					fullMatch,
					isReferenceStyle: true,
					referenceKey: refKey,
					index: selfReferenceIndex,
					line: lineOfIndex(lineStarts, selfReferenceIndex),
				});
			}
		}
		selfReferenceMatch = selfReferenceRegex.exec(md);
	}

	let wikiLinkMatch: RegExpExecArray | null;
	// A trailing backslash is Obsidian's pipe-escape: [[A\|B]] means target "A"
	// with alias "B" (the \ keeps the | out of e.g. a table cell). Strip it so
	// the target/header resolve cleanly.
	const stripPipeEscape: (value: string) => string = (value: string): string => value.replace(/\\$/, '');
	while ((wikiLinkMatch = wikiLinkRegex.exec(md)) !== null) {
		// Obsidian doesn't treat [[...]] inside fenced/inline code as links, so
		// neither do we (e.g. a [[...]] string built inside a dataviewjs block).
		if (isIndexWithinParsedBlocks(wikiLinkMatch.index, codeBlocks)) {
			continue;
		}
		const isEmbed: boolean = wikiLinkMatch[1] === '!';
		const targetName: string = stripPipeEscape(wikiLinkMatch[2] || '');
		const isBlockRef: boolean = wikiLinkMatch[3] === '^';
		const headerOrBlock: string = stripPipeEscape(wikiLinkMatch[4] || '');
		const header: string = isBlockRef ? '' : headerOrBlock;
		const blockId: string = isBlockRef ? headerOrBlock : '';
		const explicitTitle: string = wikiLinkMatch[5] || '';
		const fullMatch: string = wikiLinkMatch[0];

		// Skip a degenerate "[[]]" with nothing inside it.
		if (!targetName && !header && !blockId) {
			continue;
		}

		// Title falls back to the target; for same-note links ([[#header]] /
		// [[#^block]]) there is no target, so fall back to the header/block id.
		const title: string = explicitTitle || targetName || header || blockId;

		wikiLinks.push({
			targetName,
			header,
			blockId,
			title,
			isEmbed,
			fullMatch,
			index: wikiLinkMatch.index,
			line: lineOfIndex(lineStarts, wikiLinkMatch.index),
		});
	}

	let tagsMatch: RegExpExecArray | null = tagRegex.exec(md);
	while(tagsMatch) {
		// regex has 2 groups, one for start of string, another for preceded by
		// white space. fall back to the latter match if the former didnt contain
		// anything
		let tagText: string = tagsMatch[1] || tagsMatch[2];
		let fullMatch: string = tagsMatch[0];
		if (tagText.endsWith(':') || tagText.endsWith('.')) {
			tagText = tagText.substr(0, tagText.length - 1);
			fullMatch = fullMatch.substr(0, fullMatch.length - 1);
		}
		let index: number = tagsMatch.index;
		if (fullMatch.startsWith('\n')) {
			fullMatch = fullMatch.substr(1);
			index++;
		}
		const isNumericalTag: boolean = /^#\d+$/gms.test(tagText);
		// Tags inside code blocks / blockquotes are not real tags (e.g. CSS hex
		// colors and id selectors in a fenced stylesheet). We reject by LOCATION,
		// never by guessing at the token's contents.
		const isWithinBlocks: boolean = isIndexWithinParsedBlocks(index, [
			...codeBlocks,
			...blockQuotes
		]);
		if (!isNumericalTag && !isWithinBlocks && tagText !== '#') {
			tags.push({
				tag: tagText,
				fullMatch,
				index,
				length: fullMatch.length,
				line: lineOfIndex(lineStarts, index),
			});
		}
		tagsMatch = tagRegex.exec(md);
	}

	return {
		custom,
		img,
		references,
		links,
		wikiLinks,
		codeBlocks,
		tags,
		tasks,
		lists,
		quotes: blockQuotes,
		headers,
	};
}

const headerRegex: RegExp = /^(#+) /g;
// A code fence: up to three spaces, then three or more backticks or tildes.
const fenceRegex: RegExp = /^ {0,3}(`{3,}|~{3,})/;
export function parseHeadersFromMd(md: string | string[]): ParsedHeader[] {
	const headers: ParsedHeader[] = [];
	let splitMd: string[];
	if (isArray(md)) {
		splitMd = md;
	} else {
		splitMd = md.split('\n');
	}
	// Parse out headers. A # line inside a fenced code block is not a heading.
	let headerIdx: number = 0;
	let openFence: string | null = null;
	splitMd.forEach((line: string, lineNo: number): void => {
		const fence: RegExpMatchArray | null = line.match(fenceRegex);
		if (fence) {
			if (openFence === null) {
				openFence = fence[1];
			} else if (fence[1][0] === openFence[0] && fence[1].length >= openFence.length && line.trim() === fence[1]) {
				openFence = null;
			}
			headerIdx += line.length + 1;
			return;
		}
		headerRegex.lastIndex = 0;
		if (openFence !== null || !line.match(headerRegex)) {
			headerIdx += line.length + 1;
			return;
		}
		const levelMatch: RegExpExecArray | null = headerRegex.exec(line);
		if (!levelMatch) {
			throw new Error(`md-macros: line ${lineNo + 1} looked like a heading and then did not match`);
		}
		const header: ParsedHeader = {
			text: line.replace(headerRegex, ''),
			line: lineNo,
			content: line,
			length: line.length,
			index: headerIdx,
			level: levelMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6,
		};
		headers.push(header);
		headerIdx += line.length + 1;
	});
	return headers;
}
