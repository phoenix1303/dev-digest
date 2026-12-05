import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { SmartDiffResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { SmartDiffReader } from './repository.js';
import { SmartDiffService } from './service.js';

/**
 * M3 — smart-diff module. Transport only: validates and delegates.
 *   GET /pulls/:id/smart-diff → files grouped by role + latest-round finding lines
 */
export default async function smartDiffRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  // Module-local composition root: the service only sees narrow ports.
  const service = new SmartDiffService({ reader: new SmartDiffReader(container.db) });

  app.get(
    '/pulls/:id/smart-diff',
    { schema: { params: IdParams } },
    async (req): Promise<SmartDiffResponse> => {
      const { workspaceId } = await getContext(container, req);
      return service.get(workspaceId, req.params.id);
    },
  );
}
