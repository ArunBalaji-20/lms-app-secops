/**
 * Demo data — fills a local database with enough people and activity for the
 * app to look lived-in: extra staff, ~30 learners, two more tracks of courses,
 * enrollments with realistic progress, submissions in every review state,
 * batches (past / active / overdue / upcoming), learning plans and an audit
 * trail to match.
 *
 * Run after the base seed:  npm run db:seed && npm run db:seed:demo
 *
 * Re-runnable: users, tracks, courses, contributors and plans are upserted by
 * email / slug, and the activity pass (batches, enrollments, progress,
 * submissions, plan enrollments, audit trail) only runs once — it is skipped
 * when the demo batches already exist. To regenerate activity, reset the
 * database (npx prisma migrate reset) and seed again.
 *
 * Local / dev only — never point this at a shared database.
 */
import 'dotenv/config';
import { Prisma, PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo data with NODE_ENV=production');
  process.exit(1);
}

// ── Helpers ────────────────────────────────────────────────────────────────

// mulberry32 — tiny deterministic PRNG so re-runs pick the same things.
let rngState = 20261014;
const rand = () => {
  rngState |= 0;
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
const sample = <T>(arr: readonly T[], n: number): T[] => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(n, copy.length));
};

const NOW = new Date();
const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(NOW.getTime() - d * DAY);
const daysFromNow = (d: number) => new Date(NOW.getTime() + d * DAY);
/** Random moment between two dates, during working hours-ish. */
const between = (from: Date, to: Date) => {
  const t = from.getTime() + rand() * Math.max(0, to.getTime() - from.getTime());
  const d = new Date(t);
  d.setHours(randInt(9, 18), randInt(0, 59), randInt(0, 59));
  return d.getTime() > NOW.getTime() ? new Date(NOW.getTime() - randInt(5, 120) * 60_000) : d;
};
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// ── People ─────────────────────────────────────────────────────────────────

type UserSeed = { name: string; role: Role; joinedDaysAgo: number; active?: boolean };

const STAFF: UserSeed[] = [
  { name: 'Priya Raman',     role: 'orchestrator', joinedDaysAgo: 160 },
  { name: 'Marcus Chen',     role: 'orchestrator', joinedDaysAgo: 140 },
  { name: 'Aisha Khan',      role: 'orchestrator', joinedDaysAgo: 75 },
  { name: 'Daniel Okafor',   role: 'manager',      joinedDaysAgo: 150 },
  { name: 'Sofia Martinez',  role: 'manager',      joinedDaysAgo: 95 },
  { name: 'Rahul Iyer',      role: 'admin',        joinedDaysAgo: 170 },
];

const LEARNERS: UserSeed[] = [
  'Arjun Mehta', 'Emily Carter', 'Karthik Subramanian', 'Hannah Lee', 'Vikram Nair', 'Olivia Brooks',
  'Sanjay Kumar', 'Grace Kim', 'Rohan Desai', 'Chloe Nguyen', 'Aditya Rao', 'Megan Foster',
  'Nikhil Sharma', 'Zoe Patel', 'Ethan Walker', 'Divya Krishnan', 'Lucas Silva', 'Ananya Gupta',
  'Ryan Mitchell', 'Meera Pillai', 'Jacob Turner', 'Sneha Reddy', 'Noah Bennett', 'Kavya Menon',
  'Liam O\'Connor', 'Isha Verma', 'Samuel Adeyemi', 'Tara Joshi', 'Ben Harris', 'Lakshmi Narayan',
].map((name, i) => ({
  name,
  role: 'learner' as Role,
  joinedDaysAgo: randInt(10, 130),
  // a couple of leavers so the users page has inactive accounts
  active: i !== 7 && i !== 22,
}));

const emailFor = (name: string) =>
  `${name.toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.')}@presidio.com`;

async function seedUsers() {
  const out: Record<string, { id: string; displayName: string; role: Role; isActive: boolean; createdAt: Date }> = {};
  for (const u of [...STAFF, ...LEARNERS]) {
    const email = emailFor(u.name);
    const createdAt = daysAgo(u.joinedDaysAgo);
    const isActive = u.active ?? true;
    const lastLoginAt = isActive ? between(daysAgo(Math.min(u.joinedDaysAgo, 6)), NOW) : between(daysAgo(60), daysAgo(35));
    const user = await prisma.user.upsert({
      where: { email },
      update: { displayName: u.name, role: u.role, isActive },
      create: {
        azureOid: `demo-oid-${slugify(u.name)}`,
        email,
        displayName: u.name,
        role: u.role,
        isActive,
        lastLoginAt,
        createdAt,
      },
    });
    out[email] = user;
  }
  console.log(`  ✓ ${STAFF.length} staff + ${LEARNERS.length} learners`);
  return out;
}

// ── Extra catalog ──────────────────────────────────────────────────────────

