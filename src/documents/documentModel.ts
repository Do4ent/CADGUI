import {isPrototypeRotation,type PrototypeRotation} from './prototypeRotation';
import {assertAssemblyPlanarFaceSource} from './assemblyFaceReferences';
import {validateAssemblyMates,type AssemblyMate} from './assemblyMates';
import {validateAssemblyInstances,type AssemblyInstance} from './assemblyInstances';
import {resolveAssemblyHierarchy,validateAssemblyGroups,type AssemblyGroup} from './assemblyHierarchy';
import {ownedSketchBodyIds} from '../sketch/cutGraph';
import {createSketchModelState,validateSketchModelState,validateSketchReferences} from '../sketch/model';
import type {SketchModelState} from '../sketch/types';
import {createExactModelState,validateExactModelState,type ExactModelState} from '../kernel/model';
import {createModelAnnotationState,validateModelAnnotationState,resolveModelAnnotation,type ModelAnnotationState} from '../modelAnnotations/model';
import {createDrawingDocument, hasAssemblyDrawingView, hasDrawingBomMetadata, validateDrawingDocument} from '../drawing/model';
import {type DrawingDocument} from '../drawing/types';
export const DOCUMENT_SCHEMA_VERSION = 60;
// Preserve compatibility with schema 47 readers when no newer recipe or mate is present.
export function sceneSchema(model: ExactModelState, mates?: readonly AssemblyMate[], sketches?: SketchModelState, instances?: readonly AssemblyInstance[]): 47 | 48 | 49 | 50 | 51 | 52 | 53 | 54 | 55 | 56 | 57 | 58 | 59 | 60 {
  if (instances?.some(instance => instance.designation !== undefined)) return 60;
  if (sketches?.cuts?.some(cut => cut.thread)) return 59;
  if (sketches?.cuts?.some(cut => cut.counterbore)) return 58;
  if (sketches?.cuts?.some(cut => cut.countersink)) return 57;
  if (sketches?.cuts?.some(cut => cut.throughHole)) return 56;
  if (sketches?.sketches.some(sketch => sketch.mirrorLink !== undefined)) return 55;
  if (sketches?.sketches.some(sketch => sketch.constraintAngle)) return 54;
  if (sketches?.cuts?.some(cut => cut.blindHole)) return 53;
  if (mates?.some(mate => 'coaxial' in mate && mate.cylinderFaces !== undefined)) return 52;
  if (model.bodies.some(body => body.surface)) return 51;
  if (model.bodies.some(body => body.sheetStrip)) return 50;
  if (model.bodies.some(body => body.tubeRoute?.minClearance)) return 49;
  return model.bodies.some(body => body.sheetZ || body.tubeRoute) ? 48 : 47;
}
export type CadItem = {
  id: string; name: string; kind: 'box' | 'cylinder' | 'shaft' | 'gear' | 'pipe';
  pos: [number, number, number]; size: [number, number, number];
  rotation?: PrototypeRotation;
  color: string; visible: boolean; group: string;
  innerRadius?: number;
};
export type CadDocument = {schemaVersion: ReturnType<typeof sceneSchema>; assemblyGroups?: AssemblyGroup[]; assemblyFixedMates?: AssemblyMate[]; assemblyInstances?: AssemblyInstance[]; sketchModel: SketchModelState; exactModel: ExactModelState; modelAnnotations: ModelAnnotationState; drawing: DrawingDocument; id: string; name: string; items: CadItem[]; modifiedAt: string};
export type LegacyDocumentMetadata = {id: string; name?: string; modifiedAt?: string};
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
const vector = (value: unknown, positive = false) => Array.isArray(value) && value.length === 3 && value.every(n => typeof n === 'number' && Number.isFinite(n) && (!positive || n > 0));
export function validateItems(value: unknown): CadItem[] {
  if (!Array.isArray(value)) throw new Error('Document items must be an array');
  const ids = new Set<string>();
  for (const item of value) {
    if (!record(item) || !text(item.id) || !text(item.name) || typeof item.kind !== 'string' || !['box', 'cylinder', 'shaft', 'gear', 'pipe'].includes(item.kind) ||
        !vector(item.pos) || !vector(item.size, true) || typeof item.color !== 'string' || !/^#[\da-f]{6}$/i.test(item.color) ||
        (item.rotation !== undefined && !isPrototypeRotation(item.rotation)) || typeof item.visible !== 'boolean' || typeof item.group !== 'string') throw new Error('Malformed document component');
    if (Object.hasOwn(item, 'innerRadius') &&
        (item.kind !== 'pipe' || typeof item.innerRadius !== 'number' || !Number.isFinite(item.innerRadius) ||
         item.innerRadius <= 0 || !(item.innerRadius < (item.size as CadItem['size'])[0] / 2))) {
      throw new Error('Внутренний радиус трубы должен быть положительным и меньше внешнего.');
    }
    if (ids.has(item.id)) throw new Error('Duplicate document component id: ' + item.id);
    ids.add(item.id);
  }
  return value.map(item => ({...item, pos: [...item.pos], size: [...item.size], ...(item.rotation !== undefined ? {rotation: [...item.rotation]} : {})})) as CadItem[];
}
/** Missing components remain repairable; arithmetic overflow never enters autosave. */
export function validateSceneAnnotationReferences(items:readonly CadItem[],state:ModelAnnotationState):void {
 const byId=new Map(items.map(item=>[item.id,item]));
 for(const annotation of state.annotations){
  const component=annotation.anchor.kind==='component'?byId.get(annotation.anchor.componentId):undefined;
  resolveModelAnnotation(annotation,component?[component]:[]);
 }
}
export function validateDocument(value: unknown): CadDocument {
  if (!record(value)) throw new Error('Invalid document');
  if (typeof value.schemaVersion !== 'number' || !Number.isInteger(value.schemaVersion) || value.schemaVersion < 1 || value.schemaVersion > DOCUMENT_SCHEMA_VERSION) throw new Error('Unsupported document schema version');
  if (!text(value.id) || !text(value.name) || typeof value.modifiedAt !== 'string' || !Number.isFinite(Date.parse(value.modifiedAt))) throw new Error('Malformed document metadata');
  const modelAnnotations=(Number(value.schemaVersion) >= 3) ? validateModelAnnotationState(value.modelAnnotations) : createModelAnnotationState();
  const items=validateItems(value.items);
  validateSceneAnnotationReferences(items,modelAnnotations);
  const exactModel=Number(value.schemaVersion)>=4?validateExactModelState(value.exactModel):createExactModelState();
  if (value.schemaVersion < 59 && record(value.sketchModel) && Array.isArray(value.sketchModel.cuts)
    && value.sketchModel.cuts.some(cut => record(cut) && Object.hasOwn(cut, 'thread'))) {
    throw Error('Обозначения резьбы требуют схему 59');
  }
  if (value.schemaVersion < 58 && record(value.sketchModel) && Array.isArray(value.sketchModel.cuts)
    && value.sketchModel.cuts.some(cut => record(cut) && Object.hasOwn(cut, 'counterbore'))) {
    throw Error('Отверстия с цековкой требуют схему 58');
  }
  if (value.schemaVersion < 57 && record(value.sketchModel) && Array.isArray(value.sketchModel.cuts)
    && value.sketchModel.cuts.some(cut => record(cut) && Object.hasOwn(cut, 'countersink'))) {
    throw Error('Отверстия с зенковкой требуют схему 57');
  }
  if (value.schemaVersion < 56 && record(value.sketchModel) && Array.isArray(value.sketchModel.cuts)
    && value.sketchModel.cuts.some(cut => record(cut) && Object.hasOwn(cut, 'throughHole'))) {
    throw Error('Сквозные отверстия требуют схему 56');
  }
  if (value.schemaVersion < 55 && record(value.sketchModel) && Array.isArray(value.sketchModel.sketches)
    && value.sketchModel.sketches.some(sketch => record(sketch) && Object.hasOwn(sketch, 'mirrorLink'))) {
    throw Error('Связанные зеркальные эскизы требуют схему 55');
  }
  if(value.schemaVersion<54 && record(value.sketchModel) && Array.isArray(value.sketchModel.sketches)
    && value.sketchModel.sketches.some(sketch=>record(sketch) && Object.hasOwn(sketch,'constraintAngle'))) {
    throw Error('Повёрнутые оси ограничений требуют схему 54');
  }
  if(value.schemaVersion<53 && record(value.sketchModel) && Array.isArray(value.sketchModel.cuts)
    && value.sketchModel.cuts.some(cut=>record(cut) && Object.hasOwn(cut,'blindHole'))) {
    throw Error('Глухие отверстия требуют схему 53');
  }
  if(value.schemaVersion<34 && record(value.sketchModel) && Object.hasOwn(value.sketchModel,'draftFeatures')) {
    throw new Error('Уклоны требуют схему 34');
  }
  if(value.schemaVersion<33 && record(value.sketchModel) && Object.hasOwn(value.sketchModel,'shellFeatures')) {
    throw new Error('Оболочки требуют схему 33');
  }
  if(value.schemaVersion<32 && record(value.sketchModel) && Object.hasOwn(value.sketchModel,'edgeModifiers')) {
    throw new Error('Обработка рёбер требует схему 32');
  }
  if(value.schemaVersion<31 && record(value.sketchModel) && Object.hasOwn(value.sketchModel,'featureRebuildOrder')) {
    throw new Error('Единый порядок перестроения требует схему 31');
  }
  if(value.schemaVersion<30 && record(value.sketchModel) && Object.hasOwn(value.sketchModel,'rootFeatureOrder')) {
    throw new Error('Порядок корневых операций требует схему 30');
  }
  const sketchModel=Number(value.schemaVersion)>=5?validateSketchModelState(value.sketchModel):createSketchModelState();
  if(Number(value.schemaVersion)<13 && sketchModel.suppressedFeatures!==undefined) throw new Error('Suppression requires document schema 13');
  if(Number(value.schemaVersion)<28 && sketchModel.derivedFeatureOrder!==undefined) throw new Error('Порядок перестроения требует схему 28');
  if(Number(value.schemaVersion)<29 && sketchModel.cuts?.some(cut=>cut.targetCap!==undefined)) throw new Error('Вырез от грани выдавливания требует схему 29');
  if(Number(value.schemaVersion)<14 && sketchModel.suppressedFeatures?.some(item=>item.groupId)) throw new Error('Grouped suppression requires document schema 14');
  if(value.schemaVersion<35 && sketchModel.edgeModifiers?.length) {
    const extrudedBodyIds = new Set(sketchModel.extrusions.map(feature => feature.bodyId));
    if(sketchModel.edgeModifiers.some(feature => extrudedBodyIds.has(feature.sourceBodyId))) {
      throw new Error('Обработка рёбер выдавливания требует схему 35');
    }
  }
  if(sceneSchema(exactModel)===51){
    if(value.schemaVersion<51)throw Error('Поверхности требуют схему 51');
    const owned=new Set(ownedSketchBodyIds(sketchModel));
    if(exactModel.bodies.some(body=>body.surface&&owned.has(body.id)))throw Error('Тело эскиза не может одновременно быть поверхностью');
  }
  if(sceneSchema(exactModel)===50 && value.schemaVersion<50)throw Error('Многосгибная деталь требует схему 50');
  if(sceneSchema(exactModel)===49 && value.schemaVersion<49)throw Error('Минимальный зазор трубы требует схему 49');
  if(sceneSchema(exactModel)===48 && value.schemaVersion<48)throw Error('Z-профили и маршруты труб требуют схему 48');
  if(exactModel.bodies.some(body=>body.tube||body.tubeRoute)){
    if(value.schemaVersion<36)throw Error('Параметрические трубы требуют схему 36');
    const owned=new Set(ownedSketchBodyIds(sketchModel));
    if(exactModel.bodies.some(body=>(body.tube||body.tubeRoute)&&owned.has(body.id)))throw Error('Тело эскиза не может одновременно быть параметрической трубой');
  }
  if(exactModel.bodies.some(body=>body.sheetMetal||body.sheetZ||body.sheetStrip)){
    if(value.schemaVersion<37)throw Error('Листовые детали требуют схему 37');
    const owned=new Set(ownedSketchBodyIds(sketchModel));
    if(exactModel.bodies.some(body=>(body.sheetMetal||body.sheetZ||body.sheetStrip)&&owned.has(body.id)))throw Error('Тело эскиза не может одновременно быть листовой деталью');
  }
  validateSketchReferences(sketchModel,exactModel);
  const hasAssembly = Object.hasOwn(value,'assemblyInstances');
  if (hasAssembly && Number(value.schemaVersion) < 15) throw Error('Вхождения требуют схему 15');
  const sources = new Set([...exactModel.bodies.map(body=>body.id),...ownedSketchBodyIds(sketchModel)]);
  const assemblyInstances = hasAssembly ? validateAssemblyInstances(value.assemblyInstances,sources) : undefined;
  const hasMates = Object.hasOwn(value,'assemblyFixedMates');
  if(hasMates && Number(value.schemaVersion)<16) throw Error('Сопряжения требуют схему 16');
  const assemblyFixedMates = hasMates ? validateAssemblyMates(value.assemblyFixedMates) : undefined;
  const hasGroups = Object.hasOwn(value,'assemblyGroups');
  if (value.schemaVersion < 60 && assemblyInstances?.some(instance => instance.designation !== undefined))
    throw Error('Обозначения вхождений требуют схему 60');
  if ((hasGroups || assemblyInstances?.some(instance => instance.parentId !== undefined)) && value.schemaVersion < 17) throw Error('Подсборки требуют схему 17');
  const assemblyGroups = hasGroups ? validateAssemblyGroups(value.assemblyGroups) : undefined;
  if (value.schemaVersion < 18 && assemblyFixedMates?.length && assemblyInstances?.some(instance =>
    instance.parentId !== undefined && assemblyFixedMates.some(mate => mate.leaderId === instance.id || mate.followerId === instance.id))) {
    throw Error('Сопряжения в подсборках требуют схему 18');
  }
  if (value.schemaVersion < 19 && assemblyFixedMates?.length) {
    const parents = new Map(assemblyInstances?.map(instance => [instance.id, instance.parentId]));
    if (assemblyFixedMates.some(mate => parents.get(mate.leaderId) !== parents.get(mate.followerId))) {
      throw Error('Сопряжения между подсборками требуют схему 19');
    }
  }
  if (value.schemaVersion < 20 && assemblyFixedMates?.some(mate => 'distance' in mate)) {
    throw Error('Сопряжение по расстоянию требует схему 20');
  }
  if (value.schemaVersion < 21 && assemblyFixedMates?.some(mate => 'angle' in mate)) {
    throw Error('Угловое сопряжение требует схему 21');
  }
  if (value.schemaVersion < 38 && assemblyFixedMates?.some(mate => 'hingeAngle' in mate)) {
    throw Error('Шарнир требует схему 38');
  }
  if (value.schemaVersion < 39 && assemblyFixedMates?.some(mate => 'hingePivot' in mate)) {
    throw Error('Смещённая ось шарнира требует схему 39');
  }
  if (value.schemaVersion < 40 && assemblyFixedMates?.some(mate => 'hingeAxis' in mate && Array.isArray(mate.hingeAxis))) {
    throw Error('Произвольная ось шарнира требует схему 40');
  }
  if (value.schemaVersion < 41 && assemblyFixedMates?.some(mate => 'coaxial' in mate)) {
    throw Error('Соосность требует схему 41');
  }
  if (value.schemaVersion < 42 && assemblyFixedMates?.some(mate => 'axialOffset' in mate || 'coaxialAxis' in mate)) {
    throw Error('Осевое смещение требует схему 42');
  }
  if (value.schemaVersion < 43 && assemblyFixedMates?.some(mate => 'coaxialPivot' in mate || 'coaxialAngle' in mate)) {
    throw Error('Поворот вокруг общей оси требует схему 43');
  }
  if (value.schemaVersion < 47 && assemblyFixedMates?.some(mate => 'sliderAxis' in mate)) {
    throw Error('Ползун требует схему 47');
  }
  if (value.schemaVersion < 44 && assemblyFixedMates?.some(mate => 'axialLimits' in mate)) {
    throw Error('Ограничение осевого хода требует схему 44');
  }
  if (value.schemaVersion < 46 && assemblyFixedMates?.some(mate => 'hingeAngle' in mate && 'angularLimits' in mate)) {
    throw Error('Ограничение угла шарнира требует схему 46');
  }
  if (value.schemaVersion < 45 && assemblyFixedMates?.some(mate => 'angularLimits' in mate)) {
    throw Error('Ограничение угла поворота требует схему 45');
  }
  const faceSources = {instances:assemblyInstances??[], bodies:exactModel.bodies};
  for (const mate of assemblyFixedMates??[]) {
    if ('leaderFace' in mate) {
      if (value.schemaVersion < 22) throw Error('Совмещение плоских граней требует схему 22');
      assertAssemblyPlanarFaceSource(faceSources,mate.leaderFace);
      assertAssemblyPlanarFaceSource(faceSources,mate.followerFace);
    }
    if ('coaxial' in mate && mate.cylinderFaces) {
      if (value.schemaVersion < 52) throw Error('Ссылки на цилиндрические грани требуют схему 52');
      assertAssemblyPlanarFaceSource(faceSources,mate.cylinderFaces.leader,'cylindrical');
      assertAssemblyPlanarFaceSource(faceSources,mate.cylinderFaces.follower,'cylindrical');
    }
  }
  resolveAssemblyHierarchy(assemblyInstances??[],assemblyGroups??[],assemblyFixedMates??[]);
  const drawing = value.schemaVersion === 1 ? createDrawingDocument() : validateDrawingDocument(value.drawing);
  if(value.schemaVersion<27){
    const sheetsHaveEdgeDimensions=(sheets:DrawingDocument['sheets'])=>
      sheets.some(sheet=>sheet.entities.some(entity=>entity.dimension?.assemblyEdge));
    if(sheetsHaveEdgeDimensions(drawing.sheets)||drawing.revisions.some(revision=>sheetsHaveEdgeDimensions(revision.sheets))||
       drawing.templates.some(template=>template.entity.dimension?.assemblyEdge)){
      throw Error('Размеры рёбер вида сборки требуют схему 27');
    }
  }
  if(value.schemaVersion<26 && hasAssemblyDrawingView(drawing,'hiddenPaths'))throw Error('Штриховые рёбра вида требуют схему 26');
  if(value.schemaVersion<25 && hasAssemblyDrawingView(drawing,'hideOccluded'))throw Error('Скрытие рёбер вида требует схему 25');
  if(value.schemaVersion<24 && hasAssemblyDrawingView(drawing))throw Error('Виды сборки требуют схему 24');
  if(value.schemaVersion<23 && hasDrawingBomMetadata(drawing))throw Error('Позиции спецификации требуют схему 23');
  return {schemaVersion: sceneSchema(exactModel,assemblyFixedMates,sketchModel,assemblyInstances), ...(hasGroups ? {assemblyGroups}:{}), ...(hasMates ? {assemblyFixedMates}:{}), ...(hasAssembly ? {assemblyInstances}:{}), sketchModel, exactModel, modelAnnotations, drawing, id: value.id, name: value.name, items, modifiedAt: value.modifiedAt};
}
/** Legacy bendcore-items arrays require explicit metadata to avoid identity loss. */
export function parseDocument(json: string, legacy?: LegacyDocumentMetadata): CadDocument {
  let value: unknown;
  try { value = JSON.parse(json); } catch { throw new Error('Invalid document JSON'); }
  if (Array.isArray(value) || (record(value) && value.format === 'bendcore-demo-v1')) {
    if (!legacy) throw new Error('Legacy document requires an id and name');
    return validateDocument({...createDocument(legacy.id, legacy.name), items: Array.isArray(value) ? value : value.items, modifiedAt: legacy.modifiedAt ?? new Date().toISOString()});
  }
  return validateDocument(value);
}
export function serializeDocument(document: CadDocument): string {return JSON.stringify(validateDocument(document), null, 2);}
export function createDocument(id: string, name = 'Без имени'): CadDocument {
  return validateDocument({schemaVersion: DOCUMENT_SCHEMA_VERSION, sketchModel:createSketchModelState(), exactModel: createExactModelState(), modelAnnotations: createModelAnnotationState(), drawing: createDrawingDocument(), id, name, items: [], modifiedAt: new Date().toISOString()});
}
