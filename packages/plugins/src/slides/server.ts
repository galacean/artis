import { fileURLToPath } from 'node:url';
import * as v from 'valibot';
import { HostToolError, loadBuiltInSkills } from '@galacean/artis-app-server/plugin';
import type { ServerPlugin } from '@galacean/artis-app-server/plugin';
import { createSlidesWork, ID_PATTERN, orderedNames, PAGE_LIMIT } from './adapter.js';
import type { SlidePage } from './adapter.js';
import { slides } from './index.js';
import { validatePages } from './validate.js';

const input = v.strictObject({
  id: v.pipe(v.string(), v.regex(ID_PATTERN)),
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(160)),
  pages: v.optional(v.pipe(v.array(v.string()), v.minLength(1), v.maxLength(PAGE_LIMIT))),
  directory: v.optional(v.pipe(v.string(), v.regex(/^(?:scratch|output|references)\//), v.maxLength(480))),
  order: v.optional(v.pipe(v.array(v.string()), v.maxLength(PAGE_LIMIT))),
  expectedVersion: v.optional(v.pipe(v.string(), v.regex(/^g-[0-9a-f]{32}$/))),
});

export const slidesPlugin: ServerPlugin = {
  manifest: slides,
  async activate({ runs, workspaces }) {
    return {
      async importView({ projectId, id, title, files }) {
        const pages = files.map(({ name, content }) => ({ name, svg: content }));

        validatePages(pages);

        return workspaces.importDocument(projectId, id, createSlidesWork(id, title, pages));
      },
      skills: await loadBuiltInSkills(fileURLToPath(new URL('./skills/', import.meta.url))),
      tools: [{
        name: 'slides_publish', domain: 'slides', requiredScopes: ['slides:write'], sideEffectLevel: 'confirmable',
        description: 'Create or revise one paginated canvas presentation. Supply either ordered SVG strings in pages or a workspace directory of finished SVG files. The host checks, packages and saves the work. For edits pass the exact work_list version.',
        inputSchema: {
          type: 'object', additionalProperties: false, required: ['id', 'title'],
          properties: {
            id: { type: 'string', pattern: ID_PATTERN.source, description: 'Stable work ID. Choose a fresh short ID for a new deck.' },
            title: { type: 'string', minLength: 1, maxLength: 160 },
            pages: { type: 'array', minItems: 1, maxItems: PAGE_LIMIT, items: { type: 'string' }, description: 'Each string is a complete self-contained SVG in presentation order.' },
            directory: { type: 'string', description: 'Workspace-relative path under scratch/, output/ or references/. Example: scratch/report/svg_final' },
            order: { type: 'array', items: { type: 'string' }, description: 'Explicit filenames when the desired order differs from natural numeric order.' },
            expectedVersion: { type: 'string', description: 'Required when replacing a deck. Omit on creation.' },
          },
        },
        isAvailable: context => Boolean(context.conversationId),
        async execute(context, value) {
          const parsed = v.safeParse(input, value);

          if (!parsed.success) { throw new HostToolError('INVALID_ARGUMENTS', 400, parsed.issues[0].message); }
          const { id, title, pages, directory, order, expectedVersion } = parsed.output;

          if (Boolean(pages) === Boolean(directory) || (order && !directory) || !context.conversationId) {
            throw new HostToolError('INVALID_ARGUMENTS', 400, 'Specify either pages or directory. Only a directory accepts order.');
          }
          await runs.assertToolRunActive(context.runId, context.projectId);
          let count = 0;

          try {
            const receipt = await workspaces.publishPluginWork(context.projectId, context.conversationId, context.runId, {
              workId: id, viewType: 'slides.deck', expectedVersion,
            }, async sources => {
              const deck: SlidePage[] = [];

              if (directory) {
                const folder = directory.replace(/\/+$/, '');
                const names = orderedNames(await sources.list(folder), order);
                let bytes = 0;

                for (const name of names) {
                  context.signal?.throwIfAborted();
                  const svg = await sources.read(folder + '/' + name);

                  bytes += Buffer.byteLength(svg);
                  if (bytes > 8 * 1024 * 1024) { throw new Error('Deck exceeds 8 MiB.'); }
                  deck.push({ name, svg });
                }
              } else {
                pages!.forEach((svg, index) => deck.push({ name: String(index + 1).padStart(3, '0') + '.svg', svg }));
              }
              validatePages(deck);
              count = deck.length;
              await runs.assertToolRunActive(context.runId, context.projectId);

              return createSlidesWork(id, title, deck);
            }, context.signal);

            return { ...receipt, pageCount: count, title };
          } catch (error) {
            if (error instanceof HostToolError) { throw error; }
            const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'SLIDES_INVALID';

            throw new HostToolError(code, code.includes('CONFLICT') ? 409 : 400, error instanceof Error ? error.message : 'Slides publication failed.');
          }
        },
      }],
    };
  },
};
