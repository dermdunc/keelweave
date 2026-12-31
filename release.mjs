#!/usr/bin/env node
/* People install from the "release" branch, never from main. This moves main's work onto it, all together.
     node release.mjs         say what would be released, and change nothing
     node release.mjs --go    do it here. It never pushes: it prints the command that would
   Exit 0 fine, 1 nothing to release, 2 it can't be released yet. */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url)), git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const has = (ref) => { try { return git('rev-parse', '--verify', '--quiet', ref); } catch { return ''; } }, stop = (code, why) => { console.error(why); process.exit(code); };
const at = (ref) => JSON.parse(git('show', `${ref}:brand.json`)).version, STAGES = ['alpha', 'beta', 'rc'];
// 1.2.3-alpha.1 comes before 1.2.3-alpha.2, then beta, then rc, and all of them before 1.2.3 itself.
const parts = (v) => { const m = v.match(/^(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.(\d+))?$/); if (!m) stop(2, `"${v}" isn't a version like 1.2.3 or 1.2.3-alpha.1`); const [, a, b, c, stage, n] = m; return [a, b, c, stage ? STAGES.indexOf(stage) : STAGES.length, n ?? 0].map(Number); };
const newer = (a, b) => { const [x, y] = [parts(a), parts(b)], i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };

if (git('rev-parse', '--show-prefix')) stop(2, 'This is a folder inside another repository. Releasing from here would carry that repository\'s history with it.');
if (git('status', '--porcelain')) stop(2, 'There is uncommitted work. Commit it first.');
const old = has('refs/heads/release'), head = git('rev-parse', 'HEAD'), version = at('HEAD'), tag = `v${version}`; parts(version);
if (old && git('rev-parse', `${old}^{tree}`) === git('rev-parse', `${head}^{tree}`)) stop(1, `Nothing to release. ${tag} is already what people get.`);
if (old && !newer(version, at(old))) stop(2, `Something changed, but the version is still ${version}. People who have ${at(old)} would never be offered it. Raise it in brand.json, run node build.mjs, and commit.`);
if (has(`refs/tags/${tag}`)) stop(2, `${tag} has been used already. Choose another version.`);
try { execFileSync(process.execPath, ['build.mjs', '--check'], { cwd: root, stdio: 'pipe' }); } catch (e) { stop(2, String(e.stderr)); }

console.log(`${old ? at(old) : 'nothing'} -> ${version}\n${old ? git('diff', '--stat', old, head) : 'The first release'}`);
if (!process.argv.includes('--go')) { console.log('\nNothing was changed. To release it: node release.mjs --go'); process.exit(0); }
const made = git('commit-tree', `${head}^{tree}`, ...(old ? ['-p', old] : []), '-p', head, '-m', `Release ${version}`);
// The branch and the tag move together, or neither does. If somebody else released first, this fails.
execFileSync('git', ['update-ref', '--stdin'], { cwd: root, input: `start\nupdate refs/heads/release ${made} ${old || '0'.repeat(40)}\ncreate refs/tags/${tag} ${made}\ncommit\n`, stdio: ['pipe', 'ignore', 'pipe'] });
console.log(`\nReleased ${version} here. To let people have it:\n  git push --atomic origin main release ${tag}`);
