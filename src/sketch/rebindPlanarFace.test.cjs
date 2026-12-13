const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const modules = new Map();
let occt;
function load(filename) {
  filename = path.resolve(__dirname, filename);
  if (modules.has(filename)) return modules.get(filename);
  const exports = {};
  modules.set(filename, exports);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText;
  vm.runInNewContext(code, {
    exports, Float32Array, Int32Array, Uint32Array,
    require(name) {
      if (name === 'occt-wasm') return occt;
      if (!name.startsWith('.')) return require(name);
      if (name === '../kernel/client') {
        return {kernelClient: {execute() { throw Error('Unexpected browser client'); }}};
      }
      return load(path.resolve(path.dirname(filename), name + '.ts'));
    },
  });
  return exports;
}

async function testRebind(backend) {
  const {rebindPlanarFace} = load('rebindPlanarFace.ts');
  const {createRectangleSketch} = load('model.ts');
  const {createExactModelState, upsertExactBody} = load('../kernel/model.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');

  const sketch = createRectangleSketch('profile', 10, 10);
  const extrusion = {id: 'extrusion', sketchId: sketch.id, bodyId: 'plate', depth: 10};
  const cut = {id: 'cut', bodyId: 'trimmed', aBodyId: 'plate', bBodyId: 'tool', operation: 'cut'};
  const source = {version: 1, units: 'mm', sketches: [sketch], extrusions: [extrusion], bodyBooleans: [cut]};
  const edited = {...source, extrusions: [{...extrusion, depth: 15}]};
  const client = {
    async inspectBooleanTopology(request) { return backend.inspectBooleanTopology(request); },
    async inspectPlanarFaces(brep) { return backend.inspectPlanarFaces(brep); },
  };
  const rebuild = (state, exact) => rebuildSketchBodies(state, exact, async request => backend.execute(request));
  const body = (exact, id) => exact.bodies.find(item => item.id === id);
  const findFace = async (exact, id, axis, coordinate, direction) => {
    const {faces} = await client.inspectPlanarFaces(body(exact, id).brep);
    const matches = faces.filter(face =>
      Math.abs(face.origin[axis] - coordinate) < 1e-6 && Math.abs(face.normal[axis] - direction) < 1e-9);
    assert.equal(matches.length, 1);
    return matches[0].faceIndex;
  };
  const withTool = (exact, x) => upsertExactBody(exact, {
    id: 'tool', name: 'Tool', color: '#2378e8', visible: true,
    brep: backend.execute({op: 'box', size: [3, 12, 20], origin: [x, -1, -1]}).brep,
  });
  const base = withTool(createExactModelState(), 8);
  const oldExact = await rebuild(source, upsertExactBody(base, {...body(base,'tool'), id:'fixed'}));
  const newExact = await rebuild(edited, oldExact);
  const oldTop = await findFace(oldExact, 'plate', 2, 10, 1);
  const newTop = await findFace(newExact, 'plate', 2, 15, 1);
  assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, 'plate', oldTop, client), newTop);

  // Exercise ordinal changes independent of OCCT's native traversal order.
  const renumbered = {...client, async inspectPlanarFaces(brep) {
    const catalog = await client.inspectPlanarFaces(brep);
    if (brep !== body(newExact, 'plate').brep) return catalog;
    return {...catalog, faces: catalog.faces.map(face => ({...face, faceIndex: face.faceIndex + 30}))};
  }};
  const wall = await findFace(oldExact, 'plate', 1, 0, -1);
  const newWall = await findFace(newExact, 'plate', 1, 0, -1);
  assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, 'plate', wall, renumbered), newWall + 30);

  const oldTrimmedTop = await findFace(oldExact, 'trimmed', 2, 10, 1);
  const newTrimmedTop = await findFace(newExact, 'trimmed', 2, 15, 1);
  assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', oldTrimmedTop, client),
    newTrimmedTop);

  const split = await rebuild(edited, withTool(newExact, 4));
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, split, 'trimmed', oldTrimmedTop, client), /разделилась/);
  const {faces: splitFaces} = await client.inspectPlanarFaces(body(split, 'trimmed').brep);
  const fragments = splitFaces.filter(face => face.normal[2] === 1 && face.origin[2] === 15);
  assert.equal(fragments.length, 2);
  const fragmentIndices = fragments.map(face => face.faceIndex);
  const unrelatedIndex = splitFaces.find(face => !fragmentIndices.includes(face.faceIndex)).faceIndex;
  const chooseSplit = choose => rebindPlanarFace(source, oldExact, edited, split, 'trimmed', oldTrimmedTop, client, choose);
  assert.equal(await chooseSplit(async faces => {
    assert.deepEqual([...faces.map(face => face.faceIndex)], [...fragmentIndices]);
    return fragmentIndices[1];
  }), fragmentIndices[1]);
  await assert.rejects(chooseSplit(async () => unrelatedIndex), /не продолжает исходную/);
  const cancel = new Error('User cancelled');
  await assert.rejects(chooseSplit(async () => { throw cancel; }), error => error === cancel);
  await assert.rejects(
    rebindPlanarFace(edited, split, edited, newExact, 'trimmed', fragmentIndices[1], client), /разделилась/);
  assert.equal(await rebindPlanarFace(edited, split, edited, newExact, 'trimmed', fragmentIndices[1], client,
    async faces => {
      assert.deepEqual([...faces.map(face => face.faceIndex)], [newTrimmedTop]);
      return faces[0].faceIndex;
    }), newTrimmedTop);

  const {advanceChain} = load('booleanChain.ts');
  const splitRow = {kind: 'face', key: 'face:cap', label: 'cap', steps: 1, status: 'split',
    targets: [0, 1], partial: false};
  const entry = (index, status, targets) => ({kind: 'face', operand: 'a', index, status, targets});
  const [mixed] = advanceChain([splitRow], [entry(0, 'merged', [2]), entry(1, 'modified', [3])]);
  assert.equal(mixed.status, 'split');
  assert.equal(mixed.hasMerge, true);
  const [advanced] = advanceChain([mixed], [entry(2, 'modified', [4]), entry(3, 'modified', [5])]);
  assert.equal(advanced.status, 'split');
  assert.equal(advanced.hasMerge, true);

  const {captureAssemblyPlanarFaceReference} = load('../documents/assemblyFaceReferences.ts');
  const {rebuildPlanarMates} = load('../documents/rebuildPlanarMates.ts');
  const instances = ['plate', 'fixed', 'trimmed', 'fixed'].map((sourceBodyId, i) => ({id: 'i'+i, sourceBodyId}));
  const doc = {assemblyInstances: instances, exactModel: oldExact, sketchModel: source};
  const capture = (id, index) => captureAssemblyPlanarFaceReference(
    {instances, bodies: oldExact.bodies}, id, index, client.inspectPlanarFaces);
  const bottom = await findFace(oldExact, 'fixed', 2, -1, -1);
  const pair = async (leaderId, followerId, top) => ({
    leaderId, followerId, leaderFace: await capture(leaderId, top), followerFace: await capture(followerId, bottom),
    translation: [3, 4, 11], quaternion: [0,0,0,1],
  });
  const mates = [await pair('i0','i1',oldTop), await pair('i2','i3',oldTrimmedTop)];
  const previous = JSON.stringify(mates);
  const updated = await rebuildPlanarMates(doc, edited, newExact, mates, client);
  for (const [i, mate] of updated.entries()) {
    assert.deepEqual([...mate.translation], [3,4,16]);
    assert.notEqual(mate.leaderFace.snapshotDigest, mates[i].leaderFace.snapshotDigest);
    assert.equal(mate.followerFace, mates[i].followerFace);
  }
  // A split in the second pair must leave the entire original assembly intact.
  await assert.rejects(rebuildPlanarMates(doc, edited, split, mates, client), /разделилась/);
  assert.equal(JSON.stringify(mates), previous);
  // Two attachments on the same cap can use different fragments.
  const attachments = [await pair('i2','i1',oldTrimmedTop), mates[1]];
  const saved = JSON.stringify(attachments);
  const partners = [];
  const staged = await rebuildPlanarMates(doc, edited, split, attachments, client, async request => {
    assert.equal(request.occurrence, 'i2');
    assert.equal(request.originalIndex, oldTrimmedTop);
    partners.push(request.partner);
    return request.faces[partners.length - 1].faceIndex;
  });
  assert.deepEqual(partners, ['i1', 'i3']);
  assert.deepEqual([...staged.map(mate => mate.leaderFace.faceIndex)], [...fragmentIndices]);
  await assert.rejects(rebuildPlanarMates(doc, edited, split, attachments, client, async request => {
    if (request.partner === 'i3') throw Error('cancel second');
    return request.faces[0].faceIndex;
  }), /cancel second/);
  assert.equal(JSON.stringify(attachments), saved);
  const deletedWall = await findFace(oldExact, 'trimmed', 0, 0, -1);
  const lost = await rebuild(edited, withTool(newExact, -1));
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, lost, 'trimmed', deletedWall, client), /исчезла/);
  const generatedWall = await findFace(oldExact, 'trimmed', 0, 8, 1);
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', generatedWall, client), /устойчивое имя/);

  const changeHistory = (status, targets) => ({...client, async inspectBooleanTopology(request) {
    const history = await client.inspectBooleanTopology(request);
    if (request.result !== body(newExact, 'trimmed').brep) return history;
    return {...history, entries: history.entries.map(entry =>
      entry.kind === 'face' && entry.targets.includes(newTrimmedTop)
        ? {...entry, status, targets}
        : entry)};
  }});
  const unexpectedChoice = async () => assert.fail('Unexpected face chooser');
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', oldTrimmedTop,
      changeHistory('unknown', []), unexpectedChoice),
    /подтвердить историю/);
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', oldTrimmedTop,
      changeHistory('merged', [newTrimmedTop]), unexpectedChoice),
    /слилась/);
  const sharedFragment = {...client, async inspectBooleanTopology(request) {
    const history = await client.inspectBooleanTopology(request);
    if (request.result !== body(split, 'trimmed').brep) return history;
    const wallEntry = history.entries.find(item => item.kind === 'face' && item.operand === 'a' && item.index === wall);
    return {...history, entries: history.entries.map(item => item === wallEntry
      ? {...item, status: 'modified', targets: [fragmentIndices[0]]}
      : item)};
  }};
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, split, 'trimmed', oldTrimmedTop, sharedFragment, unexpectedChoice),
    /слилась/);
  const onePlanarFragment = {...client, async inspectPlanarFaces(brep) {
    const catalog = await client.inspectPlanarFaces(brep);
    if (brep !== body(split, 'trimmed').brep) return catalog;
    return {...catalog, faces: catalog.faces.filter(face => face.faceIndex !== fragmentIndices[0])};
  }};
  assert.equal(await rebindPlanarFace(source, oldExact, edited, split, 'trimmed', oldTrimmedTop, onePlanarFragment,
    async faces => {
      assert.deepEqual([...faces.map(face => face.faceIndex)], [fragmentIndices[1]]);
      return faces[0].faceIndex;
    }), fragmentIndices[1]);
  const nonPlanar = {...client, async inspectPlanarFaces(brep) {
    const catalog = await client.inspectPlanarFaces(brep);
    if (brep !== body(newExact, 'trimmed').brep) return catalog;
    return {...catalog, faces: catalog.faces.filter(face => face.faceIndex !== newTrimmedTop)};
  }};
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'trimmed', oldTrimmedTop, nonPlanar), /не является плоской/);
  await assert.rejects(
    rebindPlanarFace(source, oldExact, edited, newExact, 'tool', 0, client), /не поддерживается/);
}

