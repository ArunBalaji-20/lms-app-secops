import { Router } from 'express';
import { z } from 'zod';
import prisma from '../../lib/prisma.js';
import { validate } from '../../middleware/validate.js';
import { recordAudit } from '../audit-logs/auditlog.service.js';
import ssoRouter from './sso.router.js';
import { signAccessToken } from './token.js';

const router = Router();

router.use('/sso', ssoRouter);

const devLoginSchema = z.object({
  email: z.string().email(),
});

/**
 * @openapi
 * /api/auth/dev-login:
 *   post:
 *     tags: [Auth]
 *     summary: Dev login (local only)
 *     description: Issues a JWT for any seeded user. Disabled in production.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: admin@presidio.com
 *     responses:
 *       200:
 *         description: JWT issued
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 accessToken:
 *                   type: string
 *                 user:
 *                   $ref: '#/components/schemas/User'
 *       403:
 *         description: User not found / inactive, or production environment
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.post('/dev-login', validate(devLoginSchema), async (req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    res.status(403).json({ error: { message: 'Dev login is disabled in production' } });
    return;
  }

  try {
    const { email } = req.body as { email: string };

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !user.isActive || user.deletedAt) {
      res.status(403).json({ error: { message: `No active user found for ${email}` } });
      return;
    }

    const token = signAccessToken(user);

    await recordAudit(user.id, 'user.login', 'User', user.id, { user: user.displayName, method: 'dev-login' });

    res.json({
      accessToken: token,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
      },
    });
  } catch (err) {
    next(err);
  }
});

const ROLE_ORDER = { admin: 0, manager: 1, orchestrator: 2, learner: 3 } as const;

/**
 * @openapi
 * /api/auth/dev-accounts:
 *   get:
 *     tags: [Auth]
 *     summary: List sign-in accounts for the dev login page (local only)
 *     description: >
 *       Every active user's email, name and role, ordered admin → manager → orchestrator → learner,
 *       so the login page can offer one-click sign-in as anyone. Disabled in production, like dev-login.
 *     security: []
 *     responses:
 *       200:
 *         description: Active accounts
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   email:       { type: string }
 *                   displayName: { type: string }
 *                   role:        { type: string, enum: ['learner', 'orchestrator', 'manager', 'admin'] }
 *       403:
 *         description: Production environment
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/dev-accounts', async (_req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    res.status(403).json({ error: { message: 'Dev accounts are disabled in production' } });
    return;
  }

  try {
    const users = await prisma.user.findMany({
      where: { isActive: true, deletedAt: null },
      select: { email: true, displayName: true, role: true },
      orderBy: { displayName: 'asc' },
    });
    res.json(users.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]));
  } catch (err) {
    next(err);
  }
});

export default router;
