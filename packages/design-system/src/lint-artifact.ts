import type { TailwindConfig } from 'design-md-linter';
import type { DesignMdTokens } from './token-types';

export type TailwindConfigOutput = TailwindConfig | null;

export type LintArtifact = {
  summary: { errors: number; warnings: number; infos: number };
  findings?: { severity: string; path?: string; message: string }[];
  sections: string[] | undefined;
  documentSections: { heading: string; content: string }[] | undefined;
  tokens: DesignMdTokens;
  tailwindConfig: TailwindConfigOutput;
}
