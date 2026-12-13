/** Check OCCT generation data against geometry, independent of edge/face enumeration. */
const assert = require('node:assert/strict');

async function run() {
  const {OcctKernel} = await import('occt-wasm');
  const kernel = await OcctKernel.init();
  const initial = kernel.shapeCount;
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} differs from ${b}`);
  try {
    for (const [width, depth, shift] of [[7, 5, 0], [11, -3, 2]]) {
      const mark = kernel.checkpoint();
      try {
        const points = [[0, 0], [width, 0], [width, 4], [0, 4]].map(([x, y]) => ({x, y, z: 2}));
        const edges = points.map((p, i) => kernel.makeLineEdge(p, points[(i + 1) % points.length]));
        const profile = kernel.makeFace(kernel.makeWire([...edges.slice(shift), ...edges.slice(0, shift)]));
        const source = kernel.getSubShapes(profile, 'edge');
        const history = kernel.extrudeWithHistory(profile, 0, 0, depth, [], 2147483647);
        const faces = kernel.getSubShapes(history.result, 'face');
        assert.equal(faces.length, 6);
        const centers = faces.map(face => kernel.getSurfaceCenterOfMass(face));
        const seen = new Set();
        for (const [indices, z] of [[history.firstShapeIndexed, 2], [history.lastShapeIndexed, 2 + depth]]) {
          assert.equal(indices.length, 1);
          seen.add(indices[0]);
          near(centers[indices[0]].z, z);
        }
        // Each straight profile edge generates one TopAbs_FACE (kind 4).
        const generated = history.edgeGeneratedIndexed;
        assert.equal(generated.length, source.length * 5);
        for (let i = 0; i < generated.length; i += 5) {
          const [input, edge, count, kind, face] = generated.slice(i, i + 5);
          assert.deepEqual([input, count, kind], [0, 1, 4]);
          const p = kernel.getLinearCenterOfMass(source[edge]);
          const center = centers[face];
          near(center.x, p.x);
          near(center.y, p.y);
          near(center.z, p.z + depth / 2);
          seen.add(face);
        }
        assert.equal(seen.size, 6);
        const reopened = kernel.fromBREP(kernel.toBREP(history.result));
        near(kernel.getVolume(reopened), width * 4 * Math.abs(depth));
      } finally {
        kernel.releaseSince(mark);
      }
      assert.equal(kernel.shapeCount, initial);
    }
    console.log('PASS indexed OCCT source-edge walls and signed caps after dimensional and traversal changes');
  } finally {
    kernel[Symbol.dispose]();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
