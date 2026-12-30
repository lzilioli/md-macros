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
