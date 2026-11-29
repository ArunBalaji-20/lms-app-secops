-- The track lock was never enforced (it only drew a badge), so the column is dropped.
ALTER TABLE "tracks" DROP COLUMN "is_locked";
