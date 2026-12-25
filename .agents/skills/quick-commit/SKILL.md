---
name: quick-commit
description: "Stage all changes and commit with a descriptive message"
---

1. Run `git status` to see the current state
2. Run `git diff` to understand the changes
3. If no files are staged, run `git add -A .` to stage all changes; otherwise skip
4. Create a commit with a clear message that:
   - Starts with a type prefix (feat:, fix:, refactor:, docs:, test:, chore:)
   - Uses English to briefly describe what changed
   - Uses an imperative verb in English, describing the change as an action

Use the form `feat: <imperative summary in English>`.
