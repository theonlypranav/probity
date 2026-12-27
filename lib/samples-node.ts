import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setLoader } from './samples';
setLoader(async (key, file) => new Uint8Array(await readFile(path.join(process.cwd(), 'public', 'samples', key, file))));
