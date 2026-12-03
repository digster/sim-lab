# Sim Lab: notes for Claude

## Branches

- `main` is the line everything lands on. Work happens on a branch named after the task (for example `m0-foundation`), merged into `main` when done.

## Commits

- Commit at sensible checkpoints without asking. On the Mac, push only when asked. In cloud sessions, push the session's own branch yourself after committing (the container is temporary); merging into `main` or pushing to it still waits to be asked.
- One commit per logical unit, and a unit is a task, not a file. A small task's change, its docs and its session notes (`PROMPT.md`, `memory/`) go in one commit, whatever files it touches. Split only larger work whose parts stand on their own (for example a new crate, then a feature built on it), and never one commit for a whole session's unrelated work.
- Commit messages: no `Claude-Session:` footer and no `Co-Authored-By: Claude` line. Author email is the noreply address in the repository's git config.

## Experiments and algorithms

- Every experiment folder has a `README.md` explaining it: the problem it explores, how its algorithms differ, what to look for when comparing them, and further reading.
- Every algorithm folder has a `README.md` explaining that algorithm: the idea, how it works (the key steps or equations, pointing into its source files), what each parameter does, what to look for in the output, its limits, and references.
- Write them for someone meeting the algorithm for the first time, and update them in the same change as the code. The scaffold (New experiment / New algorithm, `simlab-new`) creates a stub to fill in.
