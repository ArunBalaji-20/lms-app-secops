# Contributing to DevOps LMS Portal

This document is the single source of truth for how the team works together: branching, commits, reviews, and deployments.

---

## First-time setup

```bash
git clone <repo-url>
cd lms

# Install git hooks (REQUIRED — enforces email + commit message rules)
sh scripts/install-hooks.sh

# Set your org email (REQUIRED — hooks will block commits without it)
git config user.email yourname@presidio.com
git config user.name "Your Name"
```

---

## Branch strategy

```
main            ← production-ready code only; direct pushes blocked
 └── develop    ← integration branch; deploys to EC2 dev automatically
      ├── feature/course-enrollment
      ├── fix/jwt-expiry-handling
      └── hotfix/progress-calc-bug   ← branches from main, merges into main + develop
```

| Prefix | Purpose | Base branch | Merges into |
|---|---|---|---|
| `feature/*` | New feature | `develop` | `develop` |
| `fix/*` | Non-urgent bug fix | `develop` | `develop` |
| `hotfix/*` | Emergency production fix | `main` | `main` + `develop` |
| `release/*` | Release prep (version bump, changelog) | `develop` | `main` + `develop` |
| `docs/*` | Documentation only | `develop` | `develop` |
| `chore/*` | Dependencies, config, tooling | `develop` | `develop` |
| `refactor/*` | Code restructure, no behaviour change | `develop` | `develop` |

**Rules:**
- Names are lowercase, hyphen-separated, max 60 chars after the prefix
- Never commit directly to `main` or `develop` — always go through a Merge Request
- One concern per branch — don't mix a feature and a bug fix in the same branch

---

## Commit message format

Every commit must follow this format or the `commit-msg` hook (and CI) will reject it:

```
<type>: <description>
<type>(<scope>): <description>
```

The description must be at least 3 characters. Use the imperative mood ("add", "fix", "remove" — not "added" or "fixes").

### Allowed types

| Type | When to use |
|---|---|
| `feature` | Adds new user-facing functionality |
| `update` | Enhances or modifies existing functionality |
| `fix` | Fixes a bug |
| `create` | Creates a new file, module, or resource (non-feature) |
| `delete` | Removes code or a feature |
| `docs` | Documentation only (no code changes) |
| `refactor` | Code restructure — no behaviour change, no bug fix |
| `test` | Adds or updates tests |
| `ci` | Changes to `.gitlab-ci.yml`, Dockerfiles, scripts |
| `chore` | Dependency bumps, config files, tooling |
| `hotfix` | Emergency production fix |
| `security` | Security-related fix or hardening |
| `revert` | Reverts a previous commit |

### Scope (optional)

Scope names the area of the codebase: `auth`, `courses`, `enrollments`, `progress`, `plans`, `import`, `users`, `web`, `infra`, `ci`.

### Examples

```
feature: add course enrollment endpoint
fix(auth): handle expired JWT tokens gracefully
update(courses): add cursor-based pagination to list endpoint
delete(legacy): remove deprecated dev-login from production build
create(progress): add user progress module scaffold
docs: update local dev setup guide
test(enrollments): add integration tests for enroll/unenroll
ci: add secret scanning stage to pipeline
chore: upgrade prisma to v6.1
hotfix(progress): fix division by zero when course has no modules
security(api): add rate limiting to auth endpoints
```

### Multi-line commits

For larger changes, add a body and optional footer:

```
fix(enrollments): prevent duplicate enrollment on race condition

Added a unique constraint to the database and a 409 guard in the
service layer. Previous code could create two enrollment rows if
two requests arrived simultaneously.

Closes #42
```

---

## Daily workflow

### Starting new work

```bash
git checkout develop
git pull --rebase origin develop          # always start from the latest develop
git checkout -b feature/your-feature-name
```

### Keeping your branch current (do this every day)

```bash
git fetch origin
git rebase origin/develop                 # prefer rebase over merge to keep history linear
# if conflicts arise, resolve them, then:
git rebase --continue
```

### Pushing your branch

```bash
git push origin feature/your-feature-name
# If you rebased after a previous push:
git push --force-with-lease               # safer than --force; fails if someone else pushed
```

The `pre-push` hook will block you if:
- You try to push directly to `main` or `develop`
- Your branch is behind `origin/develop` by any commits

