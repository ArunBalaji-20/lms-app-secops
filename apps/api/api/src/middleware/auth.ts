import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';

interface JwtPayload {
  sub: string;   // azureOid — this is exactly what NextAuth + Entra ID puts in the token
  email: string;
  name?: string;
}

export const authenticate = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: { message: 'Missing or invalid authorization header' } });
    return;
  }

  const token = authHeader.slice(7);

  try {
    const payload = jwt.verify(token, process.env.NEXTAUTH_SECRET!) as JwtPayload;

    const user = await prisma.user.findUnique({ where: { azureOid: payload.sub } });

    if (!user || !user.isActive || user.deletedAt) {
      res.status(401).json({ error: { message: 'User not found or inactive' } });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: { message: 'Invalid or expired token' } });
  }
};