async function testSketchCutLineage(backend) {
  const {traceBooleanChain} = load('booleanChain.ts');
  const {rebindPlanarFace} = load('rebindPlanarFace.ts');
  const {createCircleSketch, createRectangleSketch} = load('model.ts');
  const {createExactModelState, upsertExactBody} = load('../kernel/model.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');

  const profile = createRectangleSketch('plate-profile', 10, 10);
  const extrusion = {id: 'plate-extrusion', sketchId: profile.id, bodyId: 'plate', depth: 10};
  const cut = {id: 'pocket-cut', sketchId: 'pocket-profile', bodyId: 'pocket', targetBodyId: 'plate', depth: 2};
  const trim = {id: 'trim-cut', bodyId: 'trimmed-pocket', aBodyId: 'pocket', bBodyId: 'tool', operation: 'cut'};
  const client = {
    async inspectBooleanTopology(request) { return backend.inspectBooleanTopology(request); },
    async inspectPlanarFaces(brep) { return backend.inspectPlanarFaces(brep); },
  };
  const rebuild = (state, base) => rebuildSketchBodies(
    state, base, async request => backend.execute(request), client.inspectPlanarFaces);
  const base = upsertExactBody(createExactModelState(), {
    id: 'tool', name: 'Tool', color: '#2378e8', visible: true,
    brep: backend.execute({op: 'box', size: [3, 12, 20], origin: [8, -1, -1]}).brep,
  });
  const body = (exact, id) => exact.bodies.find(item => item.id === id);
  const upwardFace = async (exact, id, z) => {
    const {faces} = await client.inspectPlanarFaces(body(exact, id).brep);
    const matches = faces.filter(face => Math.abs(face.origin[2] - z) < 1e-6 && face.normal[2] === 1);
    assert.equal(matches.length, 1, `Expected one upward face at Z=${z} on ${id}`);
    return matches[0].faceIndex;
  };
  const endCapKey = 'face:' + JSON.stringify([extrusion.id, profile.id, 'end-cap']);

  for (const anchored of [false, true]) {
    const pocket = {...createCircleSketch(cut.sketchId, 1), origin: [3, 4, 10]};
    const feature = anchored
      ? {...cut, targetCap: {featureId: extrusion.id, role: 'end-cap'}}
      : {...cut, depth: -2};
    const source = {
      version: 1, units: 'mm', sketches: [profile, pocket], extrusions: [extrusion],
      cuts: [feature], bodyBooleans: [trim],
    };
    // The free cut's sketch moves explicitly. The cap-supported cut must follow the rebuilt cap.
    const edited = {
      ...source, extrusions: [{...extrusion, depth: 15}],
      sketches: anchored ? source.sketches : [profile, {...pocket, origin: [3, 4, 15]}],
    };
    const oldExact = await rebuild(source, base);
    const newExact = await rebuild(edited, oldExact);
    const oldCutCap = await upwardFace(oldExact, cut.bodyId, 10);
    const newCutCap = await upwardFace(newExact, cut.bodyId, 15);
    assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, cut.bodyId, oldCutCap, client), newCutCap);
    const oldFloor = await upwardFace(oldExact, cut.bodyId, 8);
    const newFloor = await upwardFace(newExact, cut.bodyId, 13);
    assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, cut.bodyId, oldFloor, client), newFloor);

    const oldTrimCap = await upwardFace(oldExact, trim.bodyId, 10);
    const newTrimCap = await upwardFace(newExact, trim.bodyId, 15);
    assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, trim.bodyId, oldTrimCap, client), newTrimCap);
    const oldTrimFloor = await upwardFace(oldExact, trim.bodyId, 8);
    const newTrimFloor = await upwardFace(newExact, trim.bodyId, 13);
    assert.equal(await rebindPlanarFace(source, oldExact, edited, newExact, trim.bodyId, oldTrimFloor, client),
      newTrimFloor);

    const deeper = {...edited, cuts: [{...feature, depth: anchored ? 4 : -4}]};
    const deeperExact = await rebuild(deeper, newExact);
    const deeperFloor = await upwardFace(deeperExact, cut.bodyId, 11);
    assert.equal(await rebindPlanarFace(edited, newExact, deeper, deeperExact, cut.bodyId, newFloor, client),
      deeperFloor);

    const through = {...edited, cuts: [{...feature, depth: anchored ? 16 : -16}]};
    const throughExact = await rebuild(through, newExact);
    await assert.rejects(
      rebindPlanarFace(edited, newExact, through, throughExact, cut.bodyId, newFloor, client), /утрачено|исчезла/);

    const replacementSketch = {...edited.sketches[1], id: 'replacement-pocket-profile'};
    const replacement = {
      ...edited, sketches: [profile, replacementSketch], cuts: [{...feature, sketchId: replacementSketch.id}],
    };
    const replacementExact = await rebuild(replacement, newExact);
    await upwardFace(replacementExact, cut.bodyId, 13);
    await assert.rejects(
      rebindPlanarFace(edited, newExact, replacement, replacementExact, cut.bodyId, newFloor, client), /утрачено/);

    for (const [id, target, steps] of [[cut.id, newCutCap, 1], [trim.id, newTrimCap, 2]]) {
      const rows = await traceBooleanChain(edited, newExact, id, client);
      const cap = rows.find(row => row.key === endCapKey);
      assert.ok(cap, `Expected the extrusion end cap in the chain for ${id}`);
      assert.equal(cap.steps, steps);
      assert.equal(cap.partial, false);
      assert.deepEqual([...cap.targets], [target]);
    }

    const stale = upsertExactBody(newExact, body(oldExact, cut.bodyId));
    await assert.rejects(traceBooleanChain(edited, stale, trim.id, client), /Результат операции изменился/);
    await assert.rejects(
      rebindPlanarFace(source, oldExact, edited, stale, trim.bodyId, oldTrimCap, client),
      /подтвердить историю/);
  }
}

