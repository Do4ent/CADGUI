import {SketchDimensionDialog} from './SketchDimensionDialog';
import {sketchDimensions, editDimension} from './dimensionEdit';
import {SKETCH_TEXT_LIMIT} from './model';
import {MirrorDialog} from './MirrorDialog';
import {mirrorSketch,type MirrorParams} from './mirror';
import {HoleDialog,type HoleDialogProps} from './HoleDialog';
import {createHole,editHole,holeParameters,holeTargets,holeCenter,validateHole,validateHoleEdit,type HoleParams} from './hole';
import {kernelClient} from '../kernel/client';
import type {KernelBodyResult} from '../kernel/types';
import {resolveShell} from './shell';
import {resolveDraft} from './draft';
import type {EdgeModifierFeature, ShellFeature, DraftFeature} from './types';
import {ModifierDialog} from './ModifierDialog';
import {resolveModifier, stageModifiedBody} from './edgeModifier';
import type {ChooseSplitFace, SplitFaceRequest} from '../documents/rebuildPlanarMates';
import {SplitFaceDialog} from './SplitFaceDialog';
import {BooleanTopologyInspector, ChainInspector} from './BooleanTopologyInspector';
import {updateRootFeatureOrder} from './rootFeatureOrder';
import {ExtrusionCapInspector} from './ExtrusionCapInspector';
import {FeatureSuppressionControls} from './FeatureSuppressionControls';
import {planAnchoredFeatureMove,planResetDerivedFeatureOrder,planResetRebuildOrder,planResetRootFeatureOrder,planSiblingFeatureMove} from './featureOrder';
import {terminalModifiers,updateDerivedFeatureOrder,updateRebuildOrder} from './cutGraph';
import {describeSuppressionBranch,planBranchSuppression,planBranchResume} from './suppressionBranch';
import {getFeatureSuppressionEligibility,planFeatureSuppression,planFeatureResume} from './featureSuppression';
import { useEffect, useMemo, useRef, useState } from "react";
import {FeatureHistoryTree} from './FeatureHistoryTree';
import {buildFeatureHistory,cutLabel} from './featureHistory';
import { Dialog } from "../components/dialog/Dialog";
import { ParameterField } from "../components/dialog/ParameterField";
import { TechnicalIcon } from "../components/icons/TechnicalIcon";
import type { ExactModelState } from "../kernel/types";
import type {
  Sketch,
  SketchExtrusion,
  SketchModelState,
  SketchCut,
  SketchRevolution,
  SketchFusion,
  BodyBooleanFeature,
} from "./types";
import {
  profilePoints,
  createRectangleSketch,
  createCircleSketch,
  createArcSketch,
  createMixedSketch,
  solveSketch,
  upsertSketch,
  removeSketch,
  detachMirror,
  removeSketchEdgeModifier,
  removeSketchShell,
  removeSketchDraft,
  removeSketchCut,
  removeSketchRevolution,
  removeSketchFusion,
  removeSketchBodyBoolean,
  sketchRegion,
  revolutionAxis,
  ownedSketchBodyIds,
  validateSketchModelState,
} from "./model";
import { rebuildSketchBodies } from "./rebuild";
import { SketchEditor } from "./SketchEditor";
import { HoleContoursEditor } from "./HoleContoursEditor";
import { CutFeatureTree } from "./CutFeatureTree";
import { RevolutionAxisPreview } from "./RevolutionAxisPreview";
import { FusionDialog, type FusionDraft } from "./FusionDialog";
import {BodyBooleanDialog} from "./BodyBooleanDialog";
import "./sketch.css";
export interface SketchPanelProps {
  state: SketchModelState;
  exactModel: ExactModelState;
  documentId: string;
  revision: object;
  onChange: (nextSketch: SketchModelState, nextExact: ExactModelState, current: () => boolean, choose: ChooseSplitFace) => void | Promise<void>;
  onSelectBody: (bodyId: string) => void;
  revolutionCreateRequest?: number;
  onRevolutionRequestHandled?: () => void;
  bodyBooleanCreateRequest?:{id:number;operation:'common'|'cut'}|null;
  onBodyBooleanRequestHandled?:(id:number)=>void;
  fusionCreateRequest?: number;
  onFusionRequestHandled?: () => void;
}
type Baseline = {
  state: SketchModelState;
  exactModel: ExactModelState;
  documentId: string;
  revision: object;
};
type Session =
  | { kind: "dimension"; source: Sketch; base: Baseline;
      build:(id:string,value:number)=>SketchModelState }
  | { kind: "mirror"; source: Sketch; base: Baseline; defaultName:string;
      build:(params:MirrorParams)=>SketchModelState }
  | { kind: "detachMirror"; sketchId: string; base: Baseline }
  | { kind: "hole"; draft: {id:string;sketchId:string;bodyId:string}; base: Baseline;
      initial?: HoleParams; targets: HoleDialogProps["targets"] }
  | { kind: "sketch"; draft: Sketch; base: Baseline }
  | { kind: "extrusion"; draft: SketchExtrusion; base: Baseline }
  | { kind: "ring"; outer: Sketch; inner: Sketch; base: Baseline }
  | { kind: "delete"; draft: Sketch; base: Baseline }
  | { kind: "cut" | "deleteCut"; draft: SketchCut; base: Baseline }
  | {
      kind: "revolution" | "deleteRevolution";
      draft: SketchRevolution;
      base: Baseline;
    }
  | { kind: "fusion" | "deleteFusion"; draft: SketchFusion; base: Baseline }
  | {kind:"bodyBoolean"|"deleteBodyBoolean";draft:BodyBooleanFeature;base:Baseline};
export function validSketchNumber(raw: string, positive = false) {
  const n = Number(raw);
  return (
    !!raw.trim() &&
    Number.isFinite(n) &&
    Math.abs(n) <= 1e6 &&
    (!positive || n >= 1e-5)
  );
}
export function sketchBaselineMatches(a: Baseline, b: Baseline) {
  return (
    a.state === b.state &&
    a.exactModel === b.exactModel &&
    a.documentId === b.documentId &&
    a.revision === b.revision
  );
}
export function updateSketchDimension(
  draft: Sketch,
  id: string,
  value: number,
): Sketch {
  let next = {
    ...draft,
    constraints: draft.constraints.map((c) =>
      c.id === id && "value" in c ? { ...c, value } : c,
    ),
  };
  try {
    const solved = solveSketch(next);
    if (solved.status !== "inconsistent")
      next = { ...next, points: solved.points };
  } catch {
    /* Keep rejected draft visible for validation. */
  }
  return next;
}
function featureInputs(state: SketchModelState) {
  const suppressed=new Set(state.suppressedFeatures?.map(record=>record.featureId));
  return [
    ...terminalModifiers(state).map(f => ({id: f.id, bodyId: f.bodyId, inputs: [f.sourceBodyId]})),
    ...(state.cuts ?? []).map((c) => ({
      id: c.id,
      bodyId: c.bodyId,
      inputs: [c.targetBodyId],
    })),
    ...[...(state.fusions ?? []),...(state.bodyBooleans??[])].map((f) => ({
      id: f.id,
      bodyId: f.bodyId,
      inputs: [f.aBodyId, f.bBodyId],
    })),
  ].filter(feature=>!suppressed.has(feature.id));
}
export function stageOwnedFeatureRemoval(
  before: SketchModelState,
  next: SketchModelState,
  exactModel: ExactModelState,
) {
  const retained = new Set(ownedSketchBodyIds(next)),
    removed = new Set(
      ownedSketchBodyIds(before).filter((id) => !retained.has(id)),
    ),
    remaining = new Set(featureInputs(next).map((f) => f.id)),
    consumed = new Set(featureInputs(next).flatMap((f) => f.inputs)),
    reveal = new Set(
      featureInputs(before)
        .filter((f) => !remaining.has(f.id))
        .flatMap((f) => f.inputs),
    );
  return {
    state: next,
    exactModel: {
      ...exactModel,
      bodies: exactModel.bodies
        .filter((b) => !removed.has(b.id))
        .map((b) =>
          reveal.has(b.id) && !consumed.has(b.id) ? { ...b, visible: true } : b,
        ),
    },
  };
}
export function stageSketchDeletion(
  state: SketchModelState,
  exactModel: ExactModelState,
  id: string,
) {
  return stageOwnedFeatureRemoval(state, removeSketch(state, id), exactModel);
}
export function stageCutDeletion(
  state: SketchModelState,
  exactModel: ExactModelState,
  id: string,
) {
  return stageOwnedFeatureRemoval(
    state,
    removeSketchCut(state, id),
    exactModel,
  );
}
function stageInputVisibility(
  before: SketchModelState,
  next: SketchModelState,
  exactModel: ExactModelState,
  id: string,
): ExactModelState {
  const prior = featureInputs(before).find((f) => f.id === id)?.inputs ?? [],
    current = featureInputs(next).find((f) => f.id === id)?.inputs ?? [],
    consumed = new Set(featureInputs(next).flatMap((f) => f.inputs));
  if (
    prior.length === current.length &&
    prior.every((value, index) => value === current[index])
  )
    return exactModel;
  return {
    ...exactModel,
    bodies: exactModel.bodies.map((body) =>
      current.includes(body.id)
        ? { ...body, visible: false }
        : prior.includes(body.id) && !consumed.has(body.id)
          ? { ...body, visible: true }
          : body,
    ),
  };
}
export function stageCutVisibility(
  before: SketchModelState,
  next: SketchModelState,
  exactModel: ExactModelState,
  id: string,
) {
  return stageInputVisibility(before, next, exactModel, id);
}
export function stageFusionVisibility(
  before: SketchModelState,
  next: SketchModelState,
  exactModel: ExactModelState,
  id: string,
) {
  return stageInputVisibility(before, next, exactModel, id);
}
export function availableCutTargets(
  state: SketchModelState,
  exactModel: ExactModelState,
  cut?: SketchCut,
) {
  return availableFusionBodies(state,exactModel,cut);
}

