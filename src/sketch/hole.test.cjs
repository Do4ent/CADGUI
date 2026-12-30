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
      exports, Float32Array, Int32Array, Uint32Array,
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
  const {createCircleSketch, createRectangleSketch} = load('model.ts');
  const {createHole, holeCenter, holeTargets, validateHole} = load('hole.ts');
  const {rebuildSketchBodies} = load('rebuild.ts');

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

  const kernel = await occt.OcctKernel.init();
  try {
    const backend = new ExactKernelBackend(kernel);
    const run = async request => backend.execute(request);
    const inspect = async brep => backend.inspectPlanarFaces(brep);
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

        const capZ = plate.origin[2] + (role === 'end-cap' ? depth : 0);
        assert.deepEqual(Array.from(next.sketches[1].origin), [params.x, params.y, capZ]);
        const persisted = JSON.parse(JSON.stringify(next));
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
      }
    }
    assert.equal(kernel.shapeCount, 0);
    console.log('PASS: Blind hole validation, feature order, and OCCT cavity volume and orientation on signed extrusions');
  } finally {
    kernel[Symbol.dispose]();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
