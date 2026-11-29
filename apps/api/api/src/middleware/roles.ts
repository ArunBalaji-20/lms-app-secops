import { Request, Response, NextFunction } from 'express';
import { Role } from '@prisma/client';
import prisma from '../lib/prisma.js';
import { canEditCourse, canViewLearnerData, courseEditorSelect } from '../lib/courseAccess.js';
                                                                                                                
// Explicit allowlist — only the listed roles pass.                                                            
// Use this when higher roles should NOT inherit access                                                        
// (e.g. orchestrator + admin but NOT manager for learning-plan creation).                                              
export const authorize = (...roles: Role[]) =>                                                                 
  (req: Request, res: Response, next: NextFunction) => {                                                       
    if (!req.user) {                                                                                           
      res.status(401).json({ error: { message: 'Unauthorized' } });                                            
      return;                                                                                                  
    }                                                                                                          
    if (!roles.includes(req.user.role)) {                                                                      
      res.status(403).json({ error: { message: 'Forbidden' } });                                               
      return;                                                                                                  
    }                                                                                                          
    next();                                                                                                    
  };                                                                                                           
                
// Level-based — minRole and every role ranked above it passes.                                                
// Use only when higher roles should always inherit lower-role permissions
// (e.g. requireRole('admin') for admin-only routes).                                                          
const ROLE_LEVEL: Record<Role, number> = {                                                                     
  learner: 1,                                                                                                  
  orchestrator: 2,                                                                                               
  manager: 3,                                                                                                  
  admin: 4,                                                                                                    
};                                                                                                             
                                                                                                                
export const requireRole = (minRole: Role) =>                                                                  
  (req: Request, res: Response, next: NextFunction) => {                                                       
    if (!req.user) {                                                                                           
      res.status(401).json({ error: { message: 'Unauthorized' } });                                            
      return;                                                                                                  
    }                                                                                                          
    if (ROLE_LEVEL[req.user.role] < ROLE_LEVEL[minRole]) {                                                     
      res.status(403).json({ error: { message: 'Insufficient role' } });                                       
      return;                                                                                                  
    }                                                                                                          
    next();                                                                                                    
  };            
                                                                                                                
/**
 * Batch access check.
 *
 * Orchestrators may create batches freely, but may only touch batches they
 * created. Managers and admins keep the full access they had before this
 * became an orchestrator-facing feature.
 *
 * `allowManager: false` narrows it to admin-or-creator, which is what delete
 * uses — managers could never delete a batch, and that shouldn't change just
 * because orchestrators gained the ability to delete their own.
 */
export const canManageBatch = (
  { allowManager = true }: { allowManager?: boolean } = {},
  paramName: string = 'id',
) =>
  async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: { message: 'Unauthorized' } });
      return;
    }

    if (req.user.role === 'admin' || (allowManager && req.user.role === 'manager')) {
      next();
      return;
    }

    try {
      const batch = await prisma.batch.findUnique({
        where: { id: req.params[paramName] },
        select: { createdBy: true },
      });

      if (!batch) {
        res.status(404).json({ error: { message: 'Batch not found' } });
        return;
      }

      if (batch.createdBy !== req.user.id) {
        res.status(403).json({ error: { message: 'You can only manage batches you created' } });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };

// Course owner check — passes for admin or the course creator only.
// Use on routes that should NOT be accessible to contributors (e.g. managing contributors
// themselves, deleting the course). `forbiddenMessage` is the 403 text for everyone else.
export const isCourseOwner = (
  paramName: string = 'id',
  forbiddenMessage: string = 'Only the course creator or an admin can manage contributors',
) =>
  async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: { message: 'Unauthorized' } });
      return;
    }

    if (req.user.role === 'admin') {
      next();
      return;
    }

    try {
      const course = await prisma.course.findUnique({
        where: { id: req.params[paramName] },
        select: { createdBy: true },
      });

      if (!course) {
        res.status(404).json({ error: { message: 'Course not found' } });
        return;
      }

      if (course.createdBy !== req.user.id) {
        res.status(403).json({ error: { message: forbiddenMessage } });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };

// Course editor check — passes for admin, the course creator, or a listed contributor.
// paramName — the route param that holds the course UUID (default 'id', use 'courseId'
// for routes mounted under /api/courses/:courseId/...).
export const isCourseEditor = (paramName: string = 'id') =>                                                    
  async (req: Request, res: Response, next: NextFunction) => {                                                 
    if (!req.user) {                                                                                           
      res.status(401).json({ error: { message: 'Unauthorized' } });                                            
      return;                                                                                                  
    }                                                                                                          
                                                                                                                
    if (req.user.role === 'admin') {                                                                           
      next();   
      return;                                                                                                  
    }           
                                                                                                                
    try {       
      const course = await prisma.course.findUnique({
        where: { id: req.params[paramName] },
        select: courseEditorSelect,
      });                                                                                                      
                                                                                                                
      if (!course) {                                                                                           
        res.status(404).json({ error: { message: 'Course not found' } });                                      
        return;                                                                                                
      }                                                                                                        
                                                                                                                
      if (!canEditCourse(req.user, course)) {                                                                                          
        res.status(403).json({ error: { message: 'You do not have permission to edit this course' } });        
        return;                                                                                                
      }                                                                                                        
                                                                                                                
      next();                                                                                                  
    } catch (err) {
      next(err);                                                                                               
    }                                                                                                          
  };

/**
 * Learner-data list check (enrollments, progress) — managers and admins may list
 * anything; everyone else must scope the list to one course with `?courseId=` and be
 * that course's creator or a contributor. Keeps orchestrators and contributors to the
 * learners of the courses they actually run.
 */
export const canListCourseLearnerData = async (req: Request, res: Response, next: NextFunction) => {
  if (!req.user) {
    res.status(401).json({ error: { message: 'Unauthorized' } });
    return;
  }

  if (req.user.role === 'manager' || req.user.role === 'admin') {
    next();
    return;
  }

  const courseId = typeof req.query.courseId === 'string' ? req.query.courseId : undefined;
  if (!courseId) {
    res.status(403).json({ error: { message: 'Pass ?courseId= for a course you created or contribute to' } });
    return;
  }

  try {
    const course = await prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
      select: courseEditorSelect,
    });

    if (!course) {
      res.status(404).json({ error: { message: 'Course not found' } });
      return;
    }

    if (!canViewLearnerData(req.user, course)) {
      res.status(403).json({ error: { message: 'You can only view learners of courses you created or contribute to' } });
      return;
    }

    next();
  } catch (err) {
    next(err);
  }
};
