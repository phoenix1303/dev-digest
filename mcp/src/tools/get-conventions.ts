import { z } from 'zod';
import { formatConventions } from '../format.js';
import { resolveRepo } from '../resolve.js';
import { defineTool, guard, limitField, repoField, responseFormatField } from './tool.js';

export const getConventionsTool = defineTool({
  name: 'get_conventions',
  description:
    'Read the coding conventions DevDigest extracted for a repository (house rules and style guide), each with an evidence file and confidence. Returns accepted conventions by default. Use before writing or reviewing code in that repo.',
  inputSchema: {
    repo: repoField('Repository as owner/name.'),
    status: z.enum(['accepted', 'pending', 'all']).default('accepted'),
    limit: limitField(),
    response_format: responseFormatField(),
  },
  annotations: {
    title: 'Get repo conventions',
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: (deps) => async (args) =>
    guard(deps, async () => {
      const repo = await resolveRepo(deps.api, args.repo);
      const conventions = await deps.api.listConventions(repo.id);
      return formatConventions(conventions, {
        repo: repo.full_name,
        status: args.status,
        limit: args.limit,
        format: args.response_format,
      });
    }),
});
