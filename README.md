# LMS

Learning portal: courses, tracks, batches, learning plans and submissions.

```
apps/web/        Next.js frontend
apps/api/api/    Express + Prisma API (schema and migrations in prisma/)
.gitlab-ci.yml   CI/CD for the whole repo
compose.yaml     local stack
```

## Running locally

Needs Docker and Node 20.

Whole stack in Docker:

```sh
docker compose up --build
```

Web is on http://localhost:3000, API on http://localhost:4000. Migrations run
automatically. To load data:

```sh
docker compose run --rm migrate npm run db:seed
docker compose run --rm migrate npm run db:seed:demo   # optional, lots of sample data
```

If a port is taken, set `DB_PORT`, `API_PORT` or `WEB_PORT` in a root `.env`.

Or run the apps on your machine and only Postgres in Docker:

```sh
docker compose up -d db

cd apps/api/api
cp .env.example .env
npm install
npx prisma migrate deploy
npm run db:seed
npm run dev

# another terminal
cd apps/web
npm install
npm run dev
```

There are no passwords locally. Sign in with a seeded email, e.g.
`admin@presidio.com` or `learner@presidio.com`.

## Branches and deploys

Work on a `feature/*` branch and open an MR into `dev`. The MR pipeline only
runs checks for the app you touched (lint for web, typecheck for api,
migrations for prisma changes).

Merging into `dev` builds the changed images, pushes them to ECR and rolls
them out to ECS. API deploys run migrations first.

Dev: http://lms-dev-779908860.us-east-1.elb.amazonaws.com

### Releasing to prod

1. Open an MR from `dev` into `main`. The project merges by fast-forward, so
   `main` becomes exactly the commits dev has.
2. In the `main` pipeline, start **promote:prod** (an approver must approve
   it). It builds nothing: it takes the image digests the dev services are
   running, checks their commits are on `main`, runs migrations in prod, then
   rolls out the API and web. The job log lists the commit and digest of each
   image.

Prod keeps its own configuration (production mode, its own SSO client, its own
database); only the images move. Each promoted image is tagged `prod` in ECR.

To roll prod back, point the service at an earlier revision (each one is pinned
to a digest):

```sh
aws ecs update-service --cluster lms-prod --service lms-prod-api --task-definition lms-prod-api:<n>
```

Database migrations aren't rolled back, so keep them backwards compatible:
add first, remove in a later release.

Prod setup and the first admin user: lms-infra README.

### How CI signs in to AWS

No AWS keys are stored in GitLab, and the runner's instance role isn't used.
Jobs that touch AWS (`build:*`, `deploy:*`, `promote:prod`) get a signed
GitLab ID token (`id_tokens`, audience `sts.amazonaws.com`) and the AWS CLI
exchanges it for ~1 hour credentials of an IAM role:

| Role          | Trusted for (token `sub`)                                  | Can                                                      |
|---------------|------------------------------------------------------------|----------------------------------------------------------|
| `lms-ci-dev`  | `project_path:lms-portal1/lms:ref_type:branch:ref:dev`     | push to ECR, deploy cluster `lms-dev`                    |
| `lms-ci-prod` | `project_path:lms-portal1/lms:ref_type:branch:ref:main`    | read ECR and tag `prod`, read `lms-dev`, deploy `lms-prod` |

Merge request jobs get no token and no AWS access. The role's trust policy,
not the YAML, decides: a job on another branch can't assume either role.

Setup (once per AWS account): an IAM identity provider for
`https://gitlab.presidio.com` with audience `sts.amazonaws.com`, the two roles
above, and the CI/CD variable `AWS_ACCOUNT_ID`. Each job logs the role it got
(`aws sts get-caller-identity`); a trust-policy mismatch fails there with
`AccessDenied` / `InvalidIdentityToken`.

AWS infrastructure (VPC, ALB, ECS, ECR, IAM) lives in its own repo,
[lms-portal1/lms-infra](https://gitlab.presidio.com/lms-portal1/lms-infra),
with its own pipeline (on the same `lms` runner). Its `docs/ARCHITECTURE.md`
covers the setup.
