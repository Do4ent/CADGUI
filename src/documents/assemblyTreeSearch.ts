import type {ExactBody} from '../kernel/types';
import type {AssemblyInstance} from './assemblyInstances';

/**
 * Search occurrence names, designations, IDs, parent IDs and local placement,
 * plus linked source names, colors, visibility and parametrization types.
 */
export function buildAssemblySearchIndex(
  instances: readonly AssemblyInstance[],
  bodies: readonly ExactBody[],
): ReadonlyMap<string, string> {
  const bodyById = new Map(bodies.map(body => [body.id, body]));
  const index = new Map<string, string>();
  for (const {id, name, designation, sourceBodyId, parentId, position, rotation} of instances) {
    const source = bodyById.get(sourceBodyId);
    const fields: (string | undefined)[] = [
      name, designation, id, sourceBodyId, parentId, position.join(', '), rotation.join(', '),
    ];
    if (source) {
      fields.push(source.name, source.color, source.visible ? 'Тело видимо' : 'Тело скрыто');
      if (source.tube) fields.push(source.tube.kind === 'bend' ? 'Гнутая труба' : 'Конический переход');
      if (source.tubeRoute) fields.push('Маршрут трубы');
      if (source.sheetMetal) fields.push('Листовая деталь');
      if (source.sheetStrip) fields.push('Многосгибная деталь', source.sheetStrip.flat ? 'Развёрнуто' : 'Согнуто');
      if (source.sheetZ) fields.push('Z-профиль');
      if (source.surface === 'snapshot') fields.push('Поверхность без параметров');
      else if (source.surface) {
        fields.push(source.surface.kind === 'loft' ? 'Поверхность по сечениям' : 'Поверхность по траектории');
      }
    }
    // Separate fields so a substring cannot accidentally span two properties.
    index.set(id, fields.join('\u0000').toLowerCase());
  }
  return index;
}
