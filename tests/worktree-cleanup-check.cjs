const assert = require('node:assert/strict')
const { execFileSync, spawnSync } = require('node:child_process')
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')

const cleanupScript = path.resolve(__dirname, '../scripts/worktree-cleanup.cjs')
const sandbox = mkdtempSync(path.join(tmpdir(), 'worktree cleanup '))
const main = path.join(sandbox, 'main checkout')
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: path.join(sandbox, 'empty gitconfig'),
  GIT_CONFIG_NOSYSTEM: '1',
}

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()
}

function cleanup(...args) {
  const result = spawnSync(process.execPath, [cleanupScript, ...args], { cwd: main, env, encoding: 'utf8' })
  if (result.error) throw result.error
  assert.equal(result.status, 0, `cleanup ${args.join(' ')}\n${result.stdout}${result.stderr}`)
}

function commitFile(cwd, name, contents) {
  writeFileSync(path.join(cwd, name), contents)
  git(cwd, 'add', '--', name)
  git(cwd, 'commit', '-qm', `Update ${name}`)
}

function addWorktree(branch, mark = true) {
  const folder = path.join(sandbox, `${branch} checkout`)
  git(main, 'worktree', 'add', '-q', '-b', branch, folder)
  if (mark) {
    cleanup('--mark', folder)
    assert.ok(existsSync(folder), `marking must preserve ${branch}`)
  }
  return folder
}

try {
  git(sandbox, 'init', '-q', '-b', 'main', main)
  git(main, 'config', 'user.name', 'Cleanup Test')
  git(main, 'config', 'user.email', 'cleanup@example.invalid')
  git(main, 'config', 'core.hooksPath', path.join(sandbox, 'disabled hooks'))
  git(main, 'config', 'commit.gpgsign', 'false')
  commitFile(main, '.gitignore', '.env\ntsconfig.tsbuildinfo\nnode_modules\n')
  commitFile(main, 'tracked.txt', 'original\n')

  const merged = addWorktree('merged', false)
  commitFile(merged, 'merged.txt', 'merged\n')
  cleanup('--mark', merged)
  git(main, 'merge', '-q', '--ff-only', 'merged')

  const squashed = addWorktree('squashed', false)
  commitFile(squashed, 'squashed.txt', 'squashed\n')
  cleanup('--mark', squashed)
  git(main, 'merge', '-q', '--squash', 'squashed')
  git(main, 'commit', '-qm', 'Squash topic into main')
  assert.notEqual(git(main, 'rev-parse', 'main'), git(main, 'rev-parse', 'squashed'))
  assert.equal(git(main, 'rev-parse', 'main^{tree}'), git(main, 'rev-parse', 'squashed^{tree}'))
  commitFile(main, 'later.txt', 'main advanced beyond the matching tree\n')

  const unmarked = addWorktree('unmarked', false)
  const dirty = addWorktree('dirty')
  writeFileSync(path.join(dirty, 'tracked.txt'), 'local tracked change\n')
  const untracked = addWorktree('untracked')
  writeFileSync(path.join(untracked, 'local.txt'), 'untracked data\n')
  const ignored = addWorktree('ignored')
  writeFileSync(path.join(ignored, '.env'), 'EXAMPLE=fixture\n')
  const regenerated = addWorktree('regenerated', false)
  writeFileSync(path.join(regenerated,'tsconfig.tsbuildinfo'), 'old cache')
  cleanup('--mark', regenerated)
  writeFileSync(path.join(regenerated,'tsconfig.tsbuildinfo'), 'new cache contents')
  const history = addWorktree('local-history')
  git(history,'commit','-q','--allow-empty','-m','Only in reflog')
  git(history,'reset','--soft','HEAD^')
  const locked = addWorktree('locked')
  git(main, 'worktree', 'lock', '--reason', 'Keep this checkout', locked)
  const unmerged = addWorktree('unmerged', false)
  commitFile(unmerged, 'pending.txt', 'unmerged data\n')
  cleanup('--mark', unmerged)
  const moved = addWorktree('moved')
  git(moved, 'commit', '-q', '--allow-empty', '-m', 'Change HEAD with the same tree')
  assert.equal(git(main, 'rev-parse', 'main^{tree}'), git(moved, 'rev-parse', 'HEAD^{tree}'))

  const preserved = [main, unmarked, dirty, untracked, ignored, regenerated, history, locked, unmerged, moved]
  const released = [merged, squashed]
  const branchesBefore = git(main, 'show-ref', '--heads')
  const worktreesBefore = git(main, 'worktree', 'list', '--porcelain')
  cleanup()
  assert.equal(git(main, 'worktree', 'list', '--porcelain'), worktreesBefore)
  for (const folder of [...preserved, ...released]) assert.ok(existsSync(folder), `dry run removed ${folder}`)
  assert.equal(git(main, 'show-ref', '--heads'), branchesBefore)

  cleanup('--apply')
  const worktreesAfter = git(main, 'worktree', 'list', '--porcelain').split('\n')
  for (const folder of released) {
    assert.ok(!existsSync(folder), `apply kept ${folder}`)
    assert.ok(!worktreesAfter.includes(`worktree ${folder}`), `apply kept the Git registration for ${folder}`)
  }
  for (const folder of preserved) {
    assert.ok(existsSync(folder), `apply removed ${folder}`)
    assert.ok(worktreesAfter.includes(`worktree ${folder}`), `apply cleared the Git registration for ${folder}`)
  }
  assert.equal(git(main, 'show-ref', '--heads'), branchesBefore)
  assert.equal(readFileSync(path.join(dirty, 'tracked.txt'), 'utf8'), 'local tracked change\n')
  assert.equal(readFileSync(path.join(untracked, 'local.txt'), 'utf8'), 'untracked data\n')
  assert.equal(readFileSync(path.join(ignored, '.env'), 'utf8'), 'EXAMPLE=fixture\n')
  // The actual project is an ES module package. Run the installed hook via Git.
  commitFile(main, 'package.json', '{"type":"module"}')
  git(main, 'config', '--unset', 'core.hooksPath')
  const auto = addWorktree('automatic', false)
  commitFile(auto, 'ready.txt', 'ok')
  const shared = path.join(main,'node_modules')
  require('node:fs').mkdirSync(shared)
  writeFileSync(path.join(shared,'sentinel'),'shared')
  require('node:fs').symlinkSync(shared,path.join(auto,'node_modules'),'junction')
  cleanup('--mark', auto)
  const kept = addWorktree('unmarked-again')
  cleanup('--unmark', kept)
  cleanup('--install')
  cleanup('--install')
  git(main, 'merge', '-q', '--ff-only', 'automatic')
  assert.ok(!existsSync(auto))
  assert.equal(readFileSync(path.join(shared,'sentinel'),'utf8'),'shared')
  assert.ok(existsSync(kept))
  assert.equal(git(main,'rev-parse','automatic'),git(main,'rev-parse','main'))
  console.log('Worktree cleanup checks passed.')
} finally {
  rmSync(sandbox, { recursive: true, force: true })
}
