# Git Rules — read before you push

Every rule below is enforced twice: by a local git hook (fast feedback, on your
machine) and by CI on the merge request (the real gate). The definitions live in
[`../scripts/rules.sh`](../scripts/rules.sh).

---

## 1. Commit email — must be `@presidio.com`

Set it once per clone:

```
git config user.email you@presidio.com
```

Check it:

```
git config user.email
```

- ✅ `pvishnu@presidio.com`
- ❌ `you@gmail.com`, `you@personal.dev`

If a commit already went in with the wrong email, see [§5](#5-fixing-a-rejected-commit).

---

## 2. Branch naming — `<prefix>/<short-name>`

| Allowed prefix | Use for |
|---|---|
| `feature/` | new functionality |
| `fix/` | bug fix |
| `hotfix/` | urgent production fix |
| `refactor/` | code change with no behaviour change |
| `chore/` | tooling, config, deps, housekeeping |
| `docs/` | documentation only |
| `test/` | tests only |

Rules for the name after the slash: lowercase, words separated by `-`, keep it short.

- ✅ `feature/course-import`
- ✅ `fix/enrollment-null-check`
- ✅ `chore/bump-vite-8`
- ❌ `my-branch` (no prefix)
- ❌ `feature/Course_Import` (uppercase / underscores)
- ❌ `feat/course-import` (`feat` is not an allowed prefix — use `feature`)

`main`, `dev`, and `staging` are exempt (you never branch *as* them anyway).

---

## 3. Commit message — `type: description`

Format: a lowercase type, a colon, a space, then a short description.

```
type: description
```

### Allowed types

| Type | When |
|---|---|
| `feature` | new functionality |
| `update` | change to existing behaviour |
| `delete` | remove code / files / features |
| `create` | add a new file/module that isn't a user-facing feature |
| `fix` | bug fix |
| `docs` | documentation |
| `refactor` | restructure without behaviour change |
| `test` | add or change tests |
| `ci` | pipeline / hooks / CI config |
| `chore` | deps, tooling, housekeeping |
| `hotfix` | urgent production fix |
| `revert` | revert a previous commit |
| `security` | security fix or hardening |

### Examples

- ✅ `feature: add auth endpoint`
- ✅ `fix: null check in enrollment`
- ✅ `refactor: extract ParseQualityCard styles`
- ✅ `ci: add branch-name validation job`
- ✅ `docs: document import flow`
- ❌ `added auth endpoint` (no type)
- ❌ `Feature: add auth endpoint` (capitalised type)
- ❌ `feature - add auth endpoint` (wrong separator — needs `: `)
- ❌ `wip` / `stuff` / `.` (no type, no real description)

Auto-generated `Merge …` and `Revert "…"` commits are accepted as-is.

---

## 4. Push workflow

```
# 1. start from the latest default branch
git switch dev
git pull

# 2. branch with a valid prefix
git switch -c feature/short-name

# 3. commit with a valid message (email must already be @presidio.com)
git add -p
git commit -m "feature: describe the change"

# 4. push — opens an MR link in the output
git push -u origin feature/short-name
```

Then, on the merge request into `dev`, CI runs:

| Job | Checks |
|---|---|
| `validate:branch-name` | branch prefix |
| `validate:commits` | every commit's email **and** message |
| `lint` | `npm run lint` |
| `build` | `npm run build` (typecheck + Vite build) |

Merge is allowed only when the pipeline is green (once "Pipelines must succeed"
is enabled) and threads are resolved.

### Pre-merge checklist

- [ ] Branch name starts with an allowed prefix
- [ ] Every commit is `type: description` with an allowed type
- [ ] Every commit is authored with your `@presidio.com` email
- [ ] `npm run lint` passes locally
- [ ] `npm run build` passes locally
- [ ] MR targets `dev`

---

## 5. Fixing a rejected commit

**Wrong message on the last commit:**

```
git commit --amend -m "type: description"
```

**Wrong message on older commits:**

```
git rebase -i <base>      # mark the commits as "reword"
```

**Wrong author email (one or many commits):**

```
git config user.email you@presidio.com
git rebase -i <base> --exec 'git commit --amend --reset-author --no-edit'
```

**After any history rewrite on a pushed branch:**

```
git push --force-with-lease
```

`<base>` is usually `dev` (or `origin/dev`).

---

## 6. Bypassing (discouraged)

Local hooks can be skipped — CI cannot.

| Action | Bypass | Note |
|---|---|---|
| single commit | `git commit --no-verify` | CI will still reject it |
| single push | `git push --no-verify` | CI will still reject it |
| disable hooks in your clone | `git config --unset core.hooksPath` | re-enable with `npm run hooks:install` |

---

## 7. First-time setup on a new machine

```
git clone <repo>
cd react-app
npm install                       # installs deps AND activates the git hooks
git config user.email you@presidio.com
```
