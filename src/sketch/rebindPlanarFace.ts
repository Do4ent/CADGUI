import type {KernelClient} from '../kernel/client';
import type {BooleanTopologyEntry, ExactModelState, PlanarFaceDescriptor, PlanarFaceInspection} from '../kernel/types';
import {traceBooleanChain, type ChainRow} from './booleanChain';
import {booleanSourceNames} from './booleanSourceNames';
import type {SketchModelState} from './types';

type Client = Pick<KernelClient, 'inspectBooleanTopology' | 'inspectPlanarFaces'>;

const retry = 'Отмените изменение или заново выберите опорную грань сопряжения.';

function rebindError(reason: string, cause?: unknown): Error {
  return new Error(reason + ' ' + retry, {cause});
}

async function namedFaces(
  state: SketchModelState, exact: ExactModelState, bodyId: string, catalog: PlanarFaceInspection,
  client: Client,
): Promise<ChainRow[]> {
  const extrusion = state.extrusions.find(feature => feature.bodyId === bodyId);
  const derived = [...(state.cuts ?? []), ...(state.fusions ?? []), ...(state.bodyBooleans ?? [])]
    .find(feature => feature.bodyId === bodyId);
  if (extrusion) {
    // Present the extrusion itself as an identity mapping so its cap and wall
    // keys are computed in exactly the same way as Boolean operand keys.
    const entries = catalog.faces.map(({faceIndex}): BooleanTopologyEntry => ({
      kind: 'face', operand: 'a', index: faceIndex, status: 'unchanged', targets: [faceIndex],
    }));
    const names = await booleanSourceNames(state, exact, 'a', bodyId, entries, async () => catalog);
    return [...names].map(([entry, name]) => ({
      kind: 'face', key: 'face:' + name.key, label: name.label,
      steps: 0, status: entry.status, targets: entry.targets, partial: false,
    }));
  }
  if (derived) {
    try {
      return (await traceBooleanChain(state, exact, derived.id, client))
        .filter(row => row.kind === 'face');
    } catch (error) {
      throw rebindError('Не удалось подтвердить историю булевых операций для опорной грани.', error);
    }
  }
  throw rebindError('Перепривязка граней для этого типа тела не поддерживается.');
}

function requireContinuations(row: ChainRow): void {
  if (row.partial || row.status === 'unknown') {
    throw rebindError('Не удалось однозначно подтвердить историю опорной грани.');
  }
  if (row.status === 'merged' || row.hasMerge) {
    throw rebindError('Опорная грань слилась с другой гранью. Перепривязка неоднозначна.');
  }
  if (row.status === 'deleted' || !row.targets.length) {
    throw rebindError('Опорная грань исчезла при перестроении.');
  }
}

function isSplit(row: ChainRow): boolean {
  return row.status === 'split' || row.targets.length > 1;
}

function splitError(): Error {
  return rebindError('Опорная грань разделилась на несколько граней.');
}

/** Resolve a snapshot face through its extrusion source and confirmed Boolean history. */
export async function rebindPlanarFace(
  before: SketchModelState, oldExact: ExactModelState, after: SketchModelState, newExact: ExactModelState,
  bodyId: string, faceIndex: number, client: Client,
  choose?: (faces: readonly PlanarFaceDescriptor[]) => Promise<number>,
): Promise<number> {
  const catalogs = new Map<string, Promise<PlanarFaceInspection>>();
  const inspectPlanarFaces = (brep: string): Promise<PlanarFaceInspection> => {
    const cached = catalogs.get(brep);
    if (cached) return cached;
    const pending = (async () => {
      try {
        const catalog = await client.inspectPlanarFaces(brep);
        if (catalog.kind !== 'planar-faces' || catalog.brep !== brep || !Array.isArray(catalog.faces)) {
          throw Error('Некорректный ответ инспекции граней.');
        }
        return catalog;
      } catch (error) {
        throw rebindError('Не удалось проверить плоскостность опорной грани.', error);
      }
    })();
    catalogs.set(brep, pending);
    return pending;
  };
  const cachedClient: Client = {inspectPlanarFaces, inspectBooleanTopology: request => client.inspectBooleanTopology(request)};
  async function inspectBody(exact: ExactModelState): Promise<PlanarFaceInspection> {
    const bodies = exact.bodies.filter(body => body.id === bodyId);
    if (!bodies.length) throw rebindError('Тело опорной грани отсутствует.');
    if (bodies.length > 1) throw rebindError('Тело опорной грани определено неоднозначно.');
    return inspectPlanarFaces(bodies[0].brep);
  }
  function requirePlanar(catalog: PlanarFaceInspection, index: number) {
    const count = catalog.faces.filter(face => face.faceIndex === index).length;
    if (!count) throw rebindError('Опорная грань отсутствует или не является плоской.');
    if (count > 1) throw rebindError('Опорная грань определена неоднозначно.');
  }

  const oldCatalog = await inspectBody(oldExact);
  requirePlanar(oldCatalog, faceIndex);
  const oldRows = await namedFaces(before, oldExact, bodyId, oldCatalog, cachedClient);
  const oldMatches = oldRows.filter(row => row.targets.includes(faceIndex));
  if (!oldMatches.length) throw rebindError('Для исходной опорной грани не подтверждено устойчивое имя.');
  if (oldMatches.length > 1) throw rebindError('У исходной опорной грани несколько имён. Перепривязка неоднозначна.');
  const [oldRow] = oldMatches;
  requireContinuations(oldRow);
  const wasSplit = isSplit(oldRow);
  if (wasSplit && !choose) throw splitError();

  const newCatalog = await inspectBody(newExact);
  const newRows = await namedFaces(after, newExact, bodyId, newCatalog, cachedClient);
  const newMatches = newRows.filter(row => row.key === oldRow.key);
  if (!newMatches.length) throw rebindError('Имя опорной грани утрачено при перестроении.');
  if (newMatches.length > 1) throw rebindError('Имя опорной грани соответствует нескольким результатам.');
  const [newRow] = newMatches;
  requireContinuations(newRow);
  const needsChoice = wasSplit || isSplit(newRow);
  const targets = new Set(newRow.targets);
  if (targets.size !== newRow.targets.length ||
      newRows.some(row => row.key !== oldRow.key && row.targets.some(index => targets.has(index)))) {
    throw rebindError('У перестроенной опорной грани несколько имён. Перепривязка неоднозначна.');
  }
  const newIndex = newRow.targets[0];
  if (!needsChoice) {
    requirePlanar(newCatalog, newIndex);
    return newIndex;
  }
  if (!choose) throw splitError();
  const faces = newCatalog.faces.filter(face => targets.has(face.faceIndex));
  const indices = new Set(faces.map(face => face.faceIndex));
  if (!faces.length) throw rebindError('Опорная грань отсутствует или не является плоской.');
  if (indices.size !== faces.length) throw rebindError('Опорная грань определена неоднозначно.');
  const selected = await choose(faces);
  if (!indices.has(selected)) throw rebindError('Выбранная грань не продолжает исходную опорную грань.');
  return selected;
}