export function validRevolutionAngle(raw: string) {
  const n = Number(raw);
  return (
    !!raw.trim() &&
    Number.isFinite(n) &&
    Math.abs(n) >= 0.0001 &&
    Math.abs(n) <= 360
  );
}
export function stageRevolutionDraft(
  state: SketchModelState,
  draft: SketchRevolution,
) {
  const next = structuredClone(state);
  next.revolutions ??= [];
  const index = next.revolutions.findIndex((r) => r.id === draft.id);
  if (index < 0) next.revolutions.push(structuredClone(draft));
  else next.revolutions[index] = structuredClone(draft);
  const validated = validateSketchModelState(updateRebuildOrder(updateRootFeatureOrder(next)));
  revolutionAxis(
    sketchRegion(validated, draft.sketchId),
    draft.axis,
    draft.offset,
    draft.angle,
  );
  return validated;
}
export function stageRevolutionDeletion(
  state: SketchModelState,
  exactModel: ExactModelState,
  id: string,
) {
  return stageOwnedFeatureRemoval(
    state,
    removeSketchRevolution(state, id),
    exactModel,
  );
}
export function stageFusionDeletion(
  state: SketchModelState,
  exactModel: ExactModelState,
  id: string,
) {
  return stageOwnedFeatureRemoval(
    state,
    removeSketchFusion(state, id),
    exactModel,
  );
}
export function stageFusionDraft(state: SketchModelState, draft: SketchFusion) {
  const next = structuredClone(state);
  next.fusions ??= [];
  const index = next.fusions.findIndex((f) => f.id === draft.id);
  if (index < 0) next.fusions.push(structuredClone(draft));
  else next.fusions[index] = structuredClone(draft);
  return validateSketchModelState(updateDerivedFeatureOrder(next));
}
export function stageBodyBooleanDraft(state:SketchModelState,draft:BodyBooleanFeature){const next=structuredClone(state);next.bodyBooleans??=[];const index=next.bodyBooleans.findIndex(f=>f.id===draft.id);if(index<0)next.bodyBooleans.push(structuredClone(draft));else next.bodyBooleans[index]=structuredClone(draft);return validateSketchModelState(updateDerivedFeatureOrder(next));}
export function stageBodyBooleanDeletion(state:SketchModelState,exact:ExactModelState,id:string){return stageOwnedFeatureRemoval(state,removeSketchBodyBoolean(state,id),exact);}
export function availableFusionBodies(
  state: SketchModelState,
  exactModel: ExactModelState,
  feature?: Pick<SketchFusion,"bodyId">,
) {
  const blocked = new Set<string>(feature ? [feature.bodyId] : []);
  for (const modifier of terminalModifiers(state)) blocked.add(modifier.bodyId);
  let changed = true;
  while (changed) {
    changed = false;
    for(const f of featureInputs(state))if(f.inputs.some(id=>blocked.has(id))&&!blocked.has(f.bodyId)){blocked.add(f.bodyId);changed=true;}
  }
  return exactModel.bodies.filter((body) => !blocked.has(body.id));
}
export function SketchPanel({
  state,
  exactModel,
  documentId,
  revision,
  onChange,
  onSelectBody,
  revolutionCreateRequest = 0,
  onRevolutionRequestHandled,
  bodyBooleanCreateRequest=null,
  onBodyBooleanRequestHandled,
  fusionCreateRequest = 0,
  onFusionRequestHandled,
}: SketchPanelProps) {
  type Modifier = EdgeModifierFeature | ShellFeature | DraftFeature;
  const [modifierEdit, setModifierEdit] = useState<{feature: Modifier; revision: object}>();
  const pendingModifier = modifierEdit?.revision === revision ? modifierEdit.feature : undefined;
  const draftSource = pendingModifier && exactModel.bodies.find(body => body.id === pendingModifier.sourceBodyId);
  const isEditing = pendingModifier && terminalModifiers(state).some(f => f.id === pendingModifier.id);

  async function commitModifier(feature: Modifier, result: KernelBodyResult) {
    const editing = terminalModifiers(state).some(f => f.id === feature.id);
    const update = <T extends {id: string},>(items: T[] = [], item: T) =>
      editing ? items.map(f => f.id === item.id ? item : f) : [...items, item];
    const updated = 'angle' in feature
      ? {...state, draftFeatures: update(state.draftFeatures, feature)}
      : 'thickness' in feature
      ? {...state, shellFeatures: update(state.shellFeatures, feature)}
      : {...state, edgeModifiers: update(state.edgeModifiers, feature)};
    const next = stageModifiedBody(exactModel, feature, result, !editing);
    const token = generation.current;
    const valid = () => live.current && token === generation.current && current.current.revision === revision;
    if (!valid()) throw Error('Документ изменился. Повторите проверку.');
    await onChange(updated, next, valid, chooser(token));
    if (live.current && token === generation.current) {
      setModifierEdit(undefined);
      setHistoryId(('angle' in feature ? 'draft:' : 'thickness' in feature ? 'shell:' : 'edge-modifier:') + feature.id);
      setHistoryOnly(true);
      onSelectBody(feature.bodyId);
    }
  }
  const history = useMemo(()=>buildFeatureHistory(state,exactModel),[state,exactModel]);
  const [historyId,setHistoryId]=useState<string|null>(null);
  const [pendingOrderChange,setPendingOrderChange]=useState<
    {kind:'move';base:Baseline;featureId:string;direction:-1|1}
    | {kind:'anchor';base:Baseline;featureId:string;anchorId:string;position:'before'|'after'}
    | {kind:'reset';base:Baseline}
    | {kind:'resetRoot';base:Baseline}
    | {kind:'resetRebuild';base:Baseline}
    | null
  >(null);
  const [historyOnly,setHistoryOnly]=useState(false);
  const [selected, setSelected] = useState<string | null>(null),
    [featureId, setFeatureId] = useState<string | null>(null),
    [cutId, setCutId] = useState<string | null>(null),
    [revolutionId, setRevolutionId] = useState<string | null>(null),
    [fusionId, setFusionId] = useState<string | null>(null),
    [bodyBooleanId,setBodyBooleanId]=useState<string|null>(null),
    [session, setSession] = useState<Session | null>(null),
    [raw, setRaw] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [editorValid, setEditorValid] = useState(true),
    [holesValid, setHolesValid] = useState(true);
  const live = useRef(true),
    generation = useRef(0),
    seenRevolutionRequest = useRef(0),
    seenFusionRequest = useRef(0),
    seenBodyBooleanRequest=useRef(0),
    current = useRef<Baseline>({ state, exactModel, documentId, revision });
  current.current = { state, exactModel, documentId, revision };
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      generation.current++;
    };
  }, []);
  useEffect(() => {
    generation.current++;
    setSession(null);
    setBusy(false);
    setError("");
    setSelected(null);
    setHistoryId(null);setHistoryOnly(false);setPendingOrderChange(null);
    setBodyBooleanId(null);
    setFeatureId(null);
    setCutId(null);
    setRevolutionId(null);
    setFusionId(null);
  }, [documentId]);
  type Prompt = {id: number; request: SplitFaceRequest; choose: (index: number) => void; cancel: () => void};
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const promptId = useRef(0);
  useEffect(() => {
    if (!prompt) return;
    return () => prompt.cancel();
  }, [prompt]);
  useEffect(() => setPrompt(null), [documentId, revision]);
  function chooser(token: number): ChooseSplitFace {
    return request => new Promise<number>((resolve, reject) => {
      const cancel = () => reject(Error('Выбор грани отменён. Изменения не сохранены.'));
      if (!live.current || generation.current !== token || current.current.revision !== revision) {
        cancel();
        return;
      }
      setPrompt({id: ++promptId.current, request, choose: resolve, cancel});
    });
  }
  const modifier = state.edgeModifiers?.find(f => 'edge-modifier:' + f.id === historyId)
    ?? state.draftFeatures?.find(f => 'draft:' + f.id === historyId)
    ?? state.shellFeatures?.find(f => 'shell:' + f.id === historyId);
  const modifierSource = modifier && exactModel.bodies.find(body => body.id === modifier.sourceBodyId);
  const historyFeature=history.nodes.find(node=>node.id===historyId&&node.kind!=='body'&&node.kind!=='sketch'&&node.kind!=='edge-modifier'&&node.kind!=='shell'&&node.kind!=='draft');
  const suppression=useMemo(()=>historyFeature?getFeatureSuppressionEligibility(state,historyFeature.sourceId):null,[state,historyFeature]);
  const suppressionRecord=state.suppressedFeatures?.find(record=>record.featureId===historyFeature?.sourceId);
  const isSuppressed=!!suppressionRecord;
  const branch=useMemo(()=>historyFeature?describeSuppressionBranch(state,historyFeature.sourceId):[],[state,historyFeature]);
  const branchSize=suppressionRecord?.groupId
    ?state.suppressedFeatures!.filter(record=>record.groupId===suppressionRecord.groupId).length
    :branch.length;
  const blockers = terminalModifiers(state);
  const blocksModifier = branch.some(member => blockers.some(f => f.sourceBodyId === member.bodyId));
  const canSuppress=!blocksModifier && (!!suppression?.eligible||!!suppressionRecord?.groupId||
    (branch.length>1&&!branch.some(member=>member.alreadySuppressed)));

  const movableFeature = historyFeature?.status === 'ready' ? historyFeature : null;
  const movableId = movableFeature?.sourceId;
  const movingRoot = movableFeature?.kind === 'extrusion' || movableFeature?.kind === 'revolution';
  const moveUp = useMemo(() => !!movableId && !!planSiblingFeatureMove(state, movableId, -1), [state, movableId]);
  const moveDown = useMemo(() => !!movableId && !!planSiblingFeatureMove(state, movableId, 1), [state, movableId]);

  const hasCustomRebuildOrder = state.featureRebuildOrder !== undefined;
  const hasCustomOrder = !hasCustomRebuildOrder && state.derivedFeatureOrder !== undefined;
  const hasCustomRootOrder = !hasCustomRebuildOrder && state.rootFeatureOrder !== undefined;
  const canResetRootOrder = useMemo(() => hasCustomRootOrder && !!planResetRootFeatureOrder(state), [state, hasCustomRootOrder]);
  const canResetOrder = useMemo(() => hasCustomOrder && !!planResetDerivedFeatureOrder(state), [state, hasCustomOrder]);
  const canResetRebuildOrder = useMemo(() => !!planResetRebuildOrder(state), [state]);

  const anchoredChange = pendingOrderChange?.kind === 'anchor' ? pendingOrderChange : null;
  const anchorTargets = useMemo(() => history.nodes
    .filter(node => ['extrusion', 'revolution', 'cut', 'fusion', 'body-boolean'].includes(node.kind))
    .map((node, index) => ({node, rebuildPosition: index + 1}))
    .filter(({node}) => node.sourceId !== movableId),
  [history, movableId]);
  const hasReadyAnchor = anchorTargets.some(({node}) => node.status === 'ready');
  const showMoveControls = !!movableFeature && (!movingRoot || hasReadyAnchor);
  const anchoredOrder = useMemo(() => anchoredChange && anchoredChange.anchorId
    ? planAnchoredFeatureMove(
      anchoredChange.base.state, anchoredChange.featureId, anchoredChange.anchorId, anchoredChange.position
    )
    : null, [anchoredChange]);

  async function confirmOrderChange() {
    if (!pendingOrderChange || busy || session) return;
    const {base} = pendingOrderChange;
    setPendingOrderChange(null);
    if (!sketchBaselineMatches(base, current.current)) return;
    let next: SketchModelState | null;
    switch (pendingOrderChange.kind) {
      case 'reset':
        next = planResetDerivedFeatureOrder(base.state);
        break;
      case 'resetRoot':
        next = planResetRootFeatureOrder(base.state);
        break;
      case 'resetRebuild':
        next = planResetRebuildOrder(base.state);
        break;
      case 'anchor':
        next = anchoredOrder;
        break;
      case 'move':
        next = planSiblingFeatureMove(base.state, pendingOrderChange.featureId, pendingOrderChange.direction);
        break;
    }
    if (!next) return;
    const token = ++generation.current;
    setBusy(true);
    setError('');
    try {
      const exact = await rebuildSketchBodies(next, base.exactModel);
      if (live.current && generation.current === token && sketchBaselineMatches(base, current.current)) {
        await onChange(next, exact, () => live.current && generation.current === token, chooser(token));
      }
    } catch (cause) {
      if (live.current && generation.current === token) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (live.current && generation.current === token) setBusy(false);
    }
  }

  async function changeSuppression(resume:boolean) {
    if(!historyFeature||!canSuppress||busy||session)return;
    const base=current.current;
    const token=++generation.current;
    setBusy(true);
    setError('');
    try{
      const id=historyFeature.sourceId;
      const records=base.state.suppressedFeatures??[];
      if(suppressionRecord?.groupId||(!resume&&branch.length>1)){
        const resumeBranch=resume&&suppressionRecord?.groupId
          ?planBranchResume(base.state,base.exactModel,suppressionRecord.groupId):null;
        const plan=resumeBranch??planBranchSuppression(base.state,base.exactModel,id);
        let exact=plan.exact;
        if(resumeBranch){
          const rebuilt=await rebuildSketchBodies(plan.state,exact);
          if([...resumeBranch.restored.keys()].some(id=>!rebuilt.bodies.some(body=>body.id===id))){
            throw Error('Не все тела ветви были возобновлены');
          }
          exact={...rebuilt,bodies:rebuilt.bodies.map(body=>({...body,...resumeBranch.restored.get(body.id)}))};
        }
        if(!live.current||generation.current!==token||!sketchBaselineMatches(base,current.current))return;
        await onChange(plan.state,exact, () => live.current && generation.current === token, chooser(token));
        if (!live.current || generation.current !== token) return;
        if(resume&&historyFeature.bodyId)onSelectBody(historyFeature.bodyId);
        return;
      }
      const resumePlan=resume?planFeatureResume(base.state,base.exactModel,records,id):null;
      const plan=resumePlan??planFeatureSuppression(base.state,base.exactModel,records,id);
      const next={...plan.state,suppressedFeatures:plan.records};
      let exact=plan.exact;
      if(resumePlan){
        const {bodyId,...metadata}=resumePlan.restoreOutput;
        const rebuilt=await rebuildSketchBodies(next,exact);
        const output=rebuilt.bodies.find(body=>body.id===bodyId);
        if(!output)throw Error('Возобновлённое тело отсутствует');
        exact={...rebuilt,bodies:rebuilt.bodies.map(body=>body.id===bodyId?{...body,...metadata}:body)};
      }
      if(!live.current||generation.current!==token||!sketchBaselineMatches(base,current.current))return;
      await onChange(next,exact, () => live.current && generation.current === token, chooser(token));
      if (!live.current || generation.current !== token) return;
      if(resume&&historyFeature.bodyId)onSelectBody(historyFeature.bodyId);
    }catch(cause){
      if(live.current&&generation.current===token)setError(cause instanceof Error?cause.message:String(cause));
    }finally{
      if(live.current&&generation.current===token)setBusy(false);
    }
  }
  const bodyBoolean=state.bodyBooleans?.find(f=>f.id===bodyBooleanId);
  const sketch =
    bodyBoolean || historyOnly ? undefined : (state.sketches.find((s) => s.id === selected) || state.sketches[0]);
  const mirrorLink = sketch?.mirrorLink;
  const mirrorSource = mirrorLink && state.sketches.find(item => item.id === mirrorLink.sourceId);
  const mirrorOwner = mirrorLink?.ownerId && state.sketches.find(item => item.id === mirrorLink.ownerId);
  const feature =
    state.extrusions.find(
      (f) => f.id === featureId && f.sketchId === sketch?.id,
    ) || state.extrusions.find((f) => f.sketchId === sketch?.id);
  const holeOptions = useMemo(() => {
    const bodyIds = new Set(exactModel.bodies.map(body => body.id));
    return holeTargets(state).filter(target => bodyIds.has(target.bodyId))
      .sort((a,b) => Number(b.id === feature?.id) - Number(a.id === feature?.id));
  }, [state, exactModel, feature]);
  const hasDimensions = !!sketch && !mirrorLink && sketchDimensions(sketch).length > 0;
  const startDimension = () => {
    if (!sketch || !hasDimensions || busy || session) return;
    generation.current++;
    setError("");
    const base = current.current;
    setSession({
      kind: "dimension", base, source: sketch,
      build: (id, value) => editDimension(base.state, sketch.id, id, value),
    });
  };
  const startMirror = () => {
    if (!sketch || busy || session) return;
    generation.current++;
    setError("");
    const base = current.current;
    const ids = Array.from({length: 1 + (sketch.holes?.length ?? 0)}, () => crypto.randomUUID());
    const names = new Set(base.state.sketches.map(item => item.name.trim().toLowerCase()));
    const stem = sketch.name.slice(0, SKETCH_TEXT_LIMIT - 20).trim() + " · зеркало";
    let defaultName = stem;
    for (let n = 2; names.has(defaultName.toLowerCase()); n++) defaultName = stem + " " + n;
    setSession({
      kind: "mirror", base, source: sketch, defaultName,
      build: params => mirrorSketch(base.state, sketch.id, params, ids),
    });
  };
  const cut =
    (state.cuts ?? []).find(
      (c) => c.id === cutId && c.sketchId === sketch?.id,
    ) || (state.cuts ?? []).find((c) => c.sketchId === sketch?.id);
  const editableHole = (cut?.blindHole || cut?.throughHole) && !sketch?.mirrorLink &&
    !state.suppressedFeatures?.some(record =>
      record.featureId === cut.id || record.featureId === cut.targetCap?.featureId);
  const startHole = (existing?: SketchCut) => {
    if (busy || session || (existing && !editableHole)) return;
    const base = current.current;
    try {
      const initial = existing && holeParameters(base.state,existing.id);
      // Creation requires a terminal extrusion. An edit keeps its existing stock,
      // including when further operations depend on the result.
      const options = initial
        ? base.state.extrusions.filter(target => target.id === initial.featureId)
        : holeOptions;
      const targets = options.map((target,index) => {
        const profile = base.state.sketches.find(item => item.id === target.sketchId);
        const body = base.exactModel.bodies.find(item => item.id === target.bodyId);
        if (!profile || !body) throw Error("Исходное тело отверстия недоступно");
        const outline = profilePoints(profile).map(([x,y]): [number,number] =>
          [x + profile.origin[0], y + profile.origin[1]]);
        return {id:target.id, name:(index+1)+" · "+body.name, outline,
          ...holeCenter(profile), thickness:Math.abs(target.depth), signedDepth:target.depth};
      });
      if (!targets.length) throw Error("Выберите выдавливание для отверстия");
      generation.current++;
      setError("");
      setSession({
        kind:"hole", base, initial, targets,
        draft: existing ?? {id:crypto.randomUUID(), sketchId:crypto.randomUUID(), bodyId:crypto.randomUUID()},
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  const revolution =
    (state.revolutions ?? []).find(
      (r) => r.id === revolutionId && r.sketchId === sketch?.id,
    ) || (state.revolutions ?? []).find((r) => r.sketchId === sketch?.id);
  const fusion = (state.fusions ?? []).find((f) => f.id === fusionId);
  const close = () => {
    generation.current++;
    setSession(null);
    setBusy(false);
    setError("");
    setRaw({});
  };
  const edit = (draft: Sketch) => {
    if (draft.mirrorLink) return;
    generation.current++;
    setRaw({});
    setError("");
    setEditorValid(true);
    setHolesValid(true);
    setSession({
      kind: "sketch",
      draft: structuredClone(draft),
      base: current.current,
    });
  };
  const extrude = (existing?: SketchExtrusion) => {
    if (!sketch) return;
    generation.current++;
    setRaw({ depth: String(existing?.depth ?? 20) });
    setError("");
    setEditorValid(true);
    setHolesValid(true);
    setSession({
      kind: "extrusion",
      draft: existing
        ? structuredClone(existing)
        : {
            id: crypto.randomUUID(),
            sketchId: sketch.id,
            bodyId: crypto.randomUUID(),
            depth: 20,
          },
      base: current.current,
    });
  };
  const editCut = (existing?: SketchCut) => {
    if (!sketch || existing?.throughHole || existing?.countersink || existing?.counterbore || existing?.thread) return;
    generation.current++;
    setRaw({ cutDepth: String(existing?.depth ?? 20) });
    setError("");
    const targets = availableCutTargets(state, exactModel);
    const target = targets.find(b => b.visible) ?? targets[0];
    if (!existing && !target) return;
    setSession({
      kind: "cut",
      draft: existing
        ? structuredClone(existing)
        : {
            id: crypto.randomUUID(),
            sketchId: sketch.id,
            bodyId: crypto.randomUUID(),
            targetBodyId: target?.id ?? "",
            depth: 20,
          },
      base: current.current,
    });
  };
  const revolve = (existing?: SketchRevolution, source = sketch) => {
    if (!source?.closed) {
      setError("Создайте и выберите замкнутый эскиз");
      return;
    }
    generation.current++;
    setBusy(false);
    setRaw({});
    setError("");
    setSession({
      kind: "revolution",
      draft: existing
        ? structuredClone(existing)
        : {
            id: crypto.randomUUID(),
            sketchId: source.id,
            bodyId: crypto.randomUUID(),
            axis: "v",
            offset: 0,
            angle: 360,
          },
      base: current.current,
    });
  };
  const editBodyBoolean=(operation:'common'|'cut',existing?:BodyBooleanFeature)=>{const bodies=availableFusionBodies(state,exactModel,existing);if(!existing&&bodies.length<2){setError('Нужны два точных тела');return;}generation.current++;setBusy(false);setError('');setSession({kind:'bodyBoolean',draft:existing?structuredClone(existing):{id:crypto.randomUUID(),bodyId:crypto.randomUUID(),aBodyId:bodies[0]?.id??'',bBodyId:bodies[1]?.id??'',operation},base:current.current});};
  useEffect(()=>{const request=bodyBooleanCreateRequest;if(!request||request.id<=0||request.id===seenBodyBooleanRequest.current)return;seenBodyBooleanRequest.current=request.id;editBodyBoolean(request.operation);onBodyBooleanRequestHandled?.(request.id);},[bodyBooleanCreateRequest?.id]);
  const removeBodyBoolean=()=>{if(bodyBoolean)void commit({kind:'deleteBodyBoolean',draft:structuredClone(bodyBoolean),base:current.current});};
  const editFusion = (existing?: SketchFusion) => {
    const bodies = availableFusionBodies(state, exactModel, existing);
    if (!existing && bodies.length < 2) {
      setError("Для объединения нужны два доступных точных тела");
      return;
    }
    generation.current++;
    setBusy(false);
    setError("");
    setSession({
      kind: "fusion",
      draft: existing
        ? structuredClone(existing)
        : {
            id: crypto.randomUUID(),
            bodyId: crypto.randomUUID(),
            aBodyId: bodies[0]?.id ?? "",
            bBodyId: bodies[1]?.id ?? "",
          },
      base: current.current,
    });
  };
  useEffect(() => {
    if (revolutionCreateRequest === seenRevolutionRequest.current) return;
    seenRevolutionRequest.current = revolutionCreateRequest;
    if (revolutionCreateRequest > 0) {
      const source = sketch?.closed
        ? sketch
        : state.sketches.find((s) => s.closed);
      if (source) {
        setSelected(source.id);
        revolve(undefined, source);
      } else setError("Создайте и выберите замкнутый эскиз");
      onRevolutionRequestHandled?.();
    }
  }, [revolutionCreateRequest]);
  useEffect(() => {
    if (fusionCreateRequest === seenFusionRequest.current) return;
    seenFusionRequest.current = fusionCreateRequest;
    if (fusionCreateRequest > 0) {
      editFusion();
      onFusionRequestHandled?.();
    }
  }, [fusionCreateRequest]);
  const ring = () => {
    generation.current++;
    setRaw({});
    setError("");
    setEditorValid(true);
    setHolesValid(true);
    const inner = createCircleSketch(crypto.randomUUID(), 2),
      outer = createCircleSketch(crypto.randomUUID(), 5);
    outer.name = "Кольцевой профиль";
    inner.name = "Отверстие кольца";
    outer.holes = [inner.id];
    setSession({ kind: "ring", outer, inner, base: current.current });
  };
  const pendingRing = useMemo(
    () =>
      session?.kind === "ring"
        ? {
            ...session.base.state,
            sketches: [
              ...session.base.state.sketches,
              session.outer,
              session.inner,
            ],
          }
        : null,
    [session],
  );
  const stale =
    !!session && !sketchBaselineMatches(session.base, current.current);
  const errors: string[] = [];
  const changeSketch = (draft: Sketch) => {
    if (session?.kind === "sketch") {
      setSession({ ...session, draft });
      setError("");
    }
  };
  const number = (
    key: string,
    label: string,
    value: number,
    change: (n: number) => void,
    positive = false,
    unit = "мм",
  ) => {
    const valueRaw = raw[key] ?? String(value),
      valid =
        unit === "°"
          ? validRevolutionAngle(valueRaw)
          : validSketchNumber(valueRaw, positive);
    if (!valid) errors.push(label + ": недопустимое число");
    return (
      <div className="sketch-number">
        <ParameterField
          label={label}
          icon={unit === "°" ? "angle" : "length"}
          value={valueRaw}
          unit={unit}
          error={
            valid
              ? undefined
              : unit === "°"
                ? "Модуль угла от 0,0001 до 360°"
                : positive
                  ? "От 0,00001 до 1000000 мм"
                  : "Конечное число от −1000000 до 1000000 мм"
          }
          onChange={(v) => {
            setRaw((old) => ({ ...old, [key]: v }));
            setError("");
            if (
              unit === "°"
                ? validRevolutionAngle(v)
                : validSketchNumber(v, positive)
            )
              change(Number(v));
          }}
        />
      </div>
    );
  };
  let content = null;
  if (session?.kind === "sketch") {
    const draft = session.draft,
      dx = draft.constraints.find((c) => c.kind === "dx" && c.id === "width"),
      dy = draft.constraints.find((c) => c.kind === "dy" && c.id === "height"),
      radius =
        draft.geometry &&
        draft.constraints.find(
          (c) => c.kind === "distance" && c.id === "radius",
        );
    if (!draft.name.trim() || draft.name.length > SKETCH_TEXT_LIMIT)
      errors.push(`Введите название эскиза длиной до ${SKETCH_TEXT_LIMIT} символов`);
    try {
      const solved = solveSketch(draft);
      if (solved.status === "inconsistent")
        errors.push(solved.message || "Противоречивые ограничения");
      upsertSketch(session.base.state, draft);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
    const dimension = (id: string, value: number) =>
      changeSketch(updateSketchDimension(draft, id, value));
    const hasLinkedCopies = session.base.state.sketches.some(item => item.mirrorLink?.sourceId === draft.id && !item.mirrorLink.ownerId);
    content = (
      <>
        <label className="sketch-field">
          <span>
            <i aria-hidden="true">
              <TechnicalIcon kind="material" />
            </i>
            Название эскиза
          </span>
          <input
            value={draft.name}
            maxLength={SKETCH_TEXT_LIMIT}
            onChange={(e) => changeSketch({ ...draft, name: e.target.value })}
          />
        </label>
        <label className="sketch-field">
          <span>
            <i aria-hidden="true">
              <TechnicalIcon kind="direction" />
            </i>
            Плоскость
          </span>
          <select
            aria-label="Плоскость"
            value={draft.plane}
            onChange={(e) =>
              changeSketch({
                ...draft,
                plane: e.target.value as Sketch["plane"],
              })
            }
          >
            <option>XY</option>
            <option>XZ</option>
            <option>YZ</option>
          </select>
        </label>
        <div className="sketch-fields">
          {(["X", "Y", "Z"] as const).map((axis, index) => (
            <div key={axis}>
              {number(
                "origin" + axis,
                "Начало " + axis,
                draft.origin[index],
                (v) => {
                  const origin = [...draft.origin] as Sketch["origin"];
                  origin[index] = v;
                  changeSketch({ ...draft, origin });
                },
              )}
            </div>
          ))}
          {dx &&
            "value" in dx &&
            number(
              "width",
              draft.geometry?.kind === "mixed"
                ? "Длина прямой части"
                : "Ширина эскиза",
              Math.abs(dx.value),
              (v) => dimension(dx.id, dx.value < 0 ? -v : v),
              true,
            )}
          {dy &&
            "value" in dy &&
            number(
              "height",
              "Высота эскиза",
              Math.abs(dy.value),
              (v) => dimension(dy.id, dy.value < 0 ? -v : v),
              true,
            )}
          {radius &&
            "value" in radius &&
            number(
              "radius",
              "Радиус эскиза",
              radius.value,
              (v) => dimension(radius.id, v),
              true,
            )}
        </div>
        <p className="sketch-scope">
          Нормали: XY → +Z; XZ → −Y; YZ → +X. Окружность образует диск;
          замкнутая дуга — сектор. Открытая дуга не выдавливается. Смешанный
          контур — один замкнутый профиль из прямых и дуг; отверстия задаются
          отдельными исходными профилями; прямые и дуги передаются в Open
          CASCADE без замены полилинией.
        </p>
        <SketchEditor
          onValidityChange={setEditorValid}
          sketch={draft}
          onChange={(next) => {
            setRaw({});
            changeSketch(next);
          }}
          disabled={busy || stale}
        />
        {hasLinkedCopies && <p>Чтобы изменить состав внутренних контуров, разорвите связи с зеркальными копиями.</p>}
        <HoleContoursEditor
          sketch={draft}
          state={session.base.state}
          onChange={changeSketch}
          onValidityChange={setHolesValid}
          disabled={busy || stale || hasLinkedCopies}
        />
      </>
    );
  } else if (session?.kind === "extrusion") {
    content = (
      <>
        {number("depth", "Глубина выдавливания", session.draft.depth, (n) =>
          setSession({ ...session, draft: { ...session.draft, depth: n } }),
        )}
        <p>
          Положительная и отрицательная глубина задают направление по нормали
          плоскости. Исходный эскиз сохраняется.
        </p>
      </>
    );
    if (Math.abs(Number(raw.depth)) < 1e-5)
      errors.push("Глубина должна быть ненулевой, модуль от 0,00001 мм");
  }
  if (session?.kind === "ring") {
    const outerRadius = session.outer.constraints.find(
        (c) => c.id === "radius",
      ),
      innerRadius = session.inner.constraints.find((c) => c.id === "radius");
    const ro = outerRadius && "value" in outerRadius ? outerRadius.value : 5,
      ri = innerRadius && "value" in innerRadius ? innerRadius.value : 2;
    content = (
      <>
        <label className="sketch-field">
          <span>
            <i aria-hidden="true">
              <TechnicalIcon kind="material" />
            </i>
            Название эскиза
          </span>
          <input
            maxLength={SKETCH_TEXT_LIMIT}
            value={session.outer.name}
            onChange={(e) =>
              setSession({
                ...session,
                outer: { ...session.outer, name: e.target.value },
              })
            }
          />
        </label>
        <label className="sketch-field">
          <span>
            <i aria-hidden="true">
              <TechnicalIcon kind="direction" />
            </i>
            Плоскость
          </span>
          <select
            aria-label="Плоскость"
            value={session.outer.plane}
            onChange={(e) => {
              const plane = e.target.value as Sketch["plane"];
              setSession({
                ...session,
                outer: { ...session.outer, plane },
                inner: { ...session.inner, plane },
              });
            }}
          >
            <option>XY</option>
            <option>XZ</option>
            <option>YZ</option>
          </select>
        </label>
        <div className="sketch-fields">
          {number(
            "outerRadius",
            "Радиус эскиза",
            ro,
            (n) =>
              setSession({
                ...session,
                outer: updateSketchDimension(session.outer, "radius", n),
              }),
            true,
          )}
          {number(
            "innerRadius",
            "Радиус отверстия",
            ri,
            (n) =>
              setSession({
                ...session,
                inner: updateSketchDimension(session.inner, "radius", n),
              }),
            true,
          )}
        </div>
        <p>
          Внешний и внутренний исходные профили находятся в общей плоскости.
          Выдавливание создаётся отдельно.
        </p>
        <SketchEditor
          sketch={session.outer}
          onChange={(outer) => {
            setRaw({});
            setSession({ ...session, outer });
          }}
          onValidityChange={setEditorValid}
          disabled={busy || stale}
        />
        <HoleContoursEditor
          sketch={session.outer}
          state={pendingRing!}
          onChange={(outer) => setSession({ ...session, outer })}
          onValidityChange={setHolesValid}
          disabled={busy || stale}
        />
      </>
    );
    if (!session.outer.name.trim() || session.outer.name.length > SKETCH_TEXT_LIMIT)
      errors.push("Введите название профиля");
    if (ri >= ro)
      errors.push("Радиус отверстия должен быть меньше внешнего радиуса");
    try {
      validateSketchModelState({
        ...session.base.state,
        sketches: [
          ...session.base.state.sketches,
          session.outer,
          session.inner,
        ],
      });
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  } else if (session?.kind === "delete") {
    content = (
      <p>
        Удалить эскиз «{session.draft.name}» и результаты зависимых операций?
        Ссылки на него как на отверстие будут удалены, оставшиеся тела будут
        пересчитаны до сохранения.
        {session.base.state.sketches.some(item => item.mirrorLink?.sourceId === session.draft.id) &&
          " Связанные зеркальные копии сохранят текущую геометрию и станут независимыми."}
      </p>
    );
  }
  if (session?.kind === "cut") {
    const targets = availableCutTargets(
      session.base.state,
      session.base.exactModel,
      session.base.state.cuts?.find((c) => c.id === session.draft.id),
    );
    const {state: baseState} = session.base;
    const sourcePlane = baseState.sketches.find(item => item.id === session.draft.sketchId)?.plane;
    const targetExtrusion = baseState.extrusions.find(item => item.bodyId === session.draft.targetBodyId);
    const hasCapSupport = targetExtrusion && sourcePlane
      && baseState.sketches.some(item => item.id === targetExtrusion.sketchId && item.plane === sourcePlane)
      && !baseState.suppressedFeatures?.some(item => item.featureId === targetExtrusion.id);
    const usesCap = session.draft.targetCap !== undefined;
    content = (
      <>
        <label className="sketch-field">
          <span>
            <i aria-hidden="true">
              <TechnicalIcon kind="material" />
            </i>
            Исходное тело
          </span>
          <select
            aria-label="Исходное тело"
            disabled={session.draft.blindHole}
            value={session.draft.targetBodyId}
            onChange={(e) => {
              setError("");
              const {targetCap, ...draft} = session.draft;
              setSession({
                ...session,
                draft: {...draft, targetBodyId: e.target.value},
              });
            }}
          >
            {targets.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        {hasCapSupport && <label className="sketch-field">
          <span><i aria-hidden="true"><TechnicalIcon kind="direction" /></i>Опора вырезания</span>
          <select aria-label="Опора вырезания" value={session.draft.targetCap?.role ?? ""}
            onChange={event => {
              setError("");
              const {targetCap, ...draft} = session.draft;
              const role = event.target.value;
              setSession({...session, draft: role === "start-cap" || role === "end-cap"
                ? {...draft, targetCap: {featureId: targetExtrusion.id, role}}
                : draft});
            }}>
            {!session.draft.blindHole && <option value="">Плоскость эскиза</option>}
            <option value="start-cap">Начальная грань выдавливания</option>
            <option value="end-cap">Конечная грань выдавливания</option>
          </select>
        </label>}
        {number("cutDepth", "Глубина вырезания", session.draft.depth, (depth) =>
          setSession({ ...session, draft: { ...session.draft, depth } }),
          usesCap,
        )}
        {usesCap
          ? <p>Глубина отсчитывается от выбранной грани внутрь тела. При перестроении вырез следует за гранью.</p>
          : <p>
            Конечное вырезание на заданную глубину по нормали плоскости эскиза.
            Отрицательное значение меняет направление; сквозное вырезание
            автоматически не определяется. Исходное тело сохраняется, отдельное
            тело инструмента не создаётся.
          </p>}
      </>
    );
    if (!targets.some((b) => b.id === session.draft.targetBodyId))
      errors.push(
        "Выберите существующее исходное тело без циклической зависимости",
      );
    if (session.draft.blindHole && targetExtrusion && session.draft.depth >= Math.abs(targetExtrusion.depth))
      errors.push("Глубина глухого отверстия должна быть меньше толщины детали");
    if (usesCap && !hasCapSupport) errors.push("Выберите доступную грань выдавливания");
    if (!usesCap && Math.abs(Number(raw.cutDepth)) < 1e-5)
      errors.push(
        "Глубина вырезания должна быть ненулевой, модуль от 0,00001 мм",
      );
  }
  if (session?.kind === "revolution") {
    const source = session.base.state.sketches.find(
      (s) => s.id === session.draft.sketchId,
    );
    content = (
      <>
        <label className="sketch-field">
          <span>
            <i aria-hidden="true">
              <TechnicalIcon kind="direction" />
            </i>
            Ось вращения
          </span>
          <select
            aria-label="Ось вращения"
            value={session.draft.axis}
            onChange={(e) => {
              setError("");
              setSession({
                ...session,
                draft: { ...session.draft, axis: e.target.value as "u" | "v" },
              });
            }}
          >
            <option value="u">U — горизонтальная ось профиля</option>
            <option value="v">V — вертикальная ось профиля</option>
          </select>
        </label>
        {number("axisOffset", "Смещение оси", session.draft.offset, (offset) =>
          setSession({ ...session, draft: { ...session.draft, offset } }),
        )}
        {number(
          "revolutionAngle",
          "Угол вращения",
          session.draft.angle,
          (angle) =>
            setSession({ ...session, draft: { ...session.draft, angle } }),
          false,
          "°",
        )}
        <p>
          Знаковый угол задаёт направление вращения вокруг положительной оси U
          или V. Профиль должен находиться с одной стороны оси. Допускается
          контакт отрезка или конца дуги с осью; внутреннее касание кривой не
          поддерживается.
        </p>
        {source && (
          <RevolutionAxisPreview
            sketch={source}
            state={session.base.state}
            axis={session.draft.axis}
            offset={session.draft.offset}
            angle={session.draft.angle}
            disabled={busy || stale}
          />
        )}
      </>
    );
    try {
      stageRevolutionDraft(session.base.state, session.draft);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  const commit = async (override?: Session, params?: HoleParams | MirrorParams | {dimensionId:string; value:number}) => {
    const active = override ?? session;
    if (
      !active ||
      busy ||
      !sketchBaselineMatches(active.base, current.current) ||
      (!override && errors.length) ||
      ((active.kind === "sketch" || active.kind === "ring") &&
        (!editorValid || !holesValid))
    )
      return;
    const captured = active,
      token = ++generation.current,
      change = onChange;
    setBusy(true);
    setError("");
    try {
      let next: SketchModelState;
      const deletion =
        captured.kind === "delete"
          ? stageSketchDeletion(
              captured.base.state,
              captured.base.exactModel,
              captured.draft.id,
            )
          : captured.kind === "deleteCut"
            ? stageCutDeletion(
                captured.base.state,
                captured.base.exactModel,
                captured.draft.id,
              )
            : captured.kind === "deleteRevolution"
              ? stageRevolutionDeletion(
                  captured.base.state,
                  captured.base.exactModel,
                  captured.draft.id,
                )
              : captured.kind === "deleteFusion"
                ? stageFusionDeletion(
                    captured.base.state,
                    captured.base.exactModel,
                    captured.draft.id,
                  )
                : captured.kind === "deleteBodyBoolean" ? stageBodyBooleanDeletion(captured.base.state,captured.base.exactModel,captured.draft.id) : null;
      if (captured.kind === "sketch") {
        const solved = solveSketch(captured.draft);
        if (solved.status === "inconsistent")
          throw Error(solved.message || "Противоречивые ограничения");
        next = upsertSketch(captured.base.state, {
          ...captured.draft,
          points: solved.points,
        });
      } else if (captured.kind === "ring") {
        next = validateSketchModelState({
          ...captured.base.state,
          sketches: [
            ...captured.base.state.sketches,
            captured.outer,
            { ...captured.inner, name: captured.outer.name.slice(0, SKETCH_TEXT_LIMIT - " · отверстие".length) + " · отверстие" },
          ],
        });
      } else if (
        captured.kind === "delete" ||
        captured.kind === "deleteCut" ||
        captured.kind === "deleteRevolution" ||
        captured.kind === "deleteFusion" || captured.kind === "deleteBodyBoolean"
      ) {
        next = deletion!.state;
      } else if (captured.kind === "revolution") {
        next = stageRevolutionDraft(captured.base.state, captured.draft);
      } else if(captured.kind === "bodyBoolean"){next=stageBodyBooleanDraft(captured.base.state,captured.draft);
      } else if (captured.kind === "fusion") {
        next = stageFusionDraft(captured.base.state, captured.draft);
      } else if (captured.kind === "dimension") {
        if (!params || !("dimensionId" in params)) throw Error("Выберите размер эскиза");
        next = captured.build(params.dimensionId, params.value);
      } else if (captured.kind === "mirror") {
        if (!params || !("axis" in params)) throw Error("Выберите ось отражения");
        next = captured.build(params);
      } else if (captured.kind === "detachMirror") {
        next = detachMirror(captured.base.state, captured.sketchId);
      } else if (captured.kind === "hole") {
        if (!params || !("diameter" in params)) throw Error("Укажите параметры отверстия");
        next = captured.initial
          ? editHole(captured.base.state, captured.draft.id, params)
          : createHole(captured.base.state, params, {
              sketchId: captured.draft.sketchId, cutId: captured.draft.id, bodyId: captured.draft.bodyId,
            });
      } else if (captured.kind === "cut") {
        next = structuredClone(captured.base.state);
        next.cuts ??= [];
        const index = next.cuts.findIndex((c) => c.id === captured.draft.id);
        if (index < 0) next.cuts.push(captured.draft);
        else next.cuts[index] = captured.draft;
        next = validateSketchModelState(updateDerivedFeatureOrder(next));
      } else if (captured.kind === "extrusion") {
        next = structuredClone(captured.base.state);
        const index = next.extrusions.findIndex(
          (f) => f.id === captured.draft.id,
        );
        if (index < 0) next.extrusions.push(captured.draft);
        else next.extrusions[index] = captured.draft;
        next = updateRebuildOrder(updateRootFeatureOrder(next));
      } else throw Error("Неизвестная операция эскиза");
      let baseExact = deletion?.exactModel ?? captured.base.exactModel;
      if (captured.kind === "cut" || captured.kind === "hole")
        baseExact = stageCutVisibility(
          captured.base.state,
          next,
          baseExact,
          captured.draft.id,
        );
      if (captured.kind === "fusion" || captured.kind === "bodyBoolean")
        baseExact = stageFusionVisibility(
          captured.base.state,
          next,
          baseExact,
          captured.draft.id,
        );
      // Creating or detaching a mirror leaves existing geometry unchanged.
      const exact = captured.kind === "mirror" || captured.kind === "detachMirror"
        ? baseExact : await rebuildSketchBodies(next, baseExact);
      if (
        !live.current ||
        generation.current !== token ||
        !sketchBaselineMatches(captured.base, current.current)
      )
        return;
      await change(next, exact, () => live.current && generation.current === token, chooser(token));
      if (!live.current || generation.current !== token) return;
      setHistoryId(null);
      setHistoryOnly(captured.kind==='fusion'||captured.kind==='bodyBoolean');
      if(captured.kind==='sketch'||captured.kind==='ring'||captured.kind==='dimension'||captured.kind==='mirror'){
        setFeatureId(null);setCutId(null);setRevolutionId(null);setFusionId(null);setBodyBooleanId(null);
      }
      if(captured.kind!=="bodyBoolean")setBodyBooleanId(null);
      if (captured.kind === "sketch") setSelected(captured.draft.id);
      else if (captured.kind === "ring") setSelected(captured.outer.id);
      else if (captured.kind === "dimension") setSelected(captured.source.id);
      else if (captured.kind === "mirror") setSelected(next.sketches[captured.base.state.sketches.length].id);
      else if (captured.kind === "detachMirror") setSelected(captured.sketchId);
      else if (
        captured.kind === "delete" ||
        captured.kind === "deleteCut" ||
        captured.kind === "deleteRevolution" ||
        captured.kind === "deleteFusion" || captured.kind === "deleteBodyBoolean"
      ) {
        setRevolutionId(null);
        setFusionId(null);
        if (captured.kind === "delete") setSelected(null);
        setFeatureId(null);
        setCutId(null);
      } else if (captured.kind === "revolution") {
        setRevolutionId(captured.draft.id);
        setCutId(null);
        setFusionId(null);
        setFeatureId(null);
        onSelectBody(captured.draft.bodyId);
      } else if(captured.kind === "bodyBoolean"){setBodyBooleanId(captured.draft.id);setFusionId(null);setCutId(null);setFeatureId(null);setRevolutionId(null);onSelectBody(captured.draft.bodyId);
      } else if (captured.kind === "fusion") {
        setFusionId(captured.draft.id);
        setCutId(null);
        setRevolutionId(null);
        setFeatureId(null);
        onSelectBody(captured.draft.bodyId);
      } else if (captured.kind === "cut" || captured.kind === "hole") {
        if (captured.kind === "hole") {
          setSelected(captured.draft.sketchId);
          setRevolutionId(null);
        }
        setCutId(captured.draft.id);
        setFusionId(null);
        setFeatureId(null);
        onSelectBody(captured.draft.bodyId);
      } else {
        setFeatureId(captured.draft.id);
        onSelectBody(captured.draft.bodyId);
      }
      setSession(null);
      setRaw({});
    } catch (e) {
      if (live.current && generation.current === token)
        setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (live.current && generation.current === token) setBusy(false);
    }
  };
  const remove = () => {
    if (!sketch || sketch.mirrorLink?.ownerId) return;
    generation.current++;
    setError("");
    const deletion: Session = {
      kind: "delete",
      draft: structuredClone(sketch),
      base: current.current,
    };
    if (state.sketches.some((s) => s.holes?.includes(sketch.id)))
      setSession(deletion);
    else void commit(deletion);
  };
  const removeCut = () => {
    if (!cut) return;
    generation.current++;
    setError("");
    void commit({
      kind: "deleteCut",
      draft: structuredClone(cut),
      base: current.current,
    });
  };
  const removeRevolution = () => {
    if (!revolution) return;
    generation.current++;
    setError("");
    void commit({
      kind: "deleteRevolution",
      draft: structuredClone(revolution),
      base: current.current,
    });
  };
  const removeFusion = () => {
    if (!fusion) return;
    generation.current++;
    setError("");
    void commit({
      kind: "deleteFusion",
      draft: structuredClone(fusion),
      base: current.current,
    });
  };
  const button = (
    text: string,
    action: () => void,
    disabled = false,
    curve?: "circle" | "arc" | "mixed",
    workspaceAction?: "sketch" | "extrude" | "hole" | "mirror" | "dimension",
  ) => (
    <button type="button" data-workspace-action={workspaceAction} disabled={disabled || busy} onClick={action}>
      <i aria-hidden="true">
        {curve ? (
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            fill="none"
            strokeWidth="1.6"
          >
            {curve === "mixed" ? (
              <path
                d="M7 4h6a6 6 0 0 1 0 12H7a6 6 0 0 1 0-12Z"
                stroke="#2378e8"
              />
            ) : curve === "circle" ? (
              <circle cx="10" cy="10" r="7" stroke="#2378e8" />
            ) : (
              <path d="M3 10a7 7 0 0 1 14 0L10 10Z" stroke="#2378e8" />
            )}
            <path d="M10 10h7" stroke="#e54b4b" />
            <circle cx="10" cy="10" r="1.4" fill="#18a66a" />
          </svg>
        ) : (
          <TechnicalIcon kind="profile" size={16} />
        )}
      </i>
      {text}
    </button>
  );
  return (
    <section className="sketch-panel" aria-label="Эскизы и выдавливания">
      <h3>Эскизы и выдавливания</h3>
      <FeatureHistoryTree history={history} selectedId={historyId} disabled={busy||!!session} onSelect={(id,bodyId)=>{
        const node=history.nodes.find(candidate=>candidate.id===id);if(!node)return;
        setHistoryId(id);setHistoryOnly(!node.sketchId&&node.kind!=='sketch');setFeatureId(null);setRevolutionId(null);setCutId(null);setFusionId(null);setBodyBooleanId(null);
        if(node.kind==='sketch')setSelected(node.sourceId);
        else if(node.kind==='extrusion'){setFeatureId(node.sourceId);if(node.sketchId)setSelected(node.sketchId);}
        else if(node.kind==='revolution'){setRevolutionId(node.sourceId);if(node.sketchId)setSelected(node.sketchId);}
        else if(node.kind==='cut'){setCutId(node.sourceId);if(node.sketchId)setSelected(node.sketchId);}
        else if(node.kind==='fusion')setFusionId(node.sourceId);
        else if(node.kind==='body-boolean')setBodyBooleanId(node.sourceId);
        if(bodyId&&exactModel.bodies.some(body=>body.id===bodyId))onSelectBody(bodyId);
      }}/>
      {(showMoveControls||hasCustomOrder||hasCustomRootOrder||hasCustomRebuildOrder)&&<section className="feature-suppression-controls" aria-label="Порядок перестроения">
        {showMoveControls&&movableFeature&&<>
          <p>Операцию можно переместить с учётом зависимостей и положения подавленных операций.</p>
          <button type="button" disabled={!moveUp||busy||!!session} onClick={()=>setPendingOrderChange({kind:'move',base:current.current,featureId:movableFeature.sourceId,direction:-1})}>Переместить раньше</button>
          <button type="button" disabled={!moveDown||busy||!!session} onClick={()=>setPendingOrderChange({kind:'move',base:current.current,featureId:movableFeature.sourceId,direction:1})}>Переместить позже</button>
          <button type="button" disabled={!hasReadyAnchor||busy||!!session}
            onClick={()=>setPendingOrderChange({
              kind:'anchor',base:current.current,featureId:movableFeature.sourceId,anchorId:'',position:'before'
            })}>Переместить к операции…</button>
        </>}
        {hasCustomRebuildOrder&&<>
          <button type="button" disabled={!canResetRebuildOrder||busy||!!session}
            onClick={()=>setPendingOrderChange({kind:'resetRebuild',base:current.current})}>Сбросить общий порядок</button>
          {!canResetRebuildOrder&&<p>Возобновите подавленные операции, чьё положение изменится при сбросе общего порядка.</p>}
        </>}
        {hasCustomOrder&&<>
          <button type="button" disabled={!canResetOrder||busy||!!session} onClick={()=>setPendingOrderChange({kind:'reset',base:current.current})}>Сбросить порядок</button>
          {!canResetOrder&&<p>Возобновите подавленные операции, чтобы изменить их положение в порядке перестроения.</p>}
        </>}
        {hasCustomRootOrder&&<>
          <button type="button" disabled={!canResetRootOrder||busy||!!session}
            onClick={()=>setPendingOrderChange({kind:'resetRoot',base:current.current})}>Сбросить порядок выдавливаний и вращений</button>
          {!canResetRootOrder&&<p>Возобновите подавленные выдавливания или вращения, чтобы сбросить их порядок.</p>}
        </>}
      </section>}
      {anchoredChange&&<Dialog open title="Перемещение операции" confirmLabel="Перестроить"
        confirmDisabled={busy||!!session||!anchoredOrder||!sketchBaselineMatches(anchoredChange.base,current.current)}
        onConfirm={()=>void confirmOrderChange()} onCancel={()=>setPendingOrderChange(null)}>
        <label className="sketch-field">
          <span><i aria-hidden="true"><TechnicalIcon kind="profile" /></i>Целевая операция</span>
          <select aria-label="Целевая операция" value={anchoredChange.anchorId} onChange={event=>setPendingOrderChange({
            ...anchoredChange,anchorId:event.target.value
          })}>
            <option value="">Выберите операцию</option>
            {anchorTargets.map(({node,rebuildPosition})=>(
              <option key={node.id} value={node.sourceId} disabled={node.status!=='ready'}>{rebuildPosition}. {node.label}</option>
            ))}
          </select>
        </label>
        <label className="sketch-field">
          <span><i aria-hidden="true"><TechnicalIcon kind="direction" /></i>Положение</span>
          <select aria-label="Положение" value={anchoredChange.position} onChange={event=>setPendingOrderChange({
            ...anchoredChange,position:event.target.value==='after'?'after':'before'
          })}>
            <option value="before">Перед</option>
            <option value="after">После</option>
          </select>
        </label>
        {anchoredChange.anchorId&&!anchoredOrder&&
          <p role="status">Эта позиция совпадает с текущей или недоступна из-за зависимостей либо подавления. Выберите другую позицию.</p>}
      </Dialog>}
      {pendingOrderChange&&pendingOrderChange.kind!=='anchor'&&<Dialog open title={pendingOrderChange.kind==='resetRebuild'?"Сброс общего порядка"
          :pendingOrderChange.kind==='resetRoot'?"Сброс порядка выдавливаний и вращений"
          :pendingOrderChange.kind==='reset'?"Сброс порядка перестроения":"Изменение порядка перестроения"} confirmLabel="Перестроить"
        confirmDisabled={busy||!!session||!sketchBaselineMatches(pendingOrderChange.base,current.current)}
        onConfirm={()=>void confirmOrderChange()} onCancel={()=>setPendingOrderChange(null)}>
        <p>{pendingOrderChange.kind==='resetRebuild'
          ? "Сначала будут перестраиваться выдавливания и вращения, затем вырезы, объединения и булевы операции. Порядок внутри каждой группы будет восстановлен."
          : pendingOrderChange.kind==='reset'
            ? "Будет восстановлен порядок по типам и зависимостям операций. Исходные тела и связи сохранятся."
            : pendingOrderChange.kind==='resetRoot'
              ? "Выдавливания снова будут перестраиваться перед вращениями. Исходные тела и связи сохранятся."
              : "Соседние операции поменяются местами. Исходные тела и связи сохранятся."}</p>
      </Dialog>}
      {modifier && modifierSource && <section className="feature-suppression-controls"
        aria-label={'angle' in modifier ? 'Уклон' : 'thickness' in modifier ? 'Оболочка' : 'Обработка ребра'}>
        {button('angle' in modifier ? 'Изменить уклон' : 'thickness' in modifier ? 'Изменить оболочку'
          : modifier.kind === 'fillet' ? 'Изменить скругление' : 'Изменить фаску',
          () => setModifierEdit({feature: modifier, revision}), !!session)}
        {button('angle' in modifier ? 'Удалить уклон' : 'thickness' in modifier ? 'Удалить оболочку'
          : 'Удалить обработку ребра', async () => {
          try {
            const remove = 'angle' in modifier ? removeSketchDraft
              : 'thickness' in modifier ? removeSketchShell : removeSketchEdgeModifier;
            const next = stageOwnedFeatureRemoval(state, remove(state, modifier.id), exactModel);
            const token = generation.current;
            await onChange(next.state, next.exactModel, () => live.current && generation.current === token, chooser(token));
            setHistoryId(null);
            onSelectBody(modifier.sourceBodyId);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
          }
        }, !!session)}
      </section>}
      {pendingModifier && draftSource && ('angle' in pendingModifier ? <ModifierDialog
        kind="draft" initialOption={pendingModifier.neutralRole}
        initialSize={isEditing ? pendingModifier.angle : undefined}
        bodyName={draftSource.name} targetLabel={`Боковая грань ${pendingModifier.startId} → ${pendingModifier.endId}`}
        onCancel={() => setModifierEdit(undefined)}
        preview={(angle, neutralRole) => resolveDraft(state, exactModel, {...pendingModifier, angle, neutralRole}, kernelClient)}
        onConfirm={(result, angle, neutralRole) => commitModifier({...pendingModifier, angle, neutralRole}, result)} />
        : 'thickness' in pendingModifier ? <ModifierDialog
          kind="shell" initialOption={pendingModifier.direction}
          initialSize={isEditing ? pendingModifier.thickness : undefined}
          bodyName={draftSource.name}
          targetLabel={pendingModifier.role === 'start-cap' ? 'Удалить начальную грань' : 'Удалить конечную грань'}
          onCancel={() => setModifierEdit(undefined)}
          preview={(thickness, direction) => resolveShell(state, exactModel, {...pendingModifier, thickness, direction}, kernelClient)}
          onConfirm={(result, thickness, direction) => commitModifier({...pendingModifier, thickness, direction}, result)} />
        : <ModifierDialog kind={pendingModifier.kind} initialSize={pendingModifier.size} bodyName={draftSource.name}
          targetLabel="Связанное ребро" onCancel={() => setModifierEdit(undefined)}
          preview={size => resolveModifier(state, exactModel, {...pendingModifier, size}, kernelClient)}
          onConfirm={(result, size) => commitModifier({...pendingModifier, size}, result)} />)}
      {historyFeature&&suppression&&<FeatureSuppressionControls
        featureId={historyFeature.id}
        featureName={historyFeature.label}
        eligible={canSuppress&&historyFeature.status!=='broken'&&!session}
        suppressed={isSuppressed}
        reason={blocksModifier ? 'Сначала удалите зависимую операцию изменения формы' : canSuppress?undefined:branch.length>1?'В ветви уже есть подавленная операция':suppression.reason}
        branchSize={branchSize}
        busy={busy}
        onSuppress={()=>void changeSuppression(false)}
        onResume={()=>void changeSuppression(true)}
      />}
      {(historyFeature?.kind === 'cut' || (historyFeature?.kind === 'extrusion' &&
        state.sketches.some(s => s.id === historyFeature.sketchId && s.closed && !s.geometry))) &&
        !isSuppressed && <ChainInspector
        key={'chain:' + historyFeature.sourceId} featureId={historyFeature.sourceId} state={state} exact={exactModel} revision={revision} onCommit={commitModifier}
        disabled={busy || !!session || !exactModel.bodies.some(body => body.id === historyFeature.bodyId)} />}
      {(historyFeature?.kind === 'fusion' || historyFeature?.kind === 'body-boolean') && !isSuppressed &&
        <BooleanTopologyInspector key={'topology:' + historyFeature.sourceId} featureId={historyFeature.sourceId} state={state} exact={exactModel} revision={revision} onCommit={commitModifier}/>}
      {historyFeature?.kind === 'extrusion' && <ExtrusionCapInspector
        onDraft={busy || session ? undefined : (edge, sourceBodyId) => setModifierEdit({revision, feature: {
          id: crypto.randomUUID(), bodyId: crypto.randomUUID(), ...edge, sourceBodyId, neutralRole: 'start-cap', angle: 5,
        }})}
        onShell={busy || session ? undefined : (role, sourceBodyId) => setModifierEdit({revision, feature: {
          id: crypto.randomUUID(), bodyId: crypto.randomUUID(), role, sourceBodyId, direction: 'inward', thickness: 1,
        }})}
        key={'caps:' + historyFeature.sourceId}
        featureId={historyFeature.sourceId}
        state={state}
        exact={exactModel}
      />}
      <p>Параметрические профили · мм · выдавливание Open CASCADE</p>
      <p className="sketch-scope">
        Линейные ограничения, расстояния, равные длины, углы и касательность
        прямой к дуге; ограниченный численный решатель. Общий набор ограничений
        CAD пока не поддерживается.
      </p>
      {mirrorSource && <p>Исходный эскиз: «{mirrorSource.name}»</p>}
      {mirrorOwner && <p>Внутренний контур связанной копии «{mirrorOwner.name}»</p>}
      <div className="sketch-actions">
        {button(
          "Создать эскиз",
          () => edit(createRectangleSketch(crypto.randomUUID(), 20, 20)),
          false,
          undefined,
          "sketch",
        )}
        {button(
          "Создать окружность",
          () => edit(createCircleSketch(crypto.randomUUID(), 5)),
          false,
          "circle",
        )}
        {button(
          "Создать дугу",
          () => edit(createArcSketch(crypto.randomUUID(), 5)),
          false,
          "arc",
        )}
        {button(
          "Создать смешанный контур",
          () => edit(createMixedSketch(crypto.randomUUID(), 10, 5)),
          false,
          "mixed",
        )}
        {button("Создать кольцевой профиль", ring, false, "circle")}
        {button("Редактировать эскиз", () => sketch && edit(sketch), !sketch || !!mirrorLink)}
        {button("Размер эскиза", startDimension, !hasDimensions || !!session, undefined, "dimension")}
        {button("Зеркало эскиза", startMirror, !sketch || !!session, undefined, "mirror")}
        {sketch && mirrorLink && !mirrorLink.ownerId && button("Разорвать связь",
          () => void commit({kind: "detachMirror", sketchId: sketch.id, base: current.current}), !!session)}
        {button("Создать отверстие", () => startHole(), !holeOptions.length || !!session, "circle", "hole")}
        {button("Выдавить эскиз", () => extrude(), !sketch, undefined, "extrude")}
        {button(
          "Изменить выдавливание",
          () => feature && extrude(feature),
          !feature,
        )}
        {button("Вращать эскиз", () => revolve(), !sketch?.closed)}
        {button(
          "Изменить вращение",
          () => revolution && revolve(revolution),
          !revolution,
        )}
        {button(
          "Удалить вращение и зависимые тела",
          removeRevolution,
          !revolution,
        )}
        {button("Пересечь тела",()=>editBodyBoolean('common'),exactModel.bodies.length<2)}
        {button("Вычесть тела",()=>editBodyBoolean('cut'),exactModel.bodies.length<2)}
        {button("Изменить булеву операцию",()=>bodyBoolean&&editBodyBoolean(bodyBoolean.operation,bodyBoolean),!bodyBoolean)}
        {button("Удалить булеву операцию и зависимые тела",removeBodyBoolean,!bodyBoolean)}
        {button(
          "Объединить тела",
          () => editFusion(),
          availableFusionBodies(state, exactModel).length < 2,
        )}
        {button(
          "Изменить объединение",
          () => fusion && editFusion(fusion),
          !fusion,
        )}
        {button(
          "Удалить объединение и зависимые тела",
          removeFusion,
          !fusion,
        )}
        {button(
          "Вырезать по эскизу",
          () => editCut(),
          !sketch?.closed || exactModel.bodies.length === 0,
        )}
        {(cut?.blindHole || cut?.throughHole) && button("Изменить отверстие", () => startHole(cut), !editableHole || !!session, "circle")}
        {!cut?.throughHole && !cut?.countersink && !cut?.counterbore && !cut?.thread && button("Изменить вырезание", () => cut && editCut(cut), !cut)}
        {button("Удалить вырезание и зависимые тела", removeCut, !cut)}
        {button("Удалить эскиз и тела", remove, !sketch || !!mirrorLink?.ownerId)}
      </div>
      <ul aria-label="Эскизы">
        {state.sketches.map((s) => (
          <li
            key={s.id}
            data-sketch-id={s.id}
            onClick={() => {setHistoryId(null);setHistoryOnly(false);setBodyBooleanId(null);setSelected(s.id)}}
          >
            <button
              type="button"
              aria-pressed={sketch?.id === s.id}
              onClick={() => {
                setHistoryId(null);setHistoryOnly(false);setBodyBooleanId(null);setSelected(s.id);
                setFeatureId(null);
                setCutId(null);
                setRevolutionId(null);
                setFusionId(null);
              }}
              onDoubleClick={() => edit(s)}
            >
              {s.name} · {s.plane}
            </button>
            <ul>
              {state.extrusions
                .filter((f) => f.sketchId === s.id)
                .map((f) => (
                  <li key={f.id} data-extrusion-id={f.id}>
                    <button
                      type="button"
                      aria-pressed={feature?.id === f.id}
                      onClick={() => {
                        setHistoryId(null);setHistoryOnly(false);setBodyBooleanId(null);setSelected(s.id);
                        setBodyBooleanId(null);setFeatureId(f.id);
                        onSelectBody(f.bodyId);
                      }}
                    >
                      Выдавливание · {f.depth} мм
                    </button>
                  </li>
                ))}
              {(state.revolutions ?? [])
                .filter((r) => r.sketchId === s.id)
                .map((r) => (
                  <li key={r.id} data-revolution-id={r.id}>
                    <button
                      type="button"
                      aria-pressed={revolution?.id === r.id}
                      onClick={() => {
                        setHistoryId(null);setHistoryOnly(false);setBodyBooleanId(null);setSelected(s.id);
                        setBodyBooleanId(null);setRevolutionId(r.id);
                        setFeatureId(null);
                        setCutId(null);
                        setFusionId(null);
                        onSelectBody(r.bodyId);
                      }}
                    >
                      Вращение · {r.angle}° · {r.axis.toUpperCase()}
                    </button>
                    <small>
                      Смещение: {r.offset} мм; результат:{" "}
                      {exactModel.bodies.find((b) => b.id === r.bodyId)?.name ??
                        r.bodyId}
                    </small>
                  </li>
                ))}
              {(state.cuts ?? [])
                .filter((c) => c.sketchId === s.id)
                .map((c) => (
                  <li key={c.id} data-cut-id={c.id}>
                    <button
                      type="button"
                      aria-pressed={cut?.id === c.id}
                      onClick={() => {
                        setHistoryId(null);setHistoryOnly(false);setBodyBooleanId(null);setSelected(s.id);
                        setBodyBooleanId(null);setCutId(c.id);
                        setFeatureId(null);
                        setFusionId(null);
                        onSelectBody(c.bodyId);
                      }}
                    >
                      {cutLabel(c)} · {c.thread ? "сверление " : ""}{c.depth} мм
                    </button>
                    <small>
                      Эскиз: {s.name}; исходное тело:{" "}
                      {exactModel.bodies.find((b) => b.id === c.targetBodyId)
                        ?.name ?? c.targetBodyId}
                      ; результат:{" "}
                      {exactModel.bodies.find((b) => b.id === c.bodyId)?.name ??
                        c.bodyId}
                    </small>
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ul>
      <ul aria-label="Булевы операции тел">{(state.bodyBooleans??[]).map(f=><li key={f.id} data-body-boolean-id={f.id} data-body-boolean-operation={f.operation}><button type="button" aria-pressed={bodyBooleanId===f.id} onClick={()=>{setHistoryId(null);setHistoryOnly(true);setBodyBooleanId(f.id);setFusionId(null);setCutId(null);setFeatureId(null);setRevolutionId(null);onSelectBody(f.bodyId)}}>{f.operation==='common'?'Пересечение':'Вычитание'} · {exactModel.bodies.find(b=>b.id===f.aBodyId)?.name??f.aBodyId} {f.operation==='common'?'∩':'−'} {exactModel.bodies.find(b=>b.id===f.bBodyId)?.name??f.bBodyId}</button><small>Результат: {exactModel.bodies.find(b=>b.id===f.bodyId)?.name??f.bodyId}</small></li>)}</ul>
      <ul aria-label="Объединения тел">
        {(state.fusions ?? []).map((f) => (
          <li key={f.id} data-fusion-id={f.id}>
            <button
              type="button"
              aria-pressed={fusion?.id === f.id}
              onClick={() => {
                setHistoryId(null);setHistoryOnly(true);setBodyBooleanId(null);setFusionId(f.id);
                setFeatureId(null);
                setCutId(null);
                setRevolutionId(null);
                onSelectBody(f.bodyId);
              }}
            >
              Объединение · {exactModel.bodies.find((b) => b.id === f.aBodyId)?.name ?? f.aBodyId} + {exactModel.bodies.find((b) => b.id === f.bBodyId)?.name ?? f.bBodyId}
            </button>
            <small>Результат: {exactModel.bodies.find((b) => b.id === f.bodyId)?.name ?? f.bodyId}</small>
          </li>
        ))}
      </ul>
      <CutFeatureTree
        state={state}
        exactModel={exactModel}
        selectedId={bodyBoolean?.id ?? fusion?.id ?? cut?.id}
        disabled={busy}
        onSelect={(id, bodyId) => {
          setHistoryId(null);setHistoryOnly(!state.cuts?.some(c=>c.id===id));
          const source = state.cuts?.find((c) => c.id === id);
          if(state.bodyBooleans?.some(f=>f.id===id)){setBodyBooleanId(id);setFusionId(null);setCutId(null);setFeatureId(null);setRevolutionId(null);}
          else if (source) {
            setBodyBooleanId(null);setSelected(source.sketchId);
            setCutId(id);
            setFusionId(null);
            setFeatureId(null);
          } else if (state.fusions?.some((f) => f.id === id)) {
            setBodyBooleanId(null);setFusionId(id);
            setCutId(null);
            setFeatureId(null);
          }
          onSelectBody(bodyId);
        }}
      />
      {busy && !session && (
        <p role="status">
          Пересчёт оставшихся тел…{" "}
          <button type="button" onClick={close}>
            Отменить пересчёт
          </button>
        </p>
      )}
      {error && !session && <p role="alert">{error}</p>}
      {session?.kind==='bodyBoolean'&&<BodyBooleanDialog operation={session.draft.operation} bodies={availableFusionBodies(session.base.state,session.base.exactModel,session.draft).map(b=>({id:b.id,name:b.name}))} draft={{a:session.draft.aBodyId,b:session.draft.bBodyId}} busy={busy} stale={stale} error={error} mode={session.base.state.bodyBooleans?.some(f=>f.id===session.draft.id)?'edit':'create'} onChange={d=>setSession({...session,draft:{...session.draft,aBodyId:d.a,bBodyId:d.b}})} onOperationChange={operation=>setSession({...session,draft:{...session.draft,operation}})} onCancel={close} onConfirm={d=>void commit({...session,draft:{...session.draft,aBodyId:d.a,bBodyId:d.b}})}/>}
      {session?.kind === "fusion" && (
        <FusionDialog
          bodies={availableFusionBodies(session.base.state, session.base.exactModel, session.draft).map((body) => ({ id: body.id, name: body.name }))}
          draft={{ a: session.draft.aBodyId, b: session.draft.bBodyId }}
          busy={busy}
          stale={stale}
          error={error}
          mode={(session.base.state.fusions ?? []).some((f) => f.id === session.draft.id) ? "edit" : "create"}
          onChange={(draft: FusionDraft) => setSession({ ...session, draft: { ...session.draft, aBodyId: draft.a, bBodyId: draft.b } })}
          onConfirm={(draft: FusionDraft) => void commit({ ...session, draft: { ...session.draft, aBodyId: draft.a, bBodyId: draft.b } })}
          onCancel={close}
        />
      )}
      {session?.kind === "dimension" && <SketchDimensionDialog source={session.source}
        sourceState={session.base.state} busy={busy} error={error} stale={stale}
        build={session.build} onConfirm={(dimensionId,value)=>void commit(session,{dimensionId,value})}
        onCancel={close}/>}
      {session?.kind === "mirror" && <MirrorDialog source={session.source}
        sourceCount={session.base.state.sketches.length} defaultName={session.defaultName}
        busy={busy} error={stale ? "Модель изменилась. Откройте команду заново." : error}
        build={session.build} onConfirm={params => void commit(session,params)} onCancel={close}/>}
      {session?.kind === "hole" && <HoleDialog targets={session.targets} initial={session.initial} busy={busy} error={error}
        validate={params => stale ? "Модель изменилась. Откройте команду заново."
          : session.initial ? validateHoleEdit(session.base.state,session.draft.id,params)
          : validateHole(session.base.state,params)}
        onConfirm={params => void commit(session,params)} onCancel={close}/>}
      {session && session.kind !== "dimension" && session.kind !== "mirror" && session.kind !== "detachMirror" && session.kind !== "hole" && session.kind !== "fusion" && session.kind !== "deleteFusion" && session.kind!=="bodyBoolean" && session.kind!=="deleteBodyBoolean" && (
        <Dialog
          open
          title={
            session.kind === "sketch"
              ? "Редактор эскиза"
              : session.kind === "ring"
                ? "Редактор эскиза"
                : session.kind === "delete"
                  ? "Удаление эскиза"
                  : session.kind === "cut"
                    ? "Вырезание по эскизу"
                    : session.kind === "revolution"
                      ? "Вращение эскиза"
                      : "Выдавливание эскиза"
          }
          onCancel={close}
          onConfirm={() => void commit()}
          confirmDisabled={
            busy ||
            stale ||
            errors.length > 0 ||
            ((session.kind === "sketch" || session.kind === "ring") &&
              (!editorValid || !holesValid))
          }
        >
          <div className="sketch-dialog">
            {stale && (
              <p role="alert">
                Документ изменился. Закройте редактор и откройте его повторно;
                черновик не сохранён.
              </p>
            )}
            <fieldset className="sketch-lock" disabled={busy || stale}>
              {content}
            </fieldset>
            {errors.length > 0 && (
              <div role="alert">{[...new Set(errors)].join(". ")}</div>
            )}
            {busy && (
              <p role="status">
                Пересчёт точных тел… Отмена не сохраняет результат.
              </p>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
        </Dialog>
      )}
      {prompt && <SplitFaceDialog key={prompt.id} {...prompt.request}
        onChoose={index => { setPrompt(null); prompt.choose(index); }}
        onCancel={() => { setPrompt(null); prompt.cancel(); }} />}
    </section>
  );
}
