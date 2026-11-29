-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "link_url" TEXT;

-- The generic `link` type (any http(s) URL: GitHub/GitLab repo, PDF, Drive…) replaces
-- `gitlab_url` as the repo-link option. Existing topics that accept `gitlab_url` accept
-- `link` instead. Submissions already made with `gitlab_url` are left as they are.
UPDATE "content_items"
SET "allowed_submission_types" = (
  SELECT jsonb_agg(DISTINCT CASE WHEN t = 'gitlab_url' THEN 'link' ELSE t END)
  FROM jsonb_array_elements_text("allowed_submission_types") AS t
)
WHERE jsonb_typeof("allowed_submission_types") = 'array'
  AND "allowed_submission_types" ? 'gitlab_url';