type ItemSpec = {
  title: string;
  type: 'text' | 'article' | 'documentation' | 'youtube_embed' | 'assignment';
  minutes: number;
  url?: string;
  summary?: string;
  submit?: string; // submission instructions → makes it an assignment that needs a submission
};
type CourseSpec = {
  slug: string;
  title: string;
  description: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  hours: number;
  published: boolean;
  owner: string; // email
  tags: string[];
  modules: { title: string; description: string; items: ItemSpec[] }[];
};

const md = (title: string, summary: string) =>
  `## ${title}\n\n${summary}\n\n### What you'll do\n\n- Read through the concepts below\n- Try the examples in your own sandbox\n- Note down one question to bring to the next session\n\n> Tip: keep a running notes file for this course — it makes the final assignment much easier.`;

const TRACKS: { slug: string; title: string; description: string; owner: string; sortOrder: number; courses: CourseSpec[] }[] = [
  {
    slug: 'cloud-security',
    title: 'Cloud & Security',
    description: 'Secure-by-default cloud engineering — identity, network controls, secrets and compliance.',
    owner: 'priya.raman@presidio.com',
    sortOrder: 4,
    courses: [
      {
        slug: 'aws-iam-deep-dive',
        title: 'AWS IAM Deep Dive',
        description: 'Users, roles, policies and permission boundaries — design least-privilege access that scales.',
        difficulty: 'intermediate', hours: 5, published: true, owner: 'priya.raman@presidio.com',
        tags: ['aws', 'iam', 'security'],
        modules: [
          { title: 'IAM building blocks', description: 'Principals, policies and how AWS evaluates a request.', items: [
            { title: 'How a request is authorized', type: 'text', minutes: 15, summary: 'Walk through the policy evaluation logic: explicit deny, allow, implicit deny.' },
            { title: 'IAM policy reference', type: 'documentation', minutes: 20, url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies.html' },
            { title: 'AWS re:Inforce — IAM policy mastery', type: 'youtube_embed', minutes: 45, url: 'https://www.youtube.com/watch?v=YQsK4MtsELU' },
          ] },
          { title: 'Roles and federation', description: 'Assume-role patterns, SSO and cross-account access.', items: [
            { title: 'Cross-account roles', type: 'text', minutes: 20, summary: 'Trust policies, external IDs and the confused-deputy problem.' },
            { title: 'IAM Identity Center overview', type: 'article', minutes: 15, url: 'https://aws.amazon.com/iam/identity-center/' },
            { title: 'Lab: least-privilege deploy role', type: 'assignment', minutes: 60,
              submit: 'Write an IAM policy for a CI deploy role that can only update one ECS service and push to one ECR repo. Submit a link to the policy JSON in your GitLab repo plus a short note on what you denied and why.' },
          ] },
        ],
      },
      {
        slug: 'kubernetes-security-essentials',
        title: 'Kubernetes Security Essentials',
        description: 'RBAC, network policies, pod security and supply-chain basics for production clusters.',
        difficulty: 'advanced', hours: 7, published: true, owner: 'priya.raman@presidio.com',
        tags: ['kubernetes', 'security', 'rbac'],
        modules: [
          { title: 'Cluster access control', description: 'Who can do what inside the cluster.', items: [
            { title: 'RBAC in practice', type: 'text', minutes: 20, summary: 'Roles vs ClusterRoles, bindings, and auditing who has cluster-admin.' },
            { title: 'Kubernetes RBAC docs', type: 'documentation', minutes: 25, url: 'https://kubernetes.io/docs/reference/access-authn-authz/rbac/' },
          ] },
          { title: 'Workload hardening', description: 'Locking down what pods can do.', items: [
            { title: 'Pod Security Standards', type: 'documentation', minutes: 20, url: 'https://kubernetes.io/docs/concepts/security/pod-security-standards/' },
            { title: 'Network policies explained', type: 'youtube_embed', minutes: 30, url: 'https://www.youtube.com/watch?v=3gGpMmYeEO8' },
            { title: 'Default-deny network policy', type: 'text', minutes: 15, summary: 'Start from deny-all and open only the flows your app needs.' },
          ] },
          { title: 'Supply chain', description: 'Trusting what you run.', items: [
            { title: 'Image scanning and signing', type: 'article', minutes: 20, url: 'https://docs.sigstore.dev/' },
            { title: 'Lab: harden a namespace', type: 'assignment', minutes: 90,
              submit: 'Take the sample app namespace, apply restricted Pod Security, a default-deny NetworkPolicy and a scoped RBAC role for the app team. Submit your manifests repo link and a screenshot of kubectl auth can-i output.' },
          ] },
        ],
      },
      {
        slug: 'secrets-management-vault',
        title: 'Secrets Management with Vault',
        description: 'Stop committing credentials — dynamic secrets, leasing and app integration with HashiCorp Vault.',
        difficulty: 'intermediate', hours: 4, published: true, owner: 'marcus.chen@presidio.com',
        tags: ['vault', 'secrets', 'security'],
        modules: [
          { title: 'Vault fundamentals', description: 'Seal, auth methods and secret engines.', items: [
            { title: 'Why static secrets fail', type: 'text', minutes: 10, summary: 'Rotation, blast radius and audit — the case for dynamic credentials.' },
            { title: 'Vault getting started', type: 'documentation', minutes: 30, url: 'https://developer.hashicorp.com/vault/tutorials/getting-started' },
            { title: 'Dynamic database credentials', type: 'youtube_embed', minutes: 25, url: 'https://www.youtube.com/watch?v=VYfl-DpZ5wM' },
          ] },
          { title: 'Integrating apps', description: 'Getting secrets into workloads safely.', items: [
            { title: 'Vault Agent and the CSI driver', type: 'article', minutes: 20, url: 'https://developer.hashicorp.com/vault/docs/platform/k8s' },
            { title: 'Lab: rotate a DB password', type: 'assignment', minutes: 45,
              submit: 'Configure the database secrets engine for a Postgres instance and show an app reading a short-lived credential. Submit a link to your config repo or paste the key commands and output.' },
          ] },
        ],
      },
      {
        slug: 'compliance-as-code',
        title: 'Compliance as Code',
        description: 'Policy-as-code with OPA and automated evidence collection for audits.',
        difficulty: 'advanced', hours: 5, published: false, owner: 'priya.raman@presidio.com',
        tags: ['opa', 'compliance'],
        modules: [
          { title: 'Policy as code', description: 'Writing and testing Rego policies.', items: [
            { title: 'OPA introduction', type: 'documentation', minutes: 25, url: 'https://www.openpolicyagent.org/docs/latest/' },
            { title: 'Gatekeeper for Kubernetes', type: 'text', minutes: 20, summary: 'Admission control with ConstraintTemplates.' },
          ] },
        ],
      },
    ],
  },
  {
    slug: 'data-analytics',
    title: 'Data & Analytics',
    description: 'SQL, pipelines and dashboards — turning raw data into decisions.',
    owner: 'marcus.chen@presidio.com',
    sortOrder: 5,
    courses: [
      {
        slug: 'sql-for-engineers',
        title: 'SQL for Engineers',
        description: 'Joins, window functions and query plans — the SQL every backend engineer should know.',
        difficulty: 'beginner', hours: 4, published: true, owner: 'marcus.chen@presidio.com',
        tags: ['sql', 'postgres', 'data'],
        modules: [
          { title: 'Querying well', description: 'Beyond SELECT *.', items: [
            { title: 'Joins without the confusion', type: 'text', minutes: 15, summary: 'Inner, left, anti-joins and when each one is the right tool.' },
            { title: 'Window functions', type: 'documentation', minutes: 20, url: 'https://www.postgresql.org/docs/current/tutorial-window.html' },
            { title: 'SQL window functions in 20 minutes', type: 'youtube_embed', minutes: 20, url: 'https://www.youtube.com/watch?v=Ww71knvhQ-s' },
          ] },
          { title: 'Performance', description: 'Reading plans and indexing.', items: [
            { title: 'Reading EXPLAIN ANALYZE', type: 'article', minutes: 20, url: 'https://www.postgresql.org/docs/current/using-explain.html' },
            { title: 'Indexing strategies', type: 'text', minutes: 15, summary: 'B-tree vs GIN, composite index ordering and partial indexes.' },
            { title: 'Lab: speed up a slow report', type: 'assignment', minutes: 45,
              submit: 'Given the sample orders schema, rewrite the monthly revenue report query so it runs under 200ms. Paste the before/after EXPLAIN ANALYZE output and the index you added.' },
          ] },
        ],
      },
      {
        slug: 'data-pipelines-airflow',
        title: 'Data Pipelines with Airflow',
        description: 'Build, schedule and monitor reliable batch pipelines with Apache Airflow.',
        difficulty: 'intermediate', hours: 6, published: true, owner: 'marcus.chen@presidio.com',
        tags: ['airflow', 'etl', 'data'],
        modules: [
          { title: 'Airflow basics', description: 'DAGs, operators and the scheduler.', items: [
            { title: 'Your first DAG', type: 'documentation', minutes: 30, url: 'https://airflow.apache.org/docs/apache-airflow/stable/tutorial/fundamentals.html' },
            { title: 'Idempotent tasks', type: 'text', minutes: 15, summary: 'Why every task should be safe to re-run, and how to make it so.' },
          ] },
          { title: 'Production pipelines', description: 'Retries, SLAs and observability.', items: [
            { title: 'Airflow best practices', type: 'article', minutes: 20, url: 'https://airflow.apache.org/docs/apache-airflow/stable/best-practices.html' },
            { title: 'Monitoring DAG runs', type: 'youtube_embed', minutes: 25, url: 'https://www.youtube.com/watch?v=K9AnJ9_ZAXE' },
            { title: 'Lab: daily ingest pipeline', type: 'assignment', minutes: 90,
              submit: 'Build a DAG that pulls a daily CSV from S3, validates it and loads it into Postgres with retries and an SLA. Submit your repo link.' },
          ] },
        ],
      },
      {
        slug: 'dashboards-that-matter',
        title: 'Dashboards that Matter',
        description: 'Designing metrics and dashboards people actually use — from KPIs to layout.',
        difficulty: 'beginner', hours: 3, published: true, owner: 'aisha.khan@presidio.com',
        tags: ['dashboards', 'metrics'],
        modules: [
          { title: 'Choosing metrics', description: 'Leading vs lagging indicators.', items: [
            { title: 'From questions to metrics', type: 'text', minutes: 15, summary: 'Start from the decision the dashboard supports, not the data you have.' },
            { title: 'Google SRE — monitoring distributed systems', type: 'article', minutes: 25, url: 'https://sre.google/sre-book/monitoring-distributed-systems/' },
          ] },
          { title: 'Designing the dashboard', description: 'Layout, chart choice and colour.', items: [
            { title: 'Chart selection guide', type: 'text', minutes: 15, summary: 'Bars for comparison, lines for trends, and when a single number is enough.' },
            { title: 'Lab: redesign a team dashboard', type: 'assignment', minutes: 40,
              submit: 'Pick a dashboard your team uses, list three problems with it and share a mock-up of your redesign (link to the image or doc).' },
          ] },
        ],
      },
    ],
  },
];

async function createCourseContent(courseId: string, spec: CourseSpec) {
  for (const [mIdx, m] of spec.modules.entries()) {
    const mod = await prisma.module.create({
      data: { courseId, title: m.title, description: m.description, sortOrder: mIdx },
    });
    for (const [iIdx, it] of m.items.entries()) {
      const isAssignment = !!it.submit;
      await prisma.contentItem.create({
        data: {
          moduleId: mod.id,
          title: it.title,
          contentType: it.type,
          url: it.url ?? null,
          durationMinutes: it.minutes,
          sortOrder: iIdx,
          isRequired: true,
          summary: it.summary ?? (isAssignment ? 'Hands-on lab — submit your work for review.' : null),
          body: it.type === 'text' ? md(it.title, it.summary ?? '') : isAssignment ? `## ${it.title}\n\n${it.submit}` : null,
          requiresSubmission: isAssignment,
          allowedSubmissionTypes: isAssignment ? ['link', 'text'] : [],
          submissionInstructions: it.submit ?? null,
          resources: it.url
            ? undefined
            : {
                create: [
                  { resourceType: 'article', title: `Further reading: ${it.title}`, url: 'https://learn.microsoft.com/training/', sourceLabel: 'Microsoft Learn', sortOrder: 0 },
                ],
              },
        },
      });
    }
  }
}

async function seedCatalog(users: Awaited<ReturnType<typeof seedUsers>>) {
  const audit: Prisma.AuditLogCreateManyInput[] = [];
  let created = 0;
  for (const t of TRACKS) {
    const owner = users[t.owner];
    const track = await prisma.track.upsert({
      where: { slug: t.slug },
      update: { title: t.title, description: t.description, isPublished: true },
      create: { slug: t.slug, title: t.title, description: t.description, isPublished: true, sortOrder: t.sortOrder, createdBy: owner.id, createdAt: daysAgo(120) },
    });

    for (const c of t.courses) {
      if (await prisma.course.findUnique({ where: { slug: c.slug } })) continue;
      const courseOwner = users[c.owner];
      const createdAt = daysAgo(randInt(70, 115));
      const course = await prisma.course.create({
        data: {
          slug: c.slug,
          title: c.title,
          description: c.description,
          difficulty: c.difficulty,
          estimatedHours: c.hours,
          isPublished: c.published,
          trackId: track.id,
          createdBy: courseOwner.id,
          createdAt,
          tags: { create: c.tags.map((tag) => ({ tag })) },
        },
      });
      await createCourseContent(course.id, c);
      created++;
      audit.push({ actorId: courseOwner.id, action: 'course.create', entityType: 'Course', entityId: course.id, metadata: { title: c.title, slug: c.slug }, createdAt });
      if (c.published) {
        audit.push({ actorId: courseOwner.id, action: 'course.publish', entityType: 'Course', entityId: course.id, metadata: { title: c.title, slug: c.slug }, createdAt: new Date(createdAt.getTime() + randInt(2, 9) * DAY) });
      }
    }
  }
  if (audit.length) await prisma.auditLog.createMany({ data: audit });
  console.log(`  ✓ ${TRACKS.length} tracks, ${created} new courses`);
}

/** Give the newer orchestrators a stake in existing courses so contributor views have data. */
async function seedContributors(users: Awaited<ReturnType<typeof seedUsers>>) {
  const pairs: [string, string][] = [
    ['genai-foundations', 'aisha.khan@presidio.com'],
    ['ai-agents-fundamentals', 'aisha.khan@presidio.com'],
    ['intro-to-kubernetes', 'priya.raman@presidio.com'],
    ['ansible-automation', 'marcus.chen@presidio.com'],
    ['openshift-fundamentals', 'priya.raman@presidio.com'],
    ['sql-for-engineers', 'aisha.khan@presidio.com'],
    ['kubernetes-security-essentials', 'orchestrator@presidio.com'],
  ];
  let n = 0;
  for (const [slug, email] of pairs) {
    const course = await prisma.course.findUnique({ where: { slug }, select: { id: true, createdBy: true } });
    const user = users[email] ?? (await prisma.user.findUnique({ where: { email } }));
    if (!course || !user || course.createdBy === user.id) continue;
    await prisma.courseContributor.upsert({
      where: { courseId_userId: { courseId: course.id, userId: user.id } },
      create: { courseId: course.id, userId: user.id, addedAt: daysAgo(randInt(20, 60)) },
      update: {},
    });
    n++;
  }
  console.log(`  ✓ ${n} course contributors`);
}

// ── Activity ───────────────────────────────────────────────────────────────

type CourseInfo = {
  id: string;
  slug: string;
  title: string;
  createdBy: string;
  items: { id: string; title: string; durationMinutes: number | null; requiresSubmission: boolean; allowedSubmissionTypes: string[] }[];
};

async function loadPublishedCourses(): Promise<CourseInfo[]> {
  const courses = await prisma.course.findMany({
    where: { isPublished: true, deletedAt: null, trackId: { not: null } },
    select: {
      id: true, slug: true, title: true, createdBy: true,
      modules: {
        where: { deletedAt: null },
        orderBy: { sortOrder: 'asc' },
        select: {
          contentItems: {
            where: { deletedAt: null, isRequired: true },
            orderBy: { sortOrder: 'asc' },
            select: { id: true, title: true, durationMinutes: true, requiresSubmission: true, allowedSubmissionTypes: true },
          },
        },
      },
    },
  });
  return courses
    .map((c) => ({
      id: c.id, slug: c.slug, title: c.title, createdBy: c.createdBy,
      items: c.modules.flatMap((m) =>
        m.contentItems.map((i) => ({
          ...i,
          allowedSubmissionTypes: Array.isArray(i.allowedSubmissionTypes) ? (i.allowedSubmissionTypes as string[]) : [],
        })),
      ),
    }))
    // empty shells (no content) aren't worth enrolling people in
    .filter((c) => c.items.length > 0 && c.slug !== 'test');
}

const BATCHES = [
  { name: 'Q4 2026 New Hire Cohort', description: 'Onboarding cohort for engineers who joined in September and October.', start: -21, end: 42, owner: 'orchestrator@presidio.com', courses: ['intro-to-kubernetes', 'ci-cd-with-gitlab', 'sql-for-engineers', 'genai-foundations'], members: 10 },
  { name: 'Platform Engineering Bootcamp — Aug', description: 'Six-week intensive on automation and container platforms.', start: -75, end: -30, owner: 'priya.raman@presidio.com', courses: ['ansible-automation', 'vks-fundamentals', 'openshift-fundamentals'], members: 8 },
  { name: 'AI Champions Pilot', description: 'Volunteers piloting the AI curriculum before company-wide rollout.', start: -45, end: -4, owner: 'aisha.khan@presidio.com', courses: ['genai-foundations', 'ai-agents-fundamentals'], members: 7 },
  { name: 'Security Guild — Fall', description: 'Cross-team security upskilling for the platform and app teams.', start: -14, end: 35, owner: 'daniel.okafor@presidio.com', courses: ['aws-iam-deep-dive', 'kubernetes-security-essentials', 'secrets-management-vault'], members: 9 },
  { name: 'Data Team Upskill', description: 'SQL and pipeline fundamentals for analysts moving into engineering.', start: -30, end: 20, owner: 'marcus.chen@presidio.com', courses: ['sql-for-engineers', 'data-pipelines-airflow', 'dashboards-that-matter'], members: 6 },
  { name: 'Jan 2027 Cloud Cohort', description: 'Next intake — enrollment opens in December.', start: 80, end: 130, owner: 'sofia.martinez@presidio.com', courses: ['terraform-essentials', 'aws-iam-deep-dive'], members: 5 },
];

const PLANS = [
  { slug: 'ai-practitioner-path', title: 'AI Practitioner Path', description: 'From LLM basics to shipping an agent — the recommended route for every engineer.', owner: 'aisha.khan@presidio.com', courses: ['genai-foundations', 'ai-agents-fundamentals', 'dashboards-that-matter'] },
  { slug: 'platform-engineer-path', title: 'Platform Engineer Path', description: 'Automation, Kubernetes and OpenShift for the platform team.', owner: 'orchestrator@presidio.com', courses: ['intro-to-kubernetes', 'ansible-automation', 'vks-fundamentals', 'openshift-fundamentals'] },
  { slug: 'cloud-security-essentials-path', title: 'Cloud Security Essentials', description: 'Identity, secrets and cluster hardening — required for on-call engineers.', owner: 'priya.raman@presidio.com', courses: ['aws-iam-deep-dive', 'secrets-management-vault', 'kubernetes-security-essentials'] },
  { slug: 'data-foundations-path', title: 'Data Foundations', description: 'Core data skills for analysts and backend engineers.', owner: 'marcus.chen@presidio.com', courses: ['sql-for-engineers', 'data-pipelines-airflow'] },
];

const LINK_SUBMISSIONS = [
  'https://gitlab.presidio.com/sandbox/{u}/lab-{c}',
  'https://gitlab.presidio.com/sandbox/{u}/{c}-assignment',
  'https://docs.google.com/document/d/demo-{u}-{c}/edit',
];
const TEXT_SUBMISSIONS = [
  'Completed the lab. Main change was scoping permissions down to the single resource we need; I documented the trade-offs in the README.',
  'Attached my notes below. I hit an issue with the default config and fixed it by setting the timeout explicitly — happy to walk through it.',
  'Done — before/after numbers are in the repo. Biggest win came from the composite index; the rewrite alone only gave ~20%.',
  'Implemented everything except the stretch goal. Would like feedback on whether my retry strategy is reasonable.',
];
const REVIEW_NOTES = {
  approved: ['Nice work — clean and well explained.', 'Great job, exactly what we were looking for.', 'Approved. Good call on the defaults.', 'Solid submission, thanks for the write-up.'],
  rejected: ['Close, but the policy is still too broad — please scope it to the single resource and resubmit.', 'Missing the screenshot/output we asked for. Please add it and resubmit.', 'The pipeline isn\'t idempotent yet — re-running duplicates rows. Please fix and resubmit.'],
};

async function seedActivity(users: Awaited<ReturnType<typeof seedUsers>>) {
  if (await prisma.batch.findFirst({ where: { name: { in: BATCHES.map((b) => b.name) } } })) {
    console.log('  ↳ activity already seeded — skipped (reset the database to regenerate)');
    return;
  }
  const courses = await loadPublishedCourses();
  const bySlug = new Map(courses.map((c) => [c.slug, c]));

  const learnerEmails = [...LEARNERS.map((l) => emailFor(l.name)), 'learner@presidio.com'];
  const learnerRows = await prisma.user.findMany({ where: { email: { in: learnerEmails } } });
  const learners = learnerRows.filter((u) => u.role === 'learner');
  const activeLearners = learners.filter((u) => u.isActive);
  const reviewers = await prisma.user.findMany({ where: { role: { in: ['orchestrator', 'admin'] }, isActive: true } });
  const staffByEmail = { ...users, ...Object.fromEntries((await prisma.user.findMany({ where: { email: { in: ['orchestrator@presidio.com', 'admin@presidio.com', 'manager@presidio.com'] } } })).map((u) => [u.email, u])) };

  const audit: Prisma.AuditLogCreateManyInput[] = [];

  // Batches first — members get enrolled in their batch's courses below.
  const plannedEnrollments = new Map<string, { userId: string; courseId: string; from: Date }>();
  const plan = (userId: string, courseId: string, from: Date) => {
    const key = `${userId}:${courseId}`;
    if (!plannedEnrollments.has(key)) plannedEnrollments.set(key, { userId, courseId, from });
  };

  let batchCount = 0;
  for (const b of BATCHES) {
    const owner = staffByEmail[b.owner];
    const start = b.start < 0 ? daysAgo(-b.start) : daysFromNow(b.start);
    const end = b.end < 0 ? daysAgo(-b.end) : daysFromNow(b.end);
    const createdAt = new Date(Math.min(start.getTime(), NOW.getTime()) - randInt(5, 15) * DAY);
    let batch = await prisma.batch.findFirst({ where: { name: b.name } });
    const members = sample(b.start > 0 ? learners.filter((l) => l.isActive) : learners, b.members);
    const batchCourses = b.courses.map((s) => bySlug.get(s)).filter((c): c is CourseInfo => !!c);
    if (!batch) {
      batch = await prisma.batch.create({
        data: {
          name: b.name, description: b.description, startDate: start, endDate: end, createdBy: owner.id, createdAt,
          members: { create: members.map((m) => ({ userId: m.id, addedAt: createdAt })) },
          courses: { create: batchCourses.map((c) => ({ courseId: c.id, addedAt: createdAt })) },
        },
      });
      batchCount++;
      audit.push({ actorId: owner.id, action: 'batch.create', entityType: 'Batch', entityId: batch.id, metadata: { title: b.name }, createdAt });
      audit.push({ actorId: owner.id, action: 'batch.members_add', entityType: 'Batch', entityId: batch.id, metadata: { title: b.name, userIds: members.map((m) => m.id), count: members.length }, createdAt: new Date(createdAt.getTime() + 3_600_000) });
      audit.push({ actorId: owner.id, action: 'batch.courses_add', entityType: 'Batch', entityId: batch.id, metadata: { title: b.name, count: batchCourses.length }, createdAt: new Date(createdAt.getTime() + 7_200_000) });
    }
    // Upcoming cohorts haven't started, so no enrollments yet.
    if (b.start < 0) {
      const enrolledMembers = await prisma.batchMember.findMany({ where: { batchId: batch.id }, select: { userId: true } });
      for (const m of enrolledMembers) for (const c of batchCourses) plan(m.userId, c.id, start);
    }
  }

  // Self-directed enrollments on top of batches.
  for (const l of learners) {
    const joined = l.createdAt;
    for (const c of sample(courses, randInt(l.isActive ? 2 : 1, l.isActive ? 5 : 2))) {
      plan(l.id, c.id, new Date(Math.max(joined.getTime(), daysAgo(90).getTime())));
    }
  }
  // The original demo learner should have a full-looking dashboard.
  const demoLearner = learners.find((l) => l.email === 'learner@presidio.com');
  if (demoLearner) for (const s of ['genai-foundations', 'intro-to-kubernetes', 'sql-for-engineers', 'aws-iam-deep-dive', 'ansible-automation']) {
    const c = bySlug.get(s);
    if (c) plan(demoLearner.id, c.id, daysAgo(40));
  }

  const existing = new Set(
    (await prisma.enrollment.findMany({ select: { userId: true, courseId: true } })).map((e) => `${e.userId}:${e.courseId}`),
  );
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const userById = new Map(learners.map((u) => [u.id, u]));

  const enrollments: Prisma.EnrollmentCreateManyInput[] = [];
  const progress: Prisma.UserProgressCreateManyInput[] = [];
  const submissions: Prisma.SubmissionCreateManyInput[] = [];
  const pendingSubmissionAudit: { userId: string; title: string; type: string; at: Date; status: string; reviewerId: string | null; reviewedAt: Date | null; key: string }[] = [];

  for (const [key, e] of plannedEnrollments) {
    if (existing.has(key)) continue;
    const course = courseById.get(e.courseId)!;
    const user = userById.get(e.userId)!;
    const enrolledAt = between(e.from, user.isActive ? daysAgo(1) : daysAgo(36));
    const ceiling = user.isActive ? NOW : daysAgo(35);

    // How far along: some finished, most in progress, some not started.
    const roll = rand();
    const fraction = roll < 0.28 ? 1 : roll < 0.82 ? 0.15 + rand() * 0.75 : 0;
    const done = Math.round(course.items.length * fraction);
    let cursor = enrolledAt;
    for (const item of course.items.slice(0, done)) {
      cursor = between(new Date(cursor.getTime() + 600_000), new Date(Math.min(ceiling.getTime(), cursor.getTime() + randInt(1, 6) * DAY)));
      progress.push({
        userId: user.id,
        contentItemId: item.id,
        completedAt: cursor,
        timeSpentSec: Math.round((item.durationMinutes ?? randInt(10, 30)) * 60 * (0.6 + rand() * 0.9)),
      });
      if (item.requiresSubmission) {
        const s = rand();
        const status = s < 0.62 ? 'approved' : s < 0.8 ? 'rejected' : 'submitted';
        const types = item.allowedSubmissionTypes.filter((t) => t !== 'file_upload');
        const type = types.length ? pick(types) : 'link';
        const handle = user.email.split('@')[0];
        const reviewer = status === 'submitted' ? null : reviewers.find((r) => r.id === course.createdBy) ?? pick(reviewers);
        const reviewedAt = reviewer ? new Date(Math.min(NOW.getTime() - 3_600_000, cursor.getTime() + randInt(4, 72) * 3_600_000)) : null;
        submissions.push({
          userId: user.id,
          contentItemId: item.id,
          submissionType: type,
          linkUrl: type === 'link' ? pick(LINK_SUBMISSIONS).replace('{u}', handle).replace('{c}', course.slug) : null,
          gitlabUrl: type === 'gitlab_url' ? `https://gitlab.presidio.com/sandbox/${handle}/${course.slug}` : null,
          textContent: type === 'text' ? pick(TEXT_SUBMISSIONS) : null,
          status,
          reviewerId: reviewer?.id ?? null,
          reviewerNotes: status === 'approved' ? pick(REVIEW_NOTES.approved) : status === 'rejected' ? pick(REVIEW_NOTES.rejected) : null,
          reviewedAt,
          submittedAt: cursor,
        });
        pendingSubmissionAudit.push({ userId: user.id, title: item.title, type, at: cursor, status, reviewerId: reviewer?.id ?? null, reviewedAt, key: `${user.id}:${item.id}` });
      }
    }
    const completedAt = done === course.items.length && done > 0 ? cursor : null;
    enrollments.push({ userId: user.id, courseId: course.id, enrolledAt, completedAt });
    audit.push({
      actorId: user.id, action: 'enrollment.create', entityType: 'Enrollment', entityId: null,
      metadata: { user: user.displayName, userId: user.id, course: course.title, courseId: course.id }, createdAt: enrolledAt,
    });
  }

  await prisma.enrollment.createMany({ data: enrollments, skipDuplicates: true });
  await prisma.userProgress.createMany({ data: progress, skipDuplicates: true });
  await prisma.submission.createMany({ data: submissions, skipDuplicates: true });

  // Link the submission audit rows to the real submission ids.
  if (pendingSubmissionAudit.length) {
    const rows = await prisma.submission.findMany({
      where: { userId: { in: [...new Set(pendingSubmissionAudit.map((s) => s.userId))] } },
      select: { id: true, userId: true, contentItemId: true },
    });
    const idByKey = new Map(rows.map((r) => [`${r.userId}:${r.contentItemId}`, r.id]));
    for (const s of pendingSubmissionAudit) {
      const id = idByKey.get(s.key) ?? null;
      audit.push({ actorId: s.userId, action: 'submission.create', entityType: 'Submission', entityId: id, metadata: { title: s.title, submissionType: s.type }, createdAt: s.at });
      if (s.reviewerId && s.reviewedAt) {
        audit.push({ actorId: s.reviewerId, action: 'submission.review', entityType: 'Submission', entityId: id, metadata: { title: s.title, userId: s.userId, from: 'submitted', to: s.status }, createdAt: s.reviewedAt });
      }
    }
  }

  // Learning plans, with enrollments for learners already doing those courses.
  let planCount = 0;
  let planEnrollCount = 0;
  const enrolledNow = await prisma.enrollment.findMany({ select: { userId: true, courseId: true, enrolledAt: true, completedAt: true } });
  for (const p of PLANS) {
    const owner = staffByEmail[p.owner];
    const planCourses = p.courses.map((s) => bySlug.get(s)).filter((c): c is CourseInfo => !!c);
    const createdAt = daysAgo(randInt(50, 80));
    const isNew = !(await prisma.learningPlan.findUnique({ where: { slug: p.slug }, select: { id: true } }));
    const lp = await prisma.learningPlan.upsert({
      where: { slug: p.slug },
      update: {},
      create: {
        slug: p.slug, title: p.title, description: p.description, isPublished: true, createdBy: owner.id, createdAt,
        items: { create: planCourses.map((c, i) => ({ courseId: c.id, sortOrder: i, isRequired: i < planCourses.length - (planCourses.length > 2 ? 1 : 0) })) },
      },
    });
    if (isNew) {
      planCount++;
      audit.push({ actorId: owner.id, action: 'learning_plan.create', entityType: 'LearningPlan', entityId: lp.id, metadata: { title: p.title, slug: p.slug }, createdAt });
    }
    const courseIds = new Set(planCourses.map((c) => c.id));
    const perUser = new Map<string, typeof enrolledNow>();
    for (const e of enrolledNow) if (courseIds.has(e.courseId)) perUser.set(e.userId, [...(perUser.get(e.userId) ?? []), e]);
    const rows: Prisma.LearningPlanEnrollmentCreateManyInput[] = [];
    for (const [userId, es] of perUser) {
      if (!userById.has(userId) || es.length < 1 || rand() > 0.7) continue;
      const allDone = es.length === courseIds.size && es.every((e) => e.completedAt);
      rows.push({
        userId, learningPlanId: lp.id,
        enrolledAt: new Date(Math.min(...es.map((e) => e.enrolledAt.getTime()))),
        completedAt: allDone ? new Date(Math.max(...es.map((e) => e.completedAt!.getTime()))) : null,
      });
    }
    const res = await prisma.learningPlanEnrollment.createMany({ data: rows, skipDuplicates: true });
    planEnrollCount += res.count;
  }

  // Logins: a steady trickle over the last month so activity feeds aren't empty.
  const newUserIds = new Set(enrollments.map((e) => e.userId));
  for (const u of [...activeLearners.filter((l) => newUserIds.has(l.id)), ...reviewers]) {
    for (let i = 0; i < randInt(2, 8); i++) {
      audit.push({ actorId: u.id, action: 'user.login', entityType: 'User', entityId: u.id, metadata: { user: u.displayName, method: 'sso' }, createdAt: between(daysAgo(30), NOW) });
    }
  }

  if (audit.length) await prisma.auditLog.createMany({ data: audit });

  console.log(`  ✓ ${batchCount} new batches`);
  console.log(`  ✓ ${enrollments.length} enrollments (${enrollments.filter((e) => e.completedAt).length} completed)`);
  console.log(`  ✓ ${progress.length} completed topics`);
  console.log(`  ✓ ${submissions.length} submissions (${submissions.filter((s) => s.status === 'submitted').length} awaiting review)`);
  console.log(`  ✓ ${planCount} new learning plans, ${planEnrollCount} plan enrollments`);
  console.log(`  ✓ ${audit.length} audit log entries`);
}

async function main() {
  console.log('Seeding demo data…\n');
  const users = await seedUsers();
  await seedCatalog(users);
  await seedContributors(users);
  await seedActivity(users);
  console.log('\n✅ Demo data ready. Sign in with any seeded email, e.g. priya.raman@presidio.com (orchestrator) or arjun.mehta@presidio.com (learner).');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
