import * as bundledMacros from './macros';
import { MacroDefinition } from './typedefs';
export { defineMacro } from './define-macro';
export { parseMacrosFromMd } from './parse-macros-from-md';
export { replaceMacrosInMd } from './replace-macros-in-md';
// The zod md-macros uses. Build macro schemas with this one, so they come
// from the same copy of zod that checks them.
export { z } from 'zod';
export const macros: {
	youtube: MacroDefinition<{url: string}>;
	mdToc: MacroDefinition<{anchors: 'github' | 'kebab'}>;
	inlineFile: MacroDefinition<{path: string}>;
} = bundledMacros;
export * from './typedefs';
