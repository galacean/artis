import type { DesignSystemSourceState } from '@galacean/design-system';

import type {
  AgentPatchContent,
  RuntimeDesignSystemPatchEvent,
} from './agent-protocol';

export function createDesignSystemPatchEvents (
  fullSource: DesignSystemSourceState,
): RuntimeDesignSystemPatchEvent[] {
  const frontMatterPatchContent: AgentPatchContent = {
    kind: 'design-md-front-matter',
    artifactType: 'design-system',
    mode: 'replace',
    frontMatter: fullSource.frontMatter,
  };
  const markdownBodyPatchContent: AgentPatchContent = {
    kind: 'design-md-markdown-body',
    artifactType: 'design-system',
    mode: 'replace',
    markdownBody: fullSource.markdownBody,
  };
  const fullPatchContent: AgentPatchContent = {
    kind: 'design-md-full',
    artifactType: 'design-system',
    mode: 'replace',
    frontMatter: fullSource.frontMatter,
    markdownBody: fullSource.markdownBody,
  };

  return [
    {
      phase: 'patching',
      patchContent: frontMatterPatchContent,
    },
    {
      phase: 'patching',
      patchContent: markdownBodyPatchContent,
    },
    {
      phase: 'final',
      patchContent: fullPatchContent,
    },
  ];
}
