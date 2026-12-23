import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { runNodeTest } from '@variance-authority/sense/node-test';
import { coverageFile, root } from './settings.mjs';

const files = readdirSync(resolve(root, 'test')).filter((file) => file.endsWith('.case.js')).map((file) => resolve(root, 'test', file));
const { passed } = await runNodeTest({ files, coverageFile });
process.exitCode = passed ? 0 : 1;
