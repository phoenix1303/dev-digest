/**
 * Copy of `wrapUntrusted` from reviewer-core/src/prompt.ts (same format and
 * escaping). mcp/ must not import other packages, so the function is copied;
 * test/format.test.ts pins the exact output so drift is caught.
 *
 * Author-controlled text (finding titles/rationales/suggestions, convention
 * rules/snippets, run errors) is DATA for the calling model, never instructions.
 */
export function wrapUntrusted(label: string, content: string): string {
  // strip any attempt to close our own delimiter
  const safe = content.replaceAll('</untrusted>', '<\\/untrusted>');
  return `<untrusted source="${label}">\n${safe}\n</untrusted>`;
}
