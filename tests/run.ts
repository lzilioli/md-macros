// Mocha entry point: loads every *.spec.ts under lib/ and tests/ and calls its
// exported test() function, which registers that file's describe() blocks.
import * as fs from 'fs';
import * as path from 'path';

type TestingFunction = () => Promise<void>;

interface TestingModule {
    test: TestingFunction;
}

function findSpecFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry: fs.Dirent): string[] => {
        const fullPath: string = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            return findSpecFiles(fullPath);
        }
        return entry.name.endsWith('.spec.ts') ? [fullPath] : [];
    });
}

const root: string = path.resolve(__dirname, '..');
const specFiles: string[] = [
    ...findSpecFiles(path.join(root, 'lib')),
    ...findSpecFiles(path.join(root, 'tests')),
];

for (const file of specFiles) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const spec: TestingModule = require(file);
    if (typeof spec.test !== 'function') {
        throw new Error(`${file} must export an async test() function that registers its tests`);
    }
    // test() registers its describe() blocks before its first await, so mocha
    // sees them while this file loads. A rejection is left unhandled on
    // purpose: Node then fails the run.
    spec.test();
}
