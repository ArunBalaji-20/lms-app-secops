import { z } from 'zod';

/**
 * What a learner may hand in for a topic that requires a submission.
 *
 *  - `link`        any http(s) URL — a GitHub/GitLab repo, a PDF, a Drive or SharePoint doc
 *  - `text`        a written answer, stored in `submissions.text_content`
 *  - `gitlab_url`  legacy: the original repo-link type, now covered by `link`. Kept so
 *                  existing submissions still validate and render.
 *  - `file_upload` a file in S3 (not yet wired up in the UI)
 */
export const SUBMISSION_TYPES = ['link', 'text', 'gitlab_url', 'file_upload'] as const;
export type SubmissionType = (typeof SUBMISSION_TYPES)[number];

/**
 * A URL a browser can safely open from a link. `z.string().url()` alone also accepts
 * `javascript:` and `data:` URLs, which would run script when a reviewer clicks them.
 */
export const httpUrl = z
  .string()
  .trim()
  .url()
  .max(2000)
  .refine((value) => /^https?:\/\//i.test(value), { message: 'Must be an http:// or https:// link' });
