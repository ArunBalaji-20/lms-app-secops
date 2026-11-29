# Contributing

## Branching model

| Branch | Role | Protected |
|---|---|---|
| `dev` | default — all work merges here first | yes |
| `staging` | pre-release; promoted from `dev` | yes |
| `main` | release; promoted from `staging` | yes |

Never commit directly to `dev` / `staging` / `main`. Cut a branch, open a merge
request into `dev`.

## The rules (enforced)

| Rule | Format |
|---|---|
| Commit email | must be `@presidio.com` — `git config user.email you@presidio.com` |
| Commit message | `type: description` — e.g. `feature: add auth endpoint` |
| Allowed types | `feature update delete create fix docs refactor test ci chore hotfix revert security` |
| Branch naming | prefix with `feature/ fix/ hotfix/ refactor/ chore/ docs/ test/` |

These are defined once in [`scripts/rules.sh`](scripts/rules.sh) and enforced in
two places:

1. **Locally** — git hooks in [`.githooks/`](.githooks) run on `git commit` and
   `git push`. They activate automatically when you run `npm install`
   (via the `prepare` script). To (re)install by hand: `npm run hooks:install`.
2. **In CI** — [`.gitlab-ci.yml`](.gitlab-ci.yml) re-checks every commit in a
   merge request. This is the authoritative gate; local hooks are just fast
   feedback and can be skipped with `--no-verify`.

## First-time setup

```
git clone <repo>
cd react-app
npm install          # installs deps AND activates the git hooks
git config user.email you@presidio.com
```

## Everyday flow

```
git switch dev && git pull
git switch -c feature/short-name
# ...work...
git commit -m "feature: describe the change"
git push -u origin feature/short-name        # opens an MR link
```

CI runs on the MR: `validate:branch-name`, `validate:commits`, `lint`, `build`.

## Fixing a rejected commit

- **Message:** `git commit --amend -m "type: description"` (latest) or
  `git rebase -i <base>` and `reword`.
- **Author email:** `git config user.email you@presidio.com`, then
  `git rebase -i <base> --exec 'git commit --amend --reset-author --no-edit'`,
  then `git push --force-with-lease`.

## Turning the enforcement off (rollback)

Nothing here touches application code; every layer is independently reversible.

| To disable | Do this | Scope |
|---|---|---|
| CI rule checks (temporary) | Settings → CI/CD → Variables: `DISABLE_RULE_VALIDATION = true` | whole project, instant |
| The whole pipeline | revert the MR that added `.gitlab-ci.yml`, or delete the file | whole project |
| Local hooks (one machine) | `git config --unset core.hooksPath` | your checkout |
| A single commit/push | `git commit --no-verify` / `git push --no-verify` | that action only |
| Merge blocking | Settings → Merge requests → uncheck "Pipelines must succeed" | whole project |
