// Runs before npm ci. Only a complete, nonempty diff of regular Markdown
// files qualifies for the shorter path. Do not print filenames to GITHUB_OUTPUT.
const {execFileSync} = require('node:child_process');

const rootDocs = new Set(['AGENTS.md', 'CI_SETUP.md', 'README.md', 'TEST_REPORT.md', 'THIRD_PARTY_NOTICES.md']);

function git(...args) {
  const data = execFileSync('git', args, {stdio:['ignore','pipe','pipe'], maxBuffer:16*1024*1024});
  return new TextDecoder('utf-8', {fatal:true}).decode(data);
}

function documentationOnly(event, base, head) {
  if (!['push', 'pull_request'].includes(event)) return false;
  if (![base, head].every(sha => /^[0-9a-f]{40}$/.test(sha) && !/^0+$/.test(sha))) return false;
  if (git('rev-parse', 'HEAD').trim() !== head) return false;
  if (event === 'pull_request') {
    // The PR checkout is GitHub's test merge. Check the exact tree CI will run.
    const parents = git('show', '-s', '--format=%P', head).trim().split(' ');
    if (parents.length !== 2 || parents[0] !== base) return false;
  } else {
    git('merge-base', '--is-ancestor', base, head);
  }

  // No rename detection: moving code to docs must still expose the old path.
  const raw = git('diff-tree', '--no-commit-id', '-r', '--raw', '--no-abbrev',
    '--no-renames', '--ignore-submodules=none', '-z', base, head, '--');
  if (!raw || !raw.endsWith('\0')) return false;
  const fields = raw.slice(0,-1).split('\0');
  if (fields.length % 2 !== 0) return false;
  for (let i=0; i<fields.length; i+=2) {
    if (!/^:(000000|100644) (000000|100644) [0-9a-f]{40} [0-9a-f]{40} [AMD]$/.test(fields[i])) return false;
    const file = fields[i+1];
    const nestedDoc = file.endsWith('.md') &&
      ['docs/', 'agents/', '.agents/skills/'].some(prefix => file.startsWith(prefix));
    if (!rootDocs.has(file) && !nestedDoc) return false;
  }
  return true;
}

let scope = 'full';
try {
  if (documentationOnly(...process.argv.slice(2))) scope = 'docs';
} catch {
  console.error('Cannot verify the complete change set. Running full CI.');
}
console.log('scope=' + scope);
