// Turns a /api/import/parse result into a "how well did the parser do" score.
//
// The API doesn't return a confidence number, so we derive one from the shape of
// what came back: did it find a Day/Module structure, how many content items got
// a real description, how many resource links were recovered, and how many
// warnings the parser raised. Everything here is pure so it's easy to reason about.

import type { CurriculumParseResult } from './api';

export type QualityLabel = 'Excellent' | 'Good' | 'Fair' | 'Poor';

export interface QualityMetric {
  key: 'structure' | 'descriptions' | 'resources' | 'warnings';
  label: string;
  /** 0..1 — drives the progress bar. */
  ratio: number;
  hint: string;
}

export interface ParseQuality {
  score: number; // 0..100
  label: QualityLabel;
  moduleCount: number;
  emptyModuleCount: number;
  contentItemCount: number;
  itemsWithBody: number;
  itemsWithResources: number;
  resourceCount: number;
  warningCount: number;
  usedFallback: boolean;
  metrics: QualityMetric[];
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

const FALLBACK_HINTS = ['falling back to text-flow', 'leading-digit heuristic'];

function labelFor(score: number): QualityLabel {
  if (score >= 85) return 'Excellent';
  if (score >= 68) return 'Good';
  if (score >= 45) return 'Fair';
  return 'Poor';
}

export function assessParseQuality(result: CurriculumParseResult): ParseQuality {
  const modules = result.course.modules;
  const items = modules.flatMap((m) => m.contentItems);

  const moduleCount = modules.length;
  const emptyModuleCount = modules.filter((m) => m.contentItems.length === 0).length;
  const contentItemCount = items.length;
  const itemsWithBody = items.filter((i) => (i.body ?? '').trim().length > 0).length;
  const itemsWithResources = items.filter((i) => i.resources.length > 0).length;
  const resourceCount = items.reduce((n, i) => n + i.resources.length, 0);
  const warningCount = result.warnings.length;
  const usedFallback = result.warnings.some((w) =>
    FALLBACK_HINTS.some((h) => w.toLowerCase().includes(h)),
  );

  // Sub-scores, each 0..1.
  const structure =
    moduleCount === 0 ? 0 : (moduleCount - emptyModuleCount) / moduleCount;
  const descriptions = contentItemCount === 0 ? 0 : itemsWithBody / contentItemCount;
  const resources = contentItemCount === 0 ? 0 : itemsWithResources / contentItemCount;
  const warningsHealth = clamp01(1 - warningCount * 0.25 - (usedFallback ? 0.25 : 0));

  let score = Math.round(
    100 * (0.4 * structure + 0.25 * descriptions + 0.2 * resources + 0.15 * warningsHealth),
  );

  // Nothing usable was extracted — cap it hard regardless of the sub-scores.
  if (moduleCount === 0 || contentItemCount === 0) score = Math.min(score, 8);

  const metrics: QualityMetric[] = [
    {
      key: 'structure',
      label: 'Day / module structure',
      ratio: structure,
      hint:
        moduleCount === 0
          ? 'No "Day N" rows were detected'
          : emptyModuleCount === 0
            ? `${moduleCount} module${moduleCount === 1 ? '' : 's'}, all with content`
            : `${emptyModuleCount} of ${moduleCount} modules came back empty`,
    },
    {
      key: 'descriptions',
      label: 'Topics with a description',
      ratio: descriptions,
      hint: `${itemsWithBody} of ${contentItemCount} topics have body text`,
    },
    {
      key: 'resources',
      label: 'Topics with resource links',
      ratio: resources,
      hint:
        resourceCount === 0
          ? 'No resource links were recovered'
          : `${resourceCount} link${resourceCount === 1 ? '' : 's'} across ${itemsWithResources} topic${itemsWithResources === 1 ? '' : 's'}`,
    },
    {
      key: 'warnings',
      label: 'Parsed without warnings',
      ratio: warningsHealth,
      hint:
        warningCount === 0
          ? 'The parser raised no warnings'
          : `${warningCount} warning${warningCount === 1 ? '' : 's'}${usedFallback ? ' · used the low-confidence fallback' : ''}`,
    },
  ];

  return {
    score,
    label: labelFor(score),
    moduleCount,
    emptyModuleCount,
    contentItemCount,
    itemsWithBody,
    itemsWithResources,
    resourceCount,
    warningCount,
    usedFallback,
    metrics,
  };
}
