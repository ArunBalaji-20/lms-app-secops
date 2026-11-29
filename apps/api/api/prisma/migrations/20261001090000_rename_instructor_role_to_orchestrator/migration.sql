-- Rename the "instructor" role to "orchestrator". RENAME VALUE keeps every
-- existing user's role intact (no data rewrite).
ALTER TYPE "Role" RENAME VALUE 'instructor' TO 'orchestrator';
