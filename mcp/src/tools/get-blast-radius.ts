import { toolError } from '../format.js';
import { defineTool, prField, repoField } from './tool.js';

export const BLAST_RADIUS_NOT_IMPLEMENTED =
  'get_blast_radius is not implemented yet — it will be implemented later (homework). Use get_findings for now.';

/** Stub: always registered, always isError (real implementation is homework). */
export const getBlastRadiusTool = defineTool({
  name: 'get_blast_radius',
  description:
    "Not available yet: always returns a 'not implemented' error. Will show the blast radius of a pull request (affected files, symbols and dependents). Until then use get_findings.",
  inputSchema: {
    repo: repoField('Repository as owner/name.'),
    pr: prField('Pull request number.'),
  },
  annotations: {
    title: 'Get PR blast radius (not implemented)',
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: () => async () => toolError(BLAST_RADIUS_NOT_IMPLEMENTED),
});
