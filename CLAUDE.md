# Sim Lab: notes for Claude

## Branches

- `main` is the line everything lands on. Work happens on a branch named after the task (for example `m0-foundation`), merged into `main` when done.

## Commits

- Commit at sensible checkpoints without asking; push only when asked.
- One commit per logical unit (a crate, a feature, its docs, the session notes), not one commit for everything.
- Commit messages: no `Claude-Session:` footer and no `Co-Authored-By: Claude` line. Author email is the noreply address in the repository's git config.
