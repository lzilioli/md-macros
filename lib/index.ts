import * as bundledMacros from './macros';
import { MacroMethod } from './typedefs';
export { parseMacrosFromMd } from './parse-macros-from-md';
export { replaceMacrosInMd } from './replace-macros-in-md';
export const macros: {[key: string]: MacroMethod} = bundledMacros;
export * from './typedefs';
