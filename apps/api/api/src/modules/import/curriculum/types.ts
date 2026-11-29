// Preview-only shapes mirroring the Prisma schema (Course -> Module -> ContentItem -> TopicResource).
// Nothing here is persisted; these are the fields a commit step would eventually write.

export interface ParsedResource {
  resourceType: string;
  title: string;
  url: string;
  sourceLabel?: string;
}

export interface ParsedContentItem {
  title: string;
  contentType: string;
  body: string | null;
  keyIdeas?: string[];
  topicAtAGlance?: { refresher?: string; analogy?: string };
  submissionInstructions?: string;
  allowedSubmissionTypes?: string[];
  sortOrder: number;
  isRequired: boolean;
  resources: ParsedResource[];
}

export interface ParsedModule {
  title: string;
  description: string | null;
  sortOrder: number;
  contentItems: ParsedContentItem[];
}

export interface ParsedCourse {
  title: string;
  slug: string;
  description: string | null;
  difficulty: string;
  estimatedHours: number | null;
  tags: string[];
  modules: ParsedModule[];
}

export interface CurriculumParseResult {
  sourceFormat: 'markdown' | 'pdf';
  fileName: string;
  course: ParsedCourse;
  warnings: string[];
}
