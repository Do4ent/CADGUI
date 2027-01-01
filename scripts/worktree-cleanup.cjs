#!/usr/bin/env node
// Run from the primary checkout. Release records live in Git's private
// per-worktree metadata, so branch names alone never authorize removal.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const env = {...process.env};
// Git hooks inherit repository paths that would redirect git -C to main.
for (const name of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_PREFIX']) delete env[name];
function git(dir, ...args) {
  return execFileSync('git', ['-C', dir, ...args], {
    env, encoding:'utf8', stdio:['ignore','pipe','pipe'], maxBuffer:32*1024*1024,
  }).replace(/\n$/, '');
}
function list(root) {
  return git(root, 'worktree', 'list', '--porcelain', '-z').split('\0\0').filter(Boolean).map(block =>
    Object.fromEntries(block.split('\0').map(field => {
      const i = field.indexOf(' ');
      return i < 0 ? [field, true] : [field.slice(0,i), field.slice(i+1)];
    })));
}

function generated(dir, file) {
  const full = path.join(dir, file);
  const info = fs.lstatSync(full);
  // A shared dependency link is removed as a link. Never enter node_modules.
  if (file === 'node_modules') return info.isSymbolicLink();
  if (!info.isFile()) return false;
  if (/^(tsconfig\.tsbuildinfo|e2e\/__pycache__\/[^/]+\.pyc|\.pytest_cache\/(\.gitignore|CACHEDIR.TAG|README.md|v\/cache\/(nodeids|lastfailed|stepwise)))$/.test(file)) return true;
  if (/^dist\/(index\.html|assets\/[\w.-]+-[\w-]{8}\.(css|js|wasm))$/.test(file)) return true;
  if (!file.startsWith('dist/')) return false;
  const source = path.join(dir, 'public', file.slice(5));
  return fs.existsSync(source) && fs.lstatSync(source).isFile() &&
    info.size === fs.statSync(source).size && fs.readFileSync(full).equals(fs.readFileSync(source));
}

function snapshot(dir, meta) {
  if (fs.realpathSync(dir) !== dir) throw Error('Checkout path redirected');
  for (const name of ['MERGE_HEAD','AUTO_MERGE','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply',
    'sequencer','BISECT_LOG','index.lock']) {
    if (fs.existsSync(path.join(meta,name))) throw Error('Git operation in progress');
  }
  const previous = git(dir,'reflog','show','--format=%H','HEAD').split('\n').filter(Boolean);
  if (previous.length && git(dir,'rev-list','--max-count=1',...previous,'--not','--all')) {
    throw Error('Checkout history contains commits without a current ref');
  }
  if (git(dir,'ls-files','-v','-z').split('\0').some(line => /^[a-zS] /.test(line))) throw Error('Hidden index changes possible');
  const entries = git(dir,'status','--porcelain=v1','--ignored','--untracked-files=all','--ignore-submodules=none','-z');
  return entries.split('\0').filter(Boolean).map(entry => {
    const file = entry.slice(3);
    if (!entry.startsWith('!! ') || !generated(dir, file)) throw Error('Local files or changes');
    const info = fs.lstatSync(path.join(dir,file), {bigint:true});
    return [file, String(info.ino), String(info.size), String(info.ctimeNs)];
  });
}

function install(root) {
  const hook = git(root,'rev-parse','--path-format=absolute','--git-path','hooks/post-merge');
  // Keep the installed version independent of changes in checked-out branches.
  const runner = path.join(path.dirname(hook),'cadgui-post-merge.cjs');
  const source = fs.readFileSync(__filename);
  const launcher = '#!/bin/sh\nexec node "$(dirname "$0")/cadgui-post-merge.cjs"\n';
  if (fs.existsSync(hook)) {
    if (fs.readFileSync(hook,'utf8') === launcher && fs.readFileSync(runner).equals(source)) return;
    throw Error('Existing post-merge hook preserved.');
  }
  if (git(root,'rev-parse','--absolute-git-dir') !== path.dirname(path.dirname(hook))) {
    throw Error('Custom hooks directory. Install manually.');
  }
  fs.mkdirSync(path.dirname(hook), {recursive:true});
  fs.writeFileSync(runner, source, {flag:'wx'});
  fs.writeFileSync(hook, launcher, {flag:'wx', mode:0o755});
  console.log('Installed local post-merge hook', hook);
}

function main(args, hook) {
  const root = git('.', 'rev-parse','--show-toplevel');
  const [primary, ...linked] = list(root);
  if (primary.worktree !== root || primary.branch !== 'refs/heads/main') {
    if (hook) return;
    throw Error('Run from the primary checkout on main.');
  }
  const [mode, target] = args;
  if (mode === '--install' && args.length === 1) return install(root);
  const marking = mode === '--mark' || mode === '--unmark';
  if (marking ? args.length !== 2 : args.length && !(args.length === 1 && mode === '--apply')) {
    throw Error('Usage: worktree-cleanup.cjs [--mark PATH | --unmark PATH | --apply | --install]');
  }
  const selected = marking ? fs.realpathSync(target) : null;
  const metadata = path.join(git(root,'rev-parse','--absolute-git-dir'),'worktrees');
  const marked = new Map();
  if (!marking && fs.existsSync(metadata)) {
    for (const id of fs.readdirSync(metadata)) {
      const file = path.join(metadata,id,'cadgui-release.json');
      if (!fs.existsSync(file)) continue;
      const {dir} = JSON.parse(fs.readFileSync(file,'utf8'));
      marked.set(dir,path.dirname(file));
    }
  }
  const trees = marked.size && new Set(git(root,'log','--format=%T',primary.HEAD).split('\n'));
  let count = 0;
  for (const {worktree:dir, HEAD, branch, locked, prunable} of linked) {
    if (marking ? dir !== selected : !marked.has(dir)) continue;
    if (prunable || !branch || !HEAD || !fs.existsSync(dir) || branch === primary.branch) continue;
    if (locked && mode !== '--unmark') continue;
    try {
      const meta = git(dir,'rev-parse','--absolute-git-dir');
      if (git(dir,'rev-parse','--show-toplevel') !== dir ||
          path.dirname(meta) !== metadata || (!marking && marked.get(dir) !== meta)) continue;
      const record = path.join(meta,'cadgui-release.json');
      const identity = () => JSON.stringify({dir, HEAD, branch, files:snapshot(dir,meta)});
      if (marking) {
        if (mode === '--unmark') fs.unlinkSync(record);
        else fs.writeFileSync(record,identity(),{flag:'wx'});
        console.log(mode, dir);
        return;
      }
      if (!fs.existsSync(record)) continue;
      let reason;
      if (fs.readFileSync(record,'utf8') !== identity()) reason = 'checkout changed';
      else if (!trees.has(git(dir,'rev-parse','HEAD^{tree}'))) reason = 'tree absent from main history';
      if (reason) { console.log('Keep',dir,reason); continue; }
      if (mode === '--apply') {
        const current = list(root).find(item => item.worktree === dir);
        if (!current || current.locked || current.prunable || current.HEAD !== HEAD ||
            current.branch !== branch || fs.readFileSync(record,'utf8') !== identity()) continue;
        git(root,'worktree','remove','--',dir);
      }
      console.log(mode === '--apply' ? 'Removed' : 'Would remove',dir);
      count++;
    } catch (error) {
      if (marking) throw error;
      console.warn('Keep',dir,error.message);
    }
  }
  if (marking) throw Error('Expected an unlocked linked branch checkout.');
  console.log('Eligible worktrees', count);
}

const hook = path.basename(__filename) === 'cadgui-post-merge.cjs';
try {
  main(hook ? ['--apply'] : process.argv.slice(2), hook);
} catch (error) {
  console.error(error.message);
  if (!hook) process.exitCode = 1;
}
