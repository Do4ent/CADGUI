import {diagnoseDrawing, isDrawingAssemblyLinkDiagnostic} from './diagnostics';
import type {Diagnostic, DrawingContext, DrawingDocument} from './types';

export type LostReference = Diagnostic & {sheetId: string; entityId: string};

const referenceCodes = new Set([
  'dimension-source',
  'broken-field',
  'broken-leader',
  'broken-reference',
  'broken-annotation-source',
]);

/** Report unresolved links on every sheet, including views whose assembly source is unavailable. */
export function findLostReferences(
  doc: DrawingDocument,
  context?: DrawingContext,
  assemblyAvailable?: boolean,
): LostReference[] {
  const issues = diagnoseDrawing(doc, context, 'references').filter((issue): issue is LostReference =>
    !!issue.sheetId && !!issue.entityId && issue.severity === 'error' &&
    (referenceCodes.has(issue.code) || isDrawingAssemblyLinkDiagnostic(issue)),
  );

  for (const sheet of doc.sheets) {
    for (const entity of sheet.entities) {
      const view = entity.assemblyView;
      if (!view) continue;

      const foreignSource = !!context?.documentId && view.sourceDocumentId !== context.documentId;
      if (!foreignSource && assemblyAvailable !== false) continue;

      issues.push({
        code: 'broken-assembly-view-source',
        severity: 'error',
        sheetId: sheet.id,
        entityId: entity.id,
        message: `Вид сборки: ${entity.name} — источник сборки недоступен`,
      });
    }
  }

  return issues;
}