### Opening a Merge Request

1. Go to GitLab → Merge Requests → New Merge Request
2. Source: your feature branch | Target: `develop` (or `main` for hotfixes)
3. Fill in the MR template — every checkbox matters
4. Assign at least one reviewer
5. Do **not** merge your own MR unless it's a solo hotfix with prior agreement

### Handling review feedback

```bash
# Make changes, then:
git add <files>
git commit -m "fix(auth): address review feedback on token expiry"
git push origin feature/your-feature-name
```

Avoid force-pushing after a reviewer has left comments — it makes the diff hard to follow.

### Merging

- Use **Squash and merge** for feature branches (keeps `develop` history clean)
- Use **Merge commit** for hotfixes into `main` (preserves context)
- Delete the source branch after merge

---

## Code rules

These rules are enforced in CI. Fix them before pushing.

1. **Organisation email only** — `git config user.email yourname@presidio.com`
2. **No raw Prisma objects in responses** — always shape the output before sending
3. **Soft deletes** — set `deletedAt = new Date()`, never `DELETE FROM` on user-facing records
4. **Ownership checks** — orchestrators can only mutate their own content (`createdBy === req.user.id`)
5. **Pagination on all list endpoints** — `?page=&limit=` (default 20, max 100); return `{ data, meta }`
6. **Consistent error shape** — `{ error: { message: string, code?: string } }`
7. **No secrets in code** — use `.env` locally, GitLab CI/CD Variables in CI
8. **No `console.log` in production code** — use structured logging (Pino or similar)

---

## Pull / sync cheat-sheet

```bash
# Sync develop with remote before starting work
git checkout develop && git pull --rebase origin develop

# Rebase your feature branch onto the latest develop
git rebase origin/develop

# Resolve a conflict during rebase
# 1. Edit the conflicting file(s)
# 2. git add <file>
# 3. git rebase --continue

# Abort a rebase if things go wrong
git rebase --abort
```

---

## CI/CD pipeline summary

| Stage | Jobs | Runs on |
|---|---|---|
| validate | commit-message, author-email, branch-name, typecheck, lint, no-conflicts | every push + every MR |
| test | api tests, web tests | changed code + protected branches |
| security | npm audit, secret scan, SAST | protected branches + MRs |
| build | docker build → push to ECR | develop, main, manual on MR |
| deploy:dev | SSH → EC2 → `docker compose up` | develop (auto) |
| deploy:prod | ECS rolling update | main (**manual gate**) |

Pipeline fails fast — fix errors at the earliest stage.

---

## GitLab branch protection settings

Configure in GitLab: **Settings → Repository → Protected Branches**

| Branch | Who can push | Who can merge | Require MR | Approvals | Pipeline must succeed |
|---|---|---|---|---|---|
| `main` | No one | Maintainers | Yes | 2 | Yes |
| `develop` | No one | Developers + | Yes | 1 | Yes |

Configure in GitLab: **Settings → Repository → Push Rules**

| Rule | Value |
|---|---|
| Commit author email regex | `@presidio\.com$` |
| Commit message regex | `^(feature\|update\|delete\|create\|fix\|docs\|refactor\|test\|ci\|chore\|hotfix\|revert\|security)(\([a-z0-9/_-]+\))?: .{3,}` |
| Reject unsigned commits | Optional (enable if GPG signing is set up) |
| No force push | `main`, `develop` |

---

## Hotfix process

A hotfix is an emergency fix for a production bug that can't wait for the normal develop → main flow.

```bash
git checkout main
git pull --rebase origin main
git checkout -b hotfix/your-fix-description

# ... make the fix ...

git commit -m "hotfix: fix critical bug description"
git push origin hotfix/your-fix-description

# Open two MRs:
#   1. hotfix/your-fix-description → main   (requires approval)
#   2. hotfix/your-fix-description → develop (keeps branches in sync)
```

After both MRs are merged, trigger the production deploy manually from GitLab.

---

## EC2 dev server — what's running

The dev EC2 instance runs the app via Docker Compose at `/opt/lms/docker-compose.yml`. Every merge to `develop` triggers a CI job that SSHes in, pulls the new image from ECR, and restarts the containers. You do not need access to the server for day-to-day development.

**URL:** `http://<DEV_EC2_HOST>` (check GitLab → Environments for the exact URL)
