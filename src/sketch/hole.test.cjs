const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function createLoader(occt) {
  const modules = new Map();
  function load(filename) {
    filename = path.resolve(__dirname, filename);
    if (modules.has(filename)) return modules.get(filename);
    const exports = {};
    modules.set(filename, exports);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
    }).outputText;
    vm.runInNewContext(code, {
      exports, Error, Float32Array, Int32Array, Uint32Array,
      require(name) {
        if (name === 'occt-wasm') return occt;
        if (name === '../kernel/client') {
          return {kernelClient: {
            execute() { throw Error('Unexpected browser client'); },
            inspectPlanarFaces() { throw Error('Unexpected browser client'); },
          }};
        }
        if (!name.startsWith('.')) return require(name);
        return load(path.resolve(path.dirname(filename), name + '.ts'));
      },
    });
    return exports;
  }
  return load;
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
}

async function main() {
  const occt = await import('occt-wasm');
  const load = createLoader(occt);
  const {ExactKernelBackend} = load('../kernel/backend.ts');
  const {createExactModelState} = load('../kernel/model.ts');
  const {traceBooleanChain} = load('booleanChain.ts');
  const {createCircleSketch, createRectangleSketch, validateSketchModelState} = load('model.ts');
  const {updateDerivedFeatureOrder} = load('cutGraph.ts');
  const {editDimension} = load('dimensionEdit.ts');
  const {createHole, editHole, holeCenter, holeParameters, holeTargets, validateHole, validateHoleEdit} = load('hole.ts');
  const {mirrorSketch} = load('mirror.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');
  const {threadLabel} = load('thread.ts');

  const plate = {...createRectangleSketch('plate-profile', 10, 8), origin: [-5, -4, 3]};
  const extrusion = {id: 'plate', sketchId: plate.id, bodyId: 'plate-body', depth: 10};
  const source = {
    version: 1, units: 'mm', sketches: [plate], extrusions: [extrusion],
    rootFeatureOrder: ['plate'], derivedFeatureOrder: [], featureRebuildOrder: ['plate'],
  };
  const params = {featureId: 'plate', role: 'end-cap', x: 2, y: -2, diameter: 2, depth: 2};
  const ids = {sketchId: 'hole-profile', cutId: 'hole', bodyId: 'hole-body'};
  assert.deepEqual(Array.from(holeTargets(source), feature => feature.id), ['plate']);
  assert.equal(validateHole(source, params), '');
  assert.equal(holeCenter(plate).x, 0);
  assert.equal(holeCenter(plate).y, 0);

  const snapshot = JSON.stringify(source);
  const invalidParams = [
    [{featureId: 'missing'}, /прямоугольное/],
    [{role: 'side'}, /грань/],
    [{x: NaN}, /координаты/],
    [{diameter: Infinity}, /Диаметр/],
    [{diameter: 0}, /Диаметр/],
    [{depth: -2}, /Глубина/],
    [{depth: 10}, /Глубина/],
    [{depth: 11}, /Глубина/],
    [{x: 4}, /внутри/],
    [{x: 4.5}, /внутри/],
    [{y: -5}, /внутри/],
  ];
  for (const [changes, error] of invalidParams) {
    assert.match(validateHole(source, {...params, ...changes}), error);
    assert.throws(() => createHole(source, {...params, ...changes}, ids), error);
  }
  assert.throws(() => createHole(source, params, {...ids, bodyId: extrusion.bodyId}));
  assert.equal(JSON.stringify(source), snapshot);

  const rotated = {...plate, constraints: [], points: Array.from(plate.points).reverse().map(point => ({
    ...point, x: (point.x - point.y) * Math.SQRT1_2, y: (point.x + point.y) * Math.SQRT1_2,
  }))};
  const rotatedSource = {...source, sketches: [rotated]};
  const center = holeCenter(rotated);
  near(center.x, -5 + Math.SQRT1_2);
  near(center.y, -4 + 9 * Math.SQRT1_2);
  assert.equal(validateHole(rotatedSource, {...params, ...center}), '');
  assert.match(validateHole(rotatedSource, {...params, x: -9, y: -3}), /внутри/);
  const malformed = {...plate, constraints: [], points: plate.points.map(point => ({...point, y: 0}))};
  assert.equal(holeTargets({...source, sketches: [malformed]}).length, 0);

  const tapered = {...plate, constraints: [], points: plate.points.map((point, index) =>
    index === 2 ? {...point, x: point.x - 1} : point,
  )};
  const circle = createCircleSketch(plate.id);
  const styled = {name: 'Plate', color: '#123456', visible: true};
  const modified = createHole(source, params, ids);
  const unsupported = [
    {...source, sketches: [circle]},
    {...source, sketches: [tapered]},
    {...source, sketches: [{...plate, plane: 'XZ'}]},
    {...source, sketches: [{...plate, holes: ['inner']}, {...createCircleSketch('inner', 1), origin: [0, 0, 3]}]},
    {...source, suppressedFeatures: [{featureId: extrusion.id, output: styled}]},
    {...source, shellFeatures: [{
      id: 'shell', bodyId: 'shell-body', sourceBodyId: extrusion.bodyId,
      role: 'start-cap', thickness: 1, direction: 'inward',
    }]},
    modified,
    {...modified, suppressedFeatures: [{featureId: ids.cutId, output: styled}]},
  ];
  for (const variant of unsupported) {
    assert.equal(holeTargets(variant).length, 0);
    assert.match(validateHole(variant, params), /прямоугольное/);
    assert.throws(() => createHole(variant, params, ids), /прямоугольное/);
  }

  const throughParams = {...params, through: true, depth: NaN};
  assert.equal(validateHole(source, throughParams), '');
  const through = createHole(source, throughParams, ids);
  const throughCut = through.cuts[0];
  const sinkParams = {...params, x: 0, y: 0, countersink: {diameter: 4, angle: 90}};
  const sunk = createHole(source, sinkParams, ids);
  assert.deepEqual({...holeParameters(sunk, ids.cutId).countersink}, sinkParams.countersink);
  assert.equal(editHole(sunk, ids.cutId, params).cuts[0].countersink, undefined);
  for (const patch of [
    {depth: 1}, {x: 3}, {y: -2}, {diameter: 4},
    ...[0, 180, NaN, 30].map(angle => ({countersink: {diameter: 4, angle}})),
  ]) {
    assert.match(validateHole(source, {...sinkParams, ...patch}), /зенковк/i);
    assert.throws(() => editHole(sunk, ids.cutId, {...sinkParams, ...patch}), /зенковк/i);
  }
  const sunkThrough = editHole(sunk, ids.cutId, {...sinkParams, through: true});
  assert.throws(() => validateSketchModelState({...sunkThrough, extrusions: [{...extrusion, depth: -1}]}), /зенковк/i);
  assert.throws(() => editDimension(sunk, ids.sketchId, 'radius', 2), /зенковк/i);
  const boreParams = {...params, x: 0, y: 0, counterbore: {diameter: 4, depth: 1}};
  const bored = editHole(sunk, ids.cutId, boreParams);
  assert.deepEqual({...holeParameters(bored, ids.cutId).counterbore}, boreParams.counterbore);
  assert.equal(Object.hasOwn(bored.cuts[0], 'countersink'), false);
  assert.deepEqual({...editHole(bored, ids.cutId, sinkParams).cuts[0].countersink}, sinkParams.countersink);
  for (const plainParams of [params, throughParams]) {
    assert.equal(Object.hasOwn(editHole(bored, ids.cutId, plainParams).cuts[0], 'counterbore'), false);
  }
  for (const patch of [
    {depth: 1},
    {x: 3},
    {y: -2},
    {diameter: 4},
    {counterbore: {diameter: Infinity, depth: 1}},
    {counterbore: {diameter: 4, depth: 0}},
    {counterbore: {diameter: 4, depth: NaN}},
    {countersink: sinkParams.countersink},
  ]) {
    const invalid = {...boreParams, ...patch};
    assert.notEqual(validateHole(source, invalid), '');
    assert.throws(() => editHole(bored, ids.cutId, invalid));
  }
  const boredThrough = editHole(bored, ids.cutId, {...boreParams, through: true});
  assert.throws(() => validateSketchModelState({...boredThrough, extrusions: [{...extrusion, depth: -1}]}));
  assert.throws(() => editDimension(bored, ids.sketchId, 'radius', 2));

  const throughSketch = through.sketches[1];
  assert.ok(throughCut.throughHole);
  assert.equal(Object.hasOwn(throughCut, 'blindHole'), false);
  assert.equal(throughCut.depth, extrusion.depth);
  assert.deepEqual({...holeParameters(through, ids.cutId)}, {...throughParams, depth: extrusion.depth});
  assert.equal(validateSketchModelState(JSON.parse(JSON.stringify(through))).cuts[0].throughHole, true);
  assert.throws(() => validateSketchModelState({...through, cuts: [{...throughCut, throughHole: false}]}), /сквозное отверстие/);
  assert.throws(() => validateSketchModelState({...through, cuts: [{...throughCut, blindHole: true}]}), /сквозное отверстие/);
  const {targetCap: throughCap, ...unsupportedThroughCut} = throughCut;
  assert.throws(() => validateSketchModelState({...through, cuts: [unsupportedThroughCut]}), /опору на грань/);
  assert.throws(() => validateSketchModelState({...through, sketches: [plate, {...tapered, id: throughSketch.id}]}), /круглый профиль/);
  assert.throws(() => editDimension(through, plate.id, 'width', 7.5), /внутри/);
  assert.throws(() => editDimension(through, throughSketch.id, 'radius', 2.5), /внутри/);
  assert.match(validateHole(source, {...throughParams, x: 4}), /внутри/);
  const resizedStock = {...through, extrusions: [{...extrusion, depth: -6}]};
  const canonicalThrough = validateSketchModelState(resizedStock);
  assert.equal(canonicalThrough.cuts[0].depth, 6);
  assert.equal(holeParameters(resizedStock, ids.cutId).depth, 6);

  const cut = modified.cuts[0];
  const circleSketch = modified.sketches[1];
  assert.equal(validateSketchModelState(JSON.parse(JSON.stringify(modified))).cuts[0].blindHole, true);
  assert.throws(() => validateSketchModelState({...modified, cuts: [{...cut, blindHole: false}]}), /глухое отверстие/);
  const {targetCap, ...unsupportedCut} = cut;
  assert.throws(() => validateSketchModelState({...modified, cuts: [unsupportedCut]}), /опору на грань/);
  assert.throws(() => validateSketchModelState({...modified, sketches: [plate, {...tapered, id: circleSketch.id}]}), /круглый профиль/);
  assert.throws(() => validateSketchModelState({...modified, sketches: [tapered, circleSketch]}), /прямоугольное/);
  assert.throws(() => editDimension(modified, plate.id, 'width', 7.5), /внутри/);
  assert.throws(() => editDimension(modified, circleSketch.id, 'radius', 2.5), /внутри/);
  const enlarged = editDimension(modified, circleSketch.id, 'radius', 1.5);
  assert.equal(enlarged.cuts[0].blindHole, true);

  const shifted = {
    ...circleSketch,
    constraints: circleSketch.constraints.map(constraint =>
      constraint.id === 'fix' ? {...constraint, x: 2.5} : constraint,
    ),
  };
  assert.throws(() => validateSketchModelState({...modified, sketches: [plate, shifted]}), /внутри/);
  const tangent = {...circleSketch, origin: [4, params.y, circleSketch.origin[2]]};
  assert.throws(() => validateSketchModelState({...modified, sketches: [plate, tangent]}), /внутри/);

  const downstream = {id: 'downstream', sketchId: circleSketch.id, bodyId: 'downstream-body', targetBodyId: ids.bodyId, depth: -4};
  const chained = updateDerivedFeatureOrder({...modified, cuts: [cut, downstream]});
  assert.equal(validateSketchModelState(chained).cuts[0].blindHole, true);

  const {blindHole, ...legacyCut} = cut;
  const legacy = {...modified, sketches: [plate, tangent], cuts: [{...legacyCut, depth: 12}]};
  assert.equal(Object.hasOwn(validateSketchModelState(legacy).cuts[0], 'blindHole'), false);

  const editedParams = {...params, role: 'start-cap', x: 0, y: 0, diameter: 6, depth: 3};
  const mirrored = mirrorSketch(chained, circleSketch.id, {
    axis: 'v', offset: 1, name: 'Linked circle', linked: true,
  }, ['linked-profile']);
  const beforeEdit = JSON.stringify(mirrored);
  assert.deepEqual({...holeParameters(mirrored, cut.id)}, params);
  assert.match(validateHoleEdit(mirrored, cut.id, {...editedParams, x: params.x, y: params.y}), /внутри/);
  assert.match(validateHoleEdit(mirrored, cut.id, {...editedParams, featureId: 'missing'}), /выдавливание/);
  assert.match(validateHoleEdit(mirrored, cut.id, {...editedParams, depth: 10}), /Глубина/);
  assert.match(validateHoleEdit(mirrored, cut.id, {...editedParams, role: 'side'}), /грань/);
  assert.throws(() => editHole(mirrored, cut.id, {...editedParams, diameter: NaN}), /Диаметр/);
  assert.throws(() => holeParameters(legacy, cut.id), /глухое отверстие/);
  assert.throws(() => editHole(legacy, cut.id, editedParams), /глухое отверстие/);
  assert.throws(() => editHole(unsupported.at(-1), cut.id, editedParams), /подавленную/);
  assert.equal(validateHoleEdit(mirrored, cut.id, editedParams), '');
  const edited = editHole(mirrored, cut.id, editedParams);
  assert.equal(JSON.stringify(mirrored), beforeEdit);
  assert.deepEqual({...holeParameters(edited, cut.id)}, editedParams);
  assert.deepEqual({...edited.cuts[0], targetCap: {...edited.cuts[0].targetCap}}, {
    ...cut, targetCap: {featureId: params.featureId, role: editedParams.role}, depth: editedParams.depth,
  });
  assert.equal(JSON.stringify(edited.cuts[1]), JSON.stringify(mirrored.cuts[1]));
  assert.equal(JSON.stringify(edited.featureRebuildOrder), JSON.stringify(mirrored.featureRebuildOrder));
  assert.deepEqual(Array.from(edited.sketches[1].constraints, constraint => constraint.id), ['fix', 'radius', 'direction']);
  const linkedBefore = mirrored.sketches[2];
  const linkedAfter = edited.sketches[2];
  assert.equal(linkedAfter.id, linkedBefore.id);
  assert.equal(JSON.stringify(linkedAfter.mirrorLink), JSON.stringify(linkedBefore.mirrorLink));
  assert.deepEqual(Array.from(linkedAfter.origin), [0, 0, plate.origin[2]]);
  near(Math.abs(linkedAfter.points[1].x - linkedAfter.points[0].x), 3);

  const localCircle = {
    ...circleSketch, origin: [params.x - 0.5, params.y + 0.5, circleSketch.origin[2]],
    points: [{id: 'center', x: 0.5, y: -0.5}, {id: 'rim', x: 0.5, y: -1.5}],
    constraintAngle: 90,
    constraints: circleSketch.constraints.map(constraint =>
      constraint.id === 'fix' ? {...constraint, x: 0.5, y: -0.5} : constraint,
    ),
  };
  const altered = {...modified, sketches: [plate, localCircle]};
  assert.deepEqual({...holeParameters(altered, cut.id)}, params);
  const localEdited = editHole(altered, cut.id, editedParams);
  assert.deepEqual({...holeParameters(localEdited, cut.id)}, editedParams);
  assert.deepEqual(Array.from(localEdited.sketches[1].origin), [-0.5, 0.5, plate.origin[2]]);
  near(localEdited.sketches[1].points[1].x, 0.5);
  near(localEdited.sketches[1].points[1].y, -3.5);
  assert.equal(localEdited.sketches[1].constraintAngle, 90);
  // The rim may rotate as the diameter changes if its X projection is fixed.
  const projected = {
    ...circleSketch,
    points: [{id:'center',x:0,y:0},{id:'rim',x:0.6,y:0.8}],
    constraints: [...circleSketch.constraints.slice(0,2),
      {id:'projection',kind:'dx',a:'center',b:'rim',value:0.6}],
  };
  const resized = editHole({...modified,sketches:[plate,projected]},cut.id,editedParams);
  near(resized.sketches[1].points[1].x,0.6);
  near(resized.sketches[1].points[1].y,Math.sqrt(9-0.36));
  near(holeParameters(resized,cut.id).diameter,6);

  const fixedRim = {
    ...localCircle,
    constraints: [...localCircle.constraints, {id: 'rim-fixed', kind: 'fixed', pointId: 'rim', x: 0.5, y: -1.5}],
  };
  const fixed = {...altered, sketches: [plate, fixedRim]};
  assert.throws(() => editHole(fixed, cut.id, editedParams), /ограничений/);


  const unexpectedKernelCall = () => { throw Error('Unexpected kernel execution'); };
  for (const sign of [-1, 1]) {
    const tooThin = {...modified, extrusions: [{...extrusion, depth: sign * cut.depth}]};
    await assert.rejects(rebuildSketchBodies(tooThin, createExactModelState(), unexpectedKernelCall), /меньше глубины/);
  }

  const thread = {size: 'M6', depth: 3, hand: 'left'};
  const threadedParams = {...params, x: 0, y: 0, diameter: 5, depth: 4, thread};
  assert.equal(threadLabel(thread), 'M6×1 LH · 3 мм');
  assert.equal(threadLabel({...thread, hand: 'right'}), 'M6×1 · 3 мм');
  const threadCases = [
    threadedParams,
    {...threadedParams, through: true, depth: NaN},
    {...threadedParams, counterbore: {diameter: 7, depth: 1}},
    {...threadedParams, through: true, depth: NaN, countersink: {diameter: 7, angle: 90}},
  ];
  for (const threaded of threadCases) {
    assert.equal(validateHole(source, threaded), '');
    const model = createHole(source, threaded, ids);
    const reloaded = validateSketchModelState(JSON.parse(JSON.stringify(model)));
    assert.deepEqual({...reloaded.cuts[0].thread}, thread);
    const retrieved = holeParameters(reloaded, ids.cutId);
    assert.deepEqual({...retrieved.thread}, thread);
    const changed = editHole(reloaded, ids.cutId, {...retrieved, thread: {...thread, hand: 'right', depth: 1}});
    assert.deepEqual({...changed.cuts[0].thread}, {...thread, hand: 'right', depth: 1});
    assert.equal(JSON.stringify(changed.sketches), JSON.stringify(reloaded.sketches));
    const {thread: removed, ...unthreaded} = retrieved;
    assert.equal(Object.hasOwn(editHole(changed, ids.cutId, unthreaded).cuts[0], 'thread'), false);
  }
  const threaded = createHole(source, threadCases[2], ids);
  const threadedCut = threaded.cuts[0];
  const {blindHole: threadedMarker, ...unmarkedThreadedCut} = threadedCut;
  assert.throws(() => validateSketchModelState({...threaded, cuts: [unmarkedThreadedCut]}), /резьба требует/);
  for (const invalidThread of [
    null, [], {}, {...thread, pitch: 1}, {...thread, size: 'M7'}, {...thread, hand: 'other'},
    {...thread, depth: 0}, {...thread, depth: -1}, {...thread, depth: Infinity}, {...thread, depth: 3.01},
  ]) {
    const invalid = {...threadCases[2], thread: invalidThread};
    assert.notEqual(validateHole(source, invalid), '');
    assert.throws(() => editHole(threaded, ids.cutId, invalid));
    assert.throws(() => validateSketchModelState({...threaded, cuts: [{...threadedCut, thread: invalidThread}]}));
  }
  assert.throws(() => createHole(source, {...threadedParams, x: 2}, ids), /Наружный диаметр резьбы/);
  assert.throws(() => createHole(source, {...threadedParams, diameter: 5.01}, ids), /Диаметр отверстия для резьбы/);
  assert.throws(() => editDimension(threaded, ids.sketchId, 'radius', 2.45), /Диаметр отверстия для резьбы/);
  const threadedThrough = createHole(source, threadCases[3], ids);
  await assert.rejects(rebuildSketchBodies(
    {...threadedThrough, extrusions: [{...extrusion, depth: -3.5}]},
    createExactModelState(), unexpectedKernelCall,
  ), /Глубина резьбы/);

  const kernel = await occt.OcctKernel.init();
  try {
    const backend = new ExactKernelBackend(kernel);
    const run = async request => backend.execute(request);
    const inspect = async brep => backend.inspectPlanarFaces(brep);
    for (const {thread: annotation, ...geometry} of threadCases) {
      const volumes = [];
      for (const hole of [geometry, {...geometry, thread: annotation}]) {
        const model = createHole(source, hole, ids);
        const result = await rebuildSketchBodies(model, createExactModelState(), run, inspect);
        const output = result.bodies.find(body => body.id === ids.bodyId);
        volumes.push((await run({op: 'inspect', brep: output.brep})).volume);
      }
      assert.equal(volumes[0], volumes[1]);
    }
    for (const [model, depth] of [[sunk, 2], [sunkThrough, 10]]) {
      const bodies = await rebuildSketchBodies(model, createExactModelState(), run, inspect);
      const output = bodies.bodies.find(body => body.id === ids.bodyId);
      near((await run({op: 'inspect', brep: output.brep})).volume, 800 - Math.PI * (depth + 4/3));
      const rows = await traceBooleanChain(model, bodies, ids.cutId, {
        inspectPlanarFaces: inspect,
        inspectBooleanTopology: async request => backend.inspectBooleanTopology(request),
      });
      assert.ok(rows.some(row => row.kind === 'face' && row.key.includes('start-cap')));
    }
    const inspectThrough = async (bodies, thickness) => {
      const output = bodies.bodies.find(body => body.id === ids.bodyId);
      const result = await run({op: 'inspect', brep: output.brep});
      assert.equal(result.topology.solids, 1);
      assert.equal(result.topology.faces, 7);
      near(result.volume, (80 - Math.PI) * Math.abs(thickness));
      const {faces, cylinders, edgeFaces} = backend.inspectPlanarFaces(output.brep, true);
      assert.equal(faces.length, 6);
      assert.equal(cylinders.length, 1);
      const [cylinder] = cylinders;
      near(cylinder.radius, 1);
      const caps = faces.filter(face => Math.abs(face.normal[2]) > 1 - 1e-6);
      assert.equal(caps.length, 2);
      for (const [z, direction] of [[plate.origin[2], -1], [plate.origin[2] + thickness, 1]]) {
        const cap = caps.find(face => Math.abs(face.origin[2] - z) < 1e-6);
        assert.ok(cap);
        near(cap.normal[2], direction * Math.sign(thickness));
        assert.ok(edgeFaces.some(adjacent => adjacent.includes(cap.faceIndex) && adjacent.includes(cylinder.faceIndex)));
      }
    };

    for (const depth of [10, -10]) {
      for (const role of ['start-cap', 'end-cap']) {
        const initial = {...source, extrusions: [{...extrusion, depth}]};
        const next = createHole(initial, {...params, role}, ids);
        assert.deepEqual(Array.from(next.derivedFeatureOrder), [ids.cutId]);
        assert.deepEqual(Array.from(next.featureRebuildOrder), [extrusion.id, ids.cutId]);
        assert.deepEqual(Array.from(next.rootFeatureOrder), [extrusion.id]);
        assert.equal(next.cuts[0].targetCap.featureId, extrusion.id);
        assert.equal(next.cuts[0].targetCap.role, role);
        assert.equal(next.cuts[0].depth, params.depth);

        for (const through of [false, true]) {
          const counterbored = createHole(initial, {...boreParams, role, through}, ids);
          const bodies = await rebuildSketchBodies(counterbored, createExactModelState(), run, inspect);
          const output = bodies.bodies.find(body => body.id === ids.bodyId);
          const result = await run({op: 'inspect', brep: output.brep});
          assert.equal(result.topology.solids, 1);
          const boreDepth = through ? Math.abs(depth) : boreParams.depth;
          const pilotRadius = boreParams.diameter / 2;
          const entryRadius = boreParams.counterbore.diameter / 2;
          const removed = Math.PI * (
            entryRadius ** 2 * boreParams.counterbore.depth +
            pilotRadius ** 2 * (boreDepth - boreParams.counterbore.depth)
          );
          near(result.volume, 80 * Math.abs(depth) - removed);
          const rows = await traceBooleanChain(counterbored, bodies, ids.cutId, {
            inspectPlanarFaces: inspect,
            inspectBooleanTopology: async request => backend.inspectBooleanTopology(request),
          });
          const hasFace = key => rows.some(row => row.kind === 'face' && row.key.includes(key));
          assert.ok(hasFace('counterbore-shoulder'));
          assert.equal(hasFace('cut-floor'), !through);
        }

        const capZ = plate.origin[2] + (role === 'end-cap' ? depth : 0);
        assert.deepEqual(Array.from(next.sketches[1].origin), [params.x, params.y, capZ]);
        const persisted = JSON.parse(JSON.stringify(next));
        assert.equal(persisted.cuts[0].blindHole, true);
        const rebuilt = await rebuildSketchBodies(persisted, createExactModelState(), run, inspect);
        const output = rebuilt.bodies.find(body => body.id === ids.bodyId);
        const result = await run({op: 'inspect', brep: output.brep});
        assert.equal(result.topology.solids, 1);
        near(result.volume, 80 * Math.abs(depth) - params.depth * Math.PI);
        const normal = (role === 'end-cap' ? 1 : -1) * Math.sign(depth);
        const floorZ = capZ - normal * params.depth;
        const {faces} = await inspect(output.brep);
        const floor = faces.filter(face => Math.abs(face.origin[2] - floorZ) < 1e-6);
        assert.equal(floor.length, 1);
        near(floor[0].origin[0], params.x);
        near(floor[0].origin[1], params.y);
        near(floor[0].normal[2], normal);

        const newRole = role === 'start-cap' ? 'end-cap' : 'start-cap';
        const newParams = {...editedParams, role: newRole};
        const changed = editHole(persisted, ids.cutId, newParams);
        assert.deepEqual({...holeParameters(changed, ids.cutId)}, newParams);
        const changedCapZ = plate.origin[2] + (newRole === 'end-cap' ? depth : 0);
        assert.deepEqual(Array.from(changed.sketches[1].origin), [0, 0, changedCapZ]);
        const changedBodies = await rebuildSketchBodies(changed, createExactModelState(), run, inspect);
        const changedOutput = changedBodies.bodies.find(body => body.id === ids.bodyId);
        const changedResult = await run({op: 'inspect', brep: changedOutput.brep});
        assert.equal(changedResult.topology.solids, 1);
        near(changedResult.volume, 80 * Math.abs(depth) - newParams.depth * 9 * Math.PI);
        const changedFloorZ = changedCapZ + normal * newParams.depth;
        const changedFaces = await inspect(changedOutput.brep);
        const changedFloor = changedFaces.faces.find(face => Math.abs(face.origin[2] - changedFloorZ) < 1e-6);
        assert.ok(changedFloor);
        near(changedFloor.origin[0], newParams.x);
        near(changedFloor.origin[1], newParams.y);
        near(changedFloor.normal[2], -normal);

        const throughFromBlind = editHole(next, ids.cutId, {...throughParams, role: newRole});
        const expectedCut = {...throughCut, targetCap: {...throughCap, role: newRole}};
        assert.equal(JSON.stringify(throughFromBlind.cuts[0]), JSON.stringify(expectedCut));
        const throughOriginZ = plate.origin[2] + (newRole === 'end-cap' ? depth : 0);
        assert.deepEqual(Array.from(throughFromBlind.sketches[1].origin), [params.x, params.y, throughOriginZ]);
        const throughBodies = await rebuildSketchBodies(throughFromBlind, rebuilt, run, inspect);
        await inspectThrough(throughBodies, depth);

        const changedThickness = -Math.sign(depth) * 6;
        const changedStock = {...throughFromBlind, extrusions: [{...extrusion, depth: changedThickness}]};
        const resizedThroughBodies = await rebuildSketchBodies(changedStock, throughBodies, run, inspect);
        await inspectThrough(resizedThroughBodies, changedThickness);

        const blindAgain = editHole(changedStock, ids.cutId, {...params, role});
        assert.equal(blindAgain.cuts[0].blindHole, true);
        assert.equal(Object.hasOwn(blindAgain.cuts[0], 'throughHole'), false);
        assert.equal(blindAgain.cuts[0].id, ids.cutId);
        assert.equal(blindAgain.cuts[0].sketchId, ids.sketchId);
        assert.equal(blindAgain.cuts[0].bodyId, ids.bodyId);
        const blindBodies = await rebuildSketchBodies(blindAgain, resizedThroughBodies, run, inspect);
        const blindOutput = blindBodies.bodies.find(body => body.id === ids.bodyId);
        near((await run({op: 'inspect', brep: blindOutput.brep})).volume, 80 * 6 - params.depth * Math.PI);
        assert.equal((await inspect(blindOutput.brep)).faces.length, 7);

      }
    }
    const chainedBodies = await rebuildSketchBodies(chained, createExactModelState(), run, inspect);
    const chainedOutput = chainedBodies.bodies.find(body => body.id === downstream.bodyId);
    near((await run({op: 'inspect', brep: chainedOutput.brep})).volume, 800 - 4 * Math.PI);
    const changedChain = editHole(mirrored, cut.id, {...editedParams, role: 'end-cap'});
    const changedChainBodies = await rebuildSketchBodies(changedChain, chainedBodies, run, inspect);
    const changedChainOutput = changedChainBodies.bodies.find(body => body.id === downstream.bodyId);
    near((await run({op: 'inspect', brep: changedChainOutput.brep})).volume, 800 - 36 * Math.PI);


    const secondCircle = {...createCircleSketch('second-circle', 0.5), origin: [-2, 1, 13]};
    const secondCut = {...downstream, sketchId: secondCircle.id};
    const throughChain = updateDerivedFeatureOrder({
      ...through, sketches: [...through.sketches, secondCircle], cuts: [throughCut, secondCut],
    });
    const throughChainBodies = await rebuildSketchBodies(throughChain, createExactModelState(), run, inspect);
    const throughChainOutput = throughChainBodies.bodies.find(body => body.id === secondCut.bodyId);
    near((await run({op: 'inspect', brep: throughChainOutput.brep})).volume, 800 - 11 * Math.PI);
    const history = await traceBooleanChain(resizedStock, await rebuildSketchBodies(
      resizedStock, createExactModelState(), run, inspect,
    ), ids.cutId, {
      inspectPlanarFaces: inspect,
      inspectBooleanTopology: async request => backend.inspectBooleanTopology(request),
    });
    assert.ok(history.some(row => row.kind === 'face' && row.key.includes('start-cap')));
    assert.ok(history.some(row => row.kind === 'face' && row.key.includes('end-cap')));
    assert.ok(history.every(row => !row.key.includes('cut-floor')));

    const legacyThrough = {...modified, cuts: [{...legacyCut, depth: 12}]};
    const legacyBodies = await rebuildSketchBodies(legacyThrough, createExactModelState(), run, inspect);
    const legacyOutput = legacyBodies.bodies.find(body => body.id === ids.bodyId);
    near((await run({op: 'inspect', brep: legacyOutput.brep})).volume, 800 - 10 * Math.PI);

    const reversed = {...modified, extrusions: [{...extrusion, depth: -6}]};
    const updated = await rebuildSketchBodies(reversed, createExactModelState(), run, inspect);
    const output = updated.bodies.find(body => body.id === ids.bodyId);
    near((await run({op: 'inspect', brep: output.brep})).volume, 80 * 6 - params.depth * Math.PI);
    const {faces} = await inspect(output.brep);
    assert.ok(faces.some(face => Math.abs(face.origin[2] - (plate.origin[2] - 6 + params.depth)) < 1e-6));
    assert.equal(kernel.shapeCount, 0);
    console.log('PASS: Blind and through holes, cap topology, and chained OCCT rebuilds on signed extrusions');
  } finally {
    kernel[Symbol.dispose]();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
