## What does this MR do?

<!-- One paragraph. What changed and why. Link the issue/ticket if there is one. -->

Closes #

---

## Type of change

- [ ] `feature` — new functionality
- [ ] `update` — enhancement to existing functionality
- [ ] `fix` — bug fix
- [ ] `delete` — removal of code or feature
- [ ] `refactor` — code restructure (no behaviour change)
- [ ] `docs` — documentation only
- [ ] `ci` — pipeline / infra change

---

## Pre-merge checklist

### Code quality
- [ ] My branch is rebased on the latest `develop` (no merge conflicts)
- [ ] TypeScript compiles with no errors (`npx tsc --noEmit`)
- [ ] Lint passes (`npm run lint`)
- [ ] No `console.log` / debug code left in
- [ ] No secrets, API keys, or passwords committed

### API changes (if applicable)
- [ ] New endpoints have Zod validation on request body / params / query
- [ ] New endpoints are protected by `authenticate` + `requireRole` middleware
- [ ] List endpoints support pagination (`?page=&limit=`, max 100)
- [ ] Responses are shaped — raw Prisma objects are not returned
- [ ] Errors return `{ error: { message, code? } }` shape
- [ ] Soft-delete used instead of hard-delete where applicable

### Database changes (if applicable)
- [ ] Prisma migration generated (`npx prisma migrate dev --name <name>`)
- [ ] Migration reviewed — no destructive changes without team sign-off
- [ ] `schema.prisma` updated and `prisma generate` run

### Tests
- [ ] New logic is covered by tests
- [ ] Existing tests still pass

### Docs
- [ ] CONTRIBUTING.md or inline comments updated if behaviour changed

---

## Screenshots / recordings (UI changes only)

<!-- Drag and drop screenshots or a screen recording here -->

---

## Reviewer notes

<!-- Anything tricky the reviewer should know? Edge cases? Intentional trade-offs? -->
