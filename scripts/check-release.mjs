import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
assert.equal(pkg.name, '@izoklinal/painlessgrid');
assert.equal(pkg.repository.url, 'git+https://github.com/Izoklinal/PainlessGrid.git');
assert.equal(
    pkg.publishConfig.registry,
    'https://registry.npmjs.org'
);
assert.equal(pkg.publishConfig.access, 'public');
assert.notEqual(pkg.private, true);
assert.equal(lock.name, pkg.name);
assert.equal(lock.version, pkg.version);
assert.equal(lock.packages[''].name, pkg.name);
assert.equal(lock.packages[''].version, pkg.version);
assert.match(pkg.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
const tag = process.argv[2] ?? (process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : undefined);
if (tag) assert.equal(tag, 'v' + pkg.version, 'Git tag must match package.json version exactly');
if (tag && process.env.GITHUB_REPOSITORY) assert.equal(process.env.GITHUB_REPOSITORY.toLowerCase(), 'izoklinal/painlessgrid');
console.log(pkg.name + '@' + pkg.version + (tag ? ' · ' + tag : ''));
