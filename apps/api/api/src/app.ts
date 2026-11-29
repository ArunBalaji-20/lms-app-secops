import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { authenticate } from './middleware/auth.js';
import authRouter from './modules/auth/auth.router.js';
import { browserSsoEnabled } from './modules/auth/sso.router.js';
import usersRouter from './modules/users/users.router.js';
import tracksRouter from './modules/tracks/tracks.router.js';
import coursesRouter from './modules/courses/courses.router.js';
import modulesRouter from './modules/modules/modules.router.js';
import enrollmentsRouter, { courseEnrollRouter } from './modules/enrollments/enrollments.router.js';
import progressRouter, { contentItemProgressRouter } from './modules/progress/progress.router.js';
import importRouter from './modules/import/import.router.js';
import contentItemsRouter from './modules/content-items/content_items.router.js';
import contributorsRouter from './modules/contributors/contributors.router.js';
import submissionsRouter from './modules/submissions/submissions.router.js';
import topicResourcesRouter from './modules/topic-resources/topic_resources.router.js';
import learningPlansRouter, {
  learningPlanItemsRouter,
  planEnrollRouter,
  learningPlanEnrollmentsRouter,
} from './modules/learning-plans/learning_plans.router.js';
import auditLogRouter from './modules/audit-logs/auditlog.router.js';
import batchesRouter from './modules/batches/batches.router.js';
import { swaggerSpec } from './lib/swagger.js';

const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.FRONTEND_URL ?? 'http://localhost:3000' }));
app.use(morgan('dev'));
app.use(express.json());

// API docs (dev only)
if (process.env.NODE_ENV !== 'production') {
  app.get('/api/docs.json', (req, res) => {
    const serverUrl = `${req.protocol}://${req.get('host')}`;
    res.json({ ...swaggerSpec, servers: [{ url: serverUrl, description: 'Current server' }] });
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(undefined, {
    swaggerUrl: '/api/docs.json',
  }));
}

// Public
app.get('/api/health', (_req, res) => res.json({ status: 'ok', version: process.env.BUILD_SHA ?? 'unknown' }));

// What the web UI may offer. Same conditions as the routes themselves
// (dev-login, dev-accounts and the docs are off in production), so the UI
// never shows something the API would refuse.
app.get('/api/config', (_req, res) => {
  const dev = process.env.NODE_ENV !== 'production';
  res.json({
    devLogin: dev,
    sso: Boolean(process.env.OIDC_ISSUER),
    // Browser flow: what MSAL.js needs. The authority is the issuer without /v2.0.
    ssoBrowser: browserSsoEnabled()
      ? { clientId: process.env.OIDC_CLIENT_ID, authority: process.env.OIDC_ISSUER!.replace(/\/v2\.0\/?$/, '') }
      : null,
    apiDocsUrl: dev ? '/api/docs' : null,
    environment: dev ? process.env.NODE_ENV ?? 'development' : null,
    version: process.env.BUILD_SHA ?? 'unknown',
  });
});
app.use('/api/auth', authRouter);

// All routes below require a valid JWT
app.use(authenticate);
app.use('/api/users', usersRouter);
app.use('/api/tracks', tracksRouter);
app.use('/api/courses/:courseId/contributors', contributorsRouter);
app.use('/api/courses/:courseId/modules', modulesRouter);
app.use('/api/courses/:courseId/enroll', courseEnrollRouter);
app.use('/api/courses', coursesRouter);
app.use('/api/modules/:moduleId/content-items', contentItemsRouter);
app.use('/api/modules', modulesRouter);
app.use('/api/content-items', contentItemsRouter);
app.use('/api/enrollments', enrollmentsRouter);
app.use('/api/content-items/:contentItemId/progress', contentItemProgressRouter);
app.use('/api/progress', progressRouter);
app.use('/api/content-items/:contentItemId/resources', topicResourcesRouter);
app.use('/api/topic-resources', topicResourcesRouter);
app.use('/api/import', importRouter);
app.use('/api/submissions', submissionsRouter);
app.use('/api/learning-plans/:planId/items', learningPlanItemsRouter);
app.use('/api/learning-plans/:planId/enroll', planEnrollRouter);
app.use('/api/learning-plans', learningPlansRouter);
app.use('/api/learning-plan-enrollments', learningPlanEnrollmentsRouter);
app.use('/api/audit-logs', auditLogRouter);
app.use('/api/batches', batchesRouter);

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: { message: 'Internal server error' } });
});

export default app;
