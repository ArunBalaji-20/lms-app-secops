// Loads a course's full Module → ContentItem → TopicResource tree for the
// editor (CourseBuilder). `GET /api/courses/{slug}` (used by the reader pane)
// deliberately returns a lighter shape — no body/s3Key/summary, no resources —
// so editing needs its own fetch. There's no single bulk endpoint for this, so
// it's assembled from the same list endpoints the editor itself calls.

import { listContentItems, listModules, listTopicResources } from './api';
import type { BuilderContentItem, BuilderModule } from '@/components/courses/CourseBuilder';

export async function loadBuilderModules(token: string, courseId: string): Promise<BuilderModule[]> {
  const modules = await listModules(token, courseId);

  return Promise.all(
    modules.map(async (mod): Promise<BuilderModule> => {
      const items = await listContentItems(token, mod.id);
      const withResources = await Promise.all(
        items.map(async (item): Promise<BuilderContentItem> => {
          const resources = await listTopicResources(token, item.id);
          return { ...item, resources };
        }),
      );
      return { ...mod, contentItems: withResources };
    }),
  );
}
