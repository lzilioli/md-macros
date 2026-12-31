import { isMacroDefinition } from './define-macro';
import * as bundledMacros from './macros';
import { parseMacrosFromMd } from './parse-macros-from-md';
import { Macro, MacroDefinition, MacroSet, ParsedMacros } from './typedefs';
import * as _ from 'lodash';
import minimatch from 'minimatch';
import { z } from 'zod';

interface CheckedCall {
	macro: Macro;
	definition: MacroDefinition;
	args: object;
}

// Turns one zod problem with a macro call's arguments into a plain sentence.
function describeIssue(issue: z.core.$ZodIssue, args: object): string {
	if (issue.code === 'unrecognized_keys') {
		const names: string = issue.keys.map((key: string) => `"${key}"`).join(', ');
		return issue.keys.length === 1 ? `unknown argument ${names}` : `unknown arguments ${names}`;
	}
	const argName: string = issue.path.map(String).join('.');
	if (argName === '') {
		return issue.message;
	}
	if (issue.code === 'invalid_type' && !Object.prototype.hasOwnProperty.call(args, issue.path[0])) {
		return `missing required argument "${argName}"`;
	}
	return `argument "${argName}": ${issue.message}`;
}

/**
 * Runs every macro call in `md` and returns the markdown with each call
 * replaced by its macro's output.
 *
 * Every call is checked before any macro runs. A call to a macro that isn't
 * in `macros`, or with arguments its schema refuses, is an error. All the bad
 * calls are listed in one thrown error, each with its line number.
 *
 * Macros whose name matches one of `skipMacroNamePatterns` (minimatch) are
 * left in the markdown as they are.
 */
export async function replaceMacrosInMd(md: string, macros: MacroSet = bundledMacros, skipMacroNamePatterns: string[] = []): Promise<string> {
	_.each(macros, (definition: MacroDefinition, name: string) => {
		if (!isMacroDefinition(definition)) {
			throw new Error(`macro ${name} must be made with defineMacro(). Plain functions are not accepted since md-macros 12.0.0.`);
		}
	});

	const parsedMacros: ParsedMacros = parseMacrosFromMd(md);
	const problems: string[] = [];
	const calls: CheckedCall[] = [];
	for (const macro of parsedMacros.custom) {
		const skipThisMacro: boolean = _.some(skipMacroNamePatterns, (skipPattern: string) => {
			return minimatch(macro.name, skipPattern);
		});
		if (skipThisMacro) {
			continue;
		}
		const where: string = `line ${macro.line + 1}: ${macro.name}`;
		if (!Object.prototype.hasOwnProperty.call(macros, macro.name)) {
			problems.push(`${where}: no macro named "${macro.name}" was passed`);
			continue;
		}
		const definition: MacroDefinition = macros[macro.name];
		const result: z.ZodSafeParseResult<object> = definition.args.safeParse(macro.args);
		if (!result.success) {
			for (const issue of result.error.issues) {
				problems.push(`${where}: ${describeIssue(issue, macro.args)}`);
			}
			continue;
		}
		calls.push({ macro, definition, args: result.data });
	}
	if (problems.length > 0) {
		const count: string = problems.length === 1 ? '1 problem' : `${problems.length.toLocaleString()} problems`;
		throw new Error(`md-macros found ${count} with macro calls:\n  ${problems.join('\n  ')}`);
	}

	// Run each macro, then put its output where its call was. Each call is cut
	// out at its own position, so the output is inserted as written ($& and $1
	// stay as they are) and an escaped copy of the same call is left alone.
	const outputs: string[] = [];
	for (const call of calls) {
		outputs.push(await call.definition.run(call.args, md));
	}
	let newString: string = '';
	let copiedUpTo: number = 0;
	calls.forEach((call: CheckedCall, i: number): void => {
		const index: number = call.macro.index;
		const fullMatch: string = call.macro.fullMatch;
		if (md.slice(index, index + fullMatch.length) !== fullMatch) {
			throw new Error(`md-macros: the call to ${call.macro.name} on line ${call.macro.line + 1} is not where the parser said it is`);
		}
		newString += md.slice(copiedUpTo, index) + outputs[i];
		copiedUpTo = index + fullMatch.length;
	});
	return newString + md.slice(copiedUpTo);
}
