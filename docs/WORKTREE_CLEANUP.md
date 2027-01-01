# Local worktree cleanup

Run from the primary checkout on main. This is a local maintenance task.
GitHub Actions has no access to the developer's worktrees.

1. Run `npm run worktrees:cleanup -- --install` once. This installs a pinned
   Node script and a post-merge launcher in the local Git hooks directory.
   An existing hook or custom hook location is preserved. No package install
   step modifies Git configuration.
2. After the owner has stopped work, tests and preview servers, run
   `npm run worktrees:cleanup -- --mark /absolute/path/to/finished-checkout`.
   This records the current path, branch and commit in that worktree's Git
   metadata. Changes to the generated file inventory or timestamps also
   invalidate the release. Marking does not remove files. Use `--unmark PATH` before
   resuming work, or use `git worktree lock PATH` to protect a checkout.
3. Preview eligible removals with `npm run worktrees:cleanup`. After a
   successful local merge or fast-forward into primary main, Git runs the
   cleanup automatically. A GitHub merge alone does not run local hooks.
   Use `npm run worktrees:cleanup -- --apply` after a missed hook.

A released checkout must still have the same identity and a complete
snapshot in local main history. This includes squash merges with identical
file trees. A partial worker branch can remain unmatched even when some
changes shipped. No branch or remote ref is deleted. Missing, detached,
locked and unmarked checkouts are skipped. The script does not prune Git
registrations or use forced removal.

The final check blocks staged, unstaged, untracked and unknown ignored
files, hidden index flags, unresolved merge metadata and commits in the
checkout reflog without a current ref. Marking authorizes
discarding the following generated files with the checkout: the shared
node_modules symlink, tsconfig.tsbuildinfo, standard pytest and Python test
caches, Vite dist/index.html, hashed JS, CSS and WASM assets, and copies
identical to public files. A real node_modules directory is preserved.
Keep private files outside generated paths. Only mark an idle checkout.
Git status and removal are separate operations.

To disable or update the hook, inspect the files in the local Git hooks
directory. Move the installed post-merge launcher and cadgui-post-merge.cjs
aside together. Reinstall after an update to pick up a reviewed version.
Marks persist until removed or until Git removes the associated worktree.

Run `node tests/worktree-cleanup-check.cjs` to exercise temporary repositories,
including a real fast-forward and a squash merge.
