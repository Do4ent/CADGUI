const assert = require('node:assert/strict')
const { execFileSync, spawnSync } = require('node:child_process')
const { chmodSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } = require('node:fs')
const { pathToFileURL } = require('node:url')
const { tmpdir } = require('node:os')
const path = require('node:path')

const classifier = path.resolve(__dirname, '../scripts/ci-scope.cjs')
const sandbox = mkdtempSync(path.join(tmpdir(), 'ci-scope-'))
const cwd = path.join(sandbox, 'fixture checkout')
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: path.join(sandbox, 'empty gitconfig'),
  GIT_CONFIG_NOSYSTEM: '1',
}

function git(...args) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()
}

function write(name, contents = name) {
  const file = path.join(cwd, name)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, contents)
}

function commit(message) {
  git('add', '-A')
  git('commit', '-qm', message)
  return git('rev-parse', 'HEAD')
}

let assertions = 0

function expectScope(label, scope, ...args) {
  return checkAt(cwd, label, scope, ...args)
}

function checkAt(cwd, label, scope, ...args) {
  const result = spawnSync(process.execPath, [classifier, ...args], { cwd, env, encoding: 'utf8' })
  if (result.error) throw result.error
  assert.equal(result.status, 0, `${label}: ${result.stderr}`)
  assert.equal(result.stdout, `scope=${scope}\n`, label)
  assertions++
}

try {
  mkdirSync(cwd)
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'CI Scope Test')
  git('config', 'user.email', 'ci-scope@example.invalid')
  git('config', 'commit.gpgsign', 'false')
  git('config', 'core.hooksPath', path.join(sandbox, 'disabled hooks'))
  git('config', 'core.fileMode', 'true')
  git('config', 'diff.renames', 'true')

  const rootDocs = ['README.md', 'AGENTS.md', 'TEST_REPORT.md', 'CI_SETUP.md', 'THIRD_PARTY_NOTICES.md']
  for (const name of rootDocs) write(name)
  write('docs/old.md')
  write('src/old.ts')
  const base = commit('Root fixture')

  function push(label, scope, change) {
    git('switch', '-q', '--detach', base)
    change()
    expectScope(label, scope, 'push', base, commit(label))
  }

  push('all allowed documentation paths', 'docs', () => {
    for (const name of rootDocs) write(name, 'revised')
    write('docs/nested/guide.md')
    write('agents/qa.md')
    write('.agents/skills/qa/SKILL.md')
    write('docs/-tab\tand\nnewline é.md')
  })

  push('documentation deletion', 'docs', () => rmSync(path.join(cwd, 'docs/old.md')))
  push('documentation rename', 'docs', () => {
    renameSync(path.join(cwd, 'docs/old.md'), path.join(cwd, 'docs/new.md'))
  })
  push('rename into documentation', 'full', () => {
    renameSync(path.join(cwd, 'src/old.ts'), path.join(cwd, 'docs/new.md'))
  })
  push('rename out of documentation', 'full', () => {
    renameSync(path.join(cwd, 'docs/old.md'), path.join(cwd, 'src/new.ts'))
  })
  push('code deletion', 'full', () => rmSync(path.join(cwd, 'src/old.ts')))
  push('mixed documentation and code changes', 'full', () => {
    write('README.md', 'revised')
    write('src/old.ts', 'revised')
  })

  for (const name of [
    'CONTRIBUTING.md',
    'docs-extra/guide.md',
    '.agents/guide.md',
    'docs/tool.json',
    'docs/guide.md\nother.ts',
    'tests/README.md',
    'package.json',
    'package-lock.json',
    'vite.config.ts',
    '.github/workflows/ui-ci.yml',
  ]) {
    push(name, 'full', () => write(name))
  }

  push('markdown symlink', 'full', () => {
    symlinkSync('old.md', path.join(cwd, 'docs/link.md'))
  })
  git('switch', '-q', '--detach', base)
  chmodSync(path.join(cwd, 'docs/old.md'), 0o755)
  git('add', 'docs/old.md')
  git('commit', '-qm', 'Change only documentation mode')
  expectScope('executable markdown', 'full', 'push', base, git('rev-parse', 'HEAD'))

  git('switch', '-q', '--detach', base)
  git('update-index', '--add', '--cacheinfo', `160000,${base},docs/submodule.md`)
  git('commit', '-qm', 'Add markdown gitlink')
  expectScope('markdown gitlink', 'full', 'push', base, git('rev-parse', 'HEAD'))

  push('code after 301 documentation paths', 'full', () => {
    for (let index = 0; index < 301; index++) write(`docs/bulk-${index}.md`)
    write('zz-code.ts')
  })

  git('switch', '-q', '-c', 'topic', base)
  write('docs/pr.md')
  const topic = commit('Documentation topic')
  expectScope('docs-only push', 'docs', 'push', base, topic)
  expectScope('unsupported event', 'full', 'workflow_dispatch', base, topic)
  expectScope('missing event arguments', 'full')
  expectScope('missing base', 'full', 'push', '', topic)
  expectScope('missing head', 'full', 'push', base)
  expectScope('unknown base', 'full', 'push', '1'.repeat(base.length), topic)
  expectScope('all-zero base', 'full', 'push', '0'.repeat(base.length), topic)
  expectScope('invalid base', 'full', 'push', 'main', topic)
  expectScope('abbreviated base', 'full', 'push', base.slice(0, 12), topic)
  expectScope('non-commit base', 'full', 'push', git('rev-parse', 'HEAD^{tree}'), topic)
  expectScope('linear pull request head', 'full', 'pull_request', base, topic)
  expectScope('empty diff', 'full', 'push', topic, topic)

  git('switch', '-q', 'main')
  write('src/upstream.ts')
  const upstream = commit('Upstream code change')
  expectScope('head SHA differs from checkout', 'full', 'push', base, topic)
  git('merge', '-q', '--no-ff', '-m', 'Merge documentation pull request', 'topic')
  const merge = git('rev-parse', 'HEAD')
  expectScope('synthetic PR merge compared with first parent', 'docs', 'pull_request', upstream, merge)
  expectScope('PR base is the second parent', 'full', 'pull_request', topic, merge)
  expectScope('PR base is an older ancestor', 'full', 'pull_request', base, merge)

  // Match actions/checkout fetch-depth: 2, including both merge parents.
  const shallow = path.join(sandbox, 'shallow')
  git('clone', '--quiet', '--depth=2', pathToFileURL(cwd).href, shallow)
  checkAt(shallow, 'shallow PR merge', 'docs', 'pull_request', upstream, merge)
  checkAt(shallow, 'shallow push', 'docs', 'push', upstream, merge)
  checkAt(shallow, 'push past shallow boundary', 'full', 'push', base, merge)

  git('switch', '-q', 'topic')
  expectScope('push base is not an ancestor', 'full', 'push', upstream, topic)
} finally {
  rmSync(sandbox, { force: true, recursive: true })
}

console.log(`CI scope checks passed (${assertions})`)