async function testSketchCutWallRebind(backend, kernel) {
  const {rebindPlanarFace} = load('rebindPlanarFace.ts');
  const {createRectangleSketch} = load('model.ts');
  const {createExactModelState, upsertExactBody} = load('../kernel/model.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');

  const profile = createRectangleSketch('plate-profile', 10, 10);
  const extrusion = {id: 'plate-extrusion', sketchId: profile.id, bodyId: 'plate', depth: 10};
  const pocket = width => ({...createRectangleSketch('pocket-profile', width, 3), origin: [3, 4, 10]});
  const trim = {id: 'trim-cut', bodyId: 'trimmed-pocket', aBodyId: 'pocket', bBodyId: 'tool', operation: 'cut'};
  const client = {
    async inspectBooleanTopology(request) { return backend.inspectBooleanTopology(request); },
    async inspectPlanarFaces(brep) { return backend.inspectPlanarFaces(brep); },
  };
  const rebuild = (state, exact) => rebuildSketchBodies(
    state, exact, async request => backend.execute(request), client.inspectPlanarFaces);
  const base = upsertExactBody(createExactModelState(), {
    id: 'tool', name: 'Tool', color: '#2378e8', visible: true,
    brep: backend.execute({op: 'box', size: [4, 6, 12], origin: [5, -1, -1]}).brep,
  });
  const wallsAt = async (exact, bodyId, x) => {
    const {brep} = exact.bodies.find(body => body.id === bodyId);
    const {faces} = await client.inspectPlanarFaces(brep);
    return faces.filter(face => Math.abs(face.origin[0] - x) < 1e-6 && face.normal[0] === -1);
  };
  const wallIndex = async (exact, bodyId, x) => {
    const walls = await wallsAt(exact, bodyId, x);
    assert.equal(walls.length, 1, `Expected one pocket wall at X=${x} on ${bodyId}`);
    return walls[0].faceIndex;
  };

  const {traceBooleanChain} = load('booleanChain.ts');
  const {createMixedSketch, createArcSketch} = load('model.ts');
  const ring = {...createRectangleSketch('ring', 8, 8), origin: [1,1,10], holes: ['island']};
  const island = {...createRectangleSketch('island', 2, 2), origin: [4,4,10]};
  const slot = {...createMixedSketch('slot', 3, 1), origin: [3,4,10]};
  const sector = {...createArcSketch('sector', 2), origin: [5,5,10]};
  for (const [cutter, holes, expected] of [[ring, [island], 8], [slot, [], 2], [sector, [], 2]]) {
    const cut = {id: 'cut', sketchId: cutter.id, bodyId: 'pocket', targetBodyId: 'plate', depth: -2};
    const state = {version: 1, units: 'mm', sketches: [profile, cutter, ...holes],
      extrusions: [extrusion], cuts: [cut]};
    const exact = await rebuild(state, base);
    const rows = await traceBooleanChain(state, exact, cut.id, client);
    const walls = rows.filter(row => row.kind === 'face' && row.key.includes('"cut-wall"'));
    assert.equal(walls.length, expected, cutter.id);
    assert.equal(new Set(walls.map(row => row.targets[0])).size, expected);
    if (cutter === ring) assert.equal(walls.filter(row => row.key.includes('"island"')).length, 4);
  }

  const edgeKey = (first, second) => 'edge:' + JSON.stringify([first, second].sort());
  const capKey = role => 'face:' + JSON.stringify([extrusion.id, profile.id, role]);
  const wallKeys = cut => [['p1', 'p2'], ['p2', 'p3'], ['p3', 'p4'], ['p4', 'p1']].map(points =>
    'face:' + JSON.stringify([cut.id, cut.sketchId, 'cut-wall', cut.sketchId, null, ...points.sort()]));
  const cornerKeys = walls => walls.map((wall, i) => edgeKey(wall, walls[(i + 1) % walls.length]));
  const cutWallEdges = rows => rows.filter(row => row.kind === 'edge' && row.key.includes('cut-wall'));
  const assertEdgeTargets = (edges, keys, steps, context) => {
    const targets = new Set();
    for (const key of keys) {
      const row = edges.find(edge => edge.key === key);
      assert.ok(row, `Expected pocket edge ${key} in ${context}`);
      assert.equal(row.steps, steps, key);
      assert.equal(row.partial, false, key);
      assert.equal(row.targets.length, 1, key);
      targets.add(row.targets[0]);
    }
    assert.equal(targets.size, keys.length, context);
  };

  for (const [plane, origin] of [['XY',[2,2,0]], ['XZ',[2,0,2]], ['YZ',[0,2,2]]]) {
    const cutter = {...createRectangleSketch('through', 3, 3), plane, origin};
    const cut = {id: 'through-cut', sketchId: cutter.id, bodyId: 'window', targetBodyId: 'plate', depth: 12};
    const state = {version: 1, units: 'mm', sketches: [{...profile, plane}, cutter],
      extrusions: [extrusion], cuts: [cut]};
    const exact = await rebuild(state, base);
    const rows = await traceBooleanChain(state, exact, cut.id, client);
    assert.equal(rows.filter(row => row.kind === 'face' && row.key.includes('"cut-wall"')).length, 4, plane);
    assert.equal(rows.some(row => row.key.includes('cut-floor')), false, plane);
    const walls = wallKeys(cut);
    const keys = [...cornerKeys(walls),
      ...walls.map(wall => edgeKey(wall, capKey('start-cap'))),
      ...walls.map(wall => edgeKey(wall, capKey('end-cap')))];
    const edges = cutWallEdges(rows);
    assert.deepEqual(Array.from(edges, row => row.key).sort(), keys.sort(), plane);
    assertEdgeTargets(edges, keys, 1, plane);
  }

  for (const anchored of [false, true]) {
    const cut = {
      id: 'pocket-cut', sketchId: 'pocket-profile', bodyId: 'pocket', targetBodyId: 'plate',
      ...(anchored ? {depth: 2, targetCap: {featureId: extrusion.id, role: 'end-cap'}} : {depth: -2}),
    };
    const source = {
      version: 1, units: 'mm', sketches: [profile, pocket(3)], extrusions: [extrusion],
      cuts: [cut], bodyBooleans: [trim],
    };
    const widerPocket = pocket(4);
    const wider = {...source, sketches: [profile, widerPocket]};
    const deeper = {...wider, cuts: [{...cut, depth: anchored ? 4 : -4}]};
    const oldExact = await rebuild(source, base);
    const widerExact = await rebuild(wider, oldExact);
    const deeperExact = await rebuild(deeper, widerExact);

    const walls = wallKeys(cut);
    const floor = 'face:' + JSON.stringify([cut.id, cut.sketchId, 'cut-floor']);
    const wallEdges = cornerKeys(walls);
    const floorEdges = walls.map(wall => edgeKey(wall, floor));
    const openingEdges = walls.map(wall => edgeKey(wall, capKey('end-cap')));
    for (const [state, exact] of [[source, oldExact], [wider, widerExact], [deeper, deeperExact]]) {
      for (const [id, steps, keys] of [
        [cut.id, 1, [...wallEdges, ...floorEdges, ...openingEdges]],
        // The downstream trim intersects the near side. Check the far-right corner and far floor and rim edges.
        [trim.id, 2, [wallEdges[1], floorEdges[2], openingEdges[2]]],
      ]) {
        const rows = await traceBooleanChain(state, exact, id, client);
        const edges = cutWallEdges(rows);
        if (id === cut.id) assert.deepEqual(Array.from(edges, row => row.key).sort(), [...keys].sort());
        assertEdgeTargets(edges, keys, steps, id);
        if (id === cut.id) {
          // OCCT modifiers require a solid, while the inspected BREP is a
          // compound. The named opening edge must belong to that same solid.
          const mark = kernel.checkpoint();
          try {
            const shape = kernel.fromBREP(exact.bodies.find(body => body.id === cut.bodyId).brep);
            const solids = kernel.getSubShapes(shape, 'solid');
            assert.equal(solids.length, 1);
            const index = edges.find(edge => edge.key === openingEdges[1]).targets[0];
            const edge = kernel.getSubShapes(shape, 'edge')[index];
            const radius = 0.25;
            const length = 3;
            for (const [op, area] of [['fillet', 1 - Math.PI/4], ['chamfer', 0.5]]) {
              const changed = kernel[op](solids[0], [edge], radius);
              assert.ok(kernel.isValid(changed));
              const removed = kernel.getVolume(shape) - kernel.getVolume(changed);
              assert.ok(Math.abs(removed - length * radius**2 * area) < 1e-7, op);
            }
          } finally {
            kernel.releaseSince(mark);
          }
        }
      }
    }

    for (const bodyId of [cut.bodyId, trim.bodyId]) {
      const initialWall = await wallIndex(oldExact, bodyId, 6);
      const widerWall = await wallIndex(widerExact, bodyId, 7);
      const deeperWall = await wallIndex(deeperExact, bodyId, 7);
      assert.equal(await rebindPlanarFace(source, oldExact, wider, widerExact, bodyId, initialWall, client), widerWall);
      assert.equal(await rebindPlanarFace(wider, widerExact, deeper, deeperExact, bodyId, widerWall, client), deeperWall);
    }

    // Rename one endpoint of the wall while preserving the cutter geometry.
    const rename = id => id === 'p3' ? 'renamed-p3' : id;
    const renamedPocket = {
      ...widerPocket,
      points: widerPocket.points.map(point => ({...point, id: rename(point.id)})),
      constraints: widerPocket.constraints.map(constraint => constraint.kind === 'fixed' ? constraint : {
        ...constraint, a: rename(constraint.a), b: rename(constraint.b),
      }),
    };
    const renamed = {...wider, sketches: [profile, renamedPocket]};
    const renamedExact = await rebuild(renamed, widerExact);
    const linked = {id: 'round', bodyId: 'rounded', sourceBodyId: cut.bodyId,
      edgeKey: openingEdges[1], kind: 'fillet', size: 0.25};
    const rebuildLinked = (state, exact, feature = linked) => rebuildSketchBodies(
      {...state, edgeModifiers: [feature]}, exact, async request => backend.execute(request),
      client.inspectPlanarFaces, client.inspectBooleanTopology);
    const rounded = await rebuildLinked(source, oldExact);
    const resized = await rebuildLinked(wider, rounded);
    const output = exact => exact.bodies.find(body => body.id === linked.bodyId);
    assert.notEqual(output(rounded).brep, output(resized).brep);
    const snapshot = JSON.stringify(resized);
    await assert.rejects(rebuildLinked(renamed, resized), /ребро/);
    await assert.rejects(rebuildLinked(wider, resized, {...linked, size: 100}));
    assert.equal(JSON.stringify(resized), snapshot);
    const support = await wallIndex(widerExact, cut.bodyId, 7);
    await wallIndex(renamedExact, cut.bodyId, 7);
    await assert.rejects(
      rebindPlanarFace(wider, widerExact, renamed, renamedExact, cut.bodyId, support, client), /утрачено/);

    // The same edge now lies beyond the plate and leaves no wall in the result.
    const openPocket = {...wider, sketches: [profile, pocket(8)]};
    const openExact = await rebuild(openPocket, widerExact);
    assert.equal((await wallsAt(openExact, cut.bodyId, 11)).length, 0);
    await assert.rejects(
      rebindPlanarFace(wider, widerExact, openPocket, openExact, cut.bodyId, support, client), /утрачено|исчезла/);
  }
}

(async () => {
  occt = await import('occt-wasm');
  const kernel = await occt.OcctKernel.init();
  try {
    const {ExactKernelBackend} = load('../kernel/backend.ts');
    const backend = new ExactKernelBackend(kernel);
    await testRebind(backend);
    await testSketchCutLineage(backend);
    await testSketchCutWallRebind(backend, kernel);
    assert.equal(kernel.shapeCount, 0);
    console.log('PASS planar face rebinding through extrusion names and OCCT Boolean lineage');
  } finally {
    kernel[Symbol.dispose]();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
