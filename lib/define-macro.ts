import { MACRO_DEFINITION, MacroDefinition } from './typedefs';
import { z } from 'zod';

/**
 * Makes a macro. `args` is a zod object listing the macro's arguments, and
 * `run` receives them already checked and typed.
 *
 * The schema is made strict, so an argument name the schema doesn't list is
 * an error. Checks added with .refine() are kept.
 *
 *     const greeting = defineMacro({
 *         args: z.object({ name: z.string(), times: z.coerce.number().default(1) }),
 *         run: async ({ name, times }) => `Hello, ${name}! `.repeat(times),
 *     });
 */
export function defineMacro<Shape extends z.core.$ZodShape>(definition: {
	args: z.ZodObject<Shape>;
	run(args: z.output<z.ZodObject<Shape, z.core.$strict>>, mdText: string): Promise<string>;
}): MacroDefinition<z.output<z.ZodObject<Shape, z.core.$strict>>> {
	const strictArgs: z.ZodObject<Shape, z.core.$strict> = definition.args.strict();
	return {
		[MACRO_DEFINITION]: true,
		args: strictArgs,
		run: definition.run,
	};
}

export function isMacroDefinition(value: unknown): value is MacroDefinition {
	return typeof value === 'object' && value !== null && MACRO_DEFINITION in value;
}
