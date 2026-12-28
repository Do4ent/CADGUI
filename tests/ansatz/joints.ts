import {reverseMateAxis, sliderAssemblyMateFromPoses, hingeAssemblyMateFromPoses, resolveAssemblyPoses, type AssemblyPlacement} from '../../src/documents/assemblyMates';
import type {AnsatzModel, Constraint, Entity, SolveEnvelope, Vec3} from 'ansatz-wasm/types/ansatz';

function vector(x = 0, y = 0, z = 0): Vec3 {
  return {x, y, z};
}

function rigid(id: number, x: number, y: number, z: number, angle = 0): Entity {
  return {
    id,
    geometry: {
      type: 'rigid3',
      pose: {translation: vector(x, y, z), rotation: {vector: [0, 0, angle]}}
    }
  };
}

const fixed: Constraint = {id: 1, kind: {type: 'fixed', a: 1}};

function revolute(
  id: number, a: number, b: number, aOrigin: Vec3, bOrigin: Vec3, drive?: number,
  direction = vector(0, 0, 1)
): Constraint {
  return {
    id,
    kind: {
      type: 'revolute', a, b,
      a_axis: {origin: aOrigin, direction},
      b_axis: {origin: bOrigin, direction},
      a_ref: vector(1), b_ref: vector(1),
      drive
    }
  };
}

export function runJoints(solve: (model: unknown) => SolveEnvelope) {
  function report(name: string, model: AnsatzModel) {
    const envelope = solve(model);
    if (!envelope.ok) {
      throw new Error(`${name}: ${envelope.error.kind}: ${envelope.error.message}`);
    }
    return envelope.result;
  }

  const seed = [rigid(1, 0, 0, 0), rigid(2, 0.1, 0.2, 0.3, -0.2)];
  // The moving body's local pivot lies one unit from its origin.
  const hinge = (entities: Entity[], drive?: number): AnsatzModel => ({
    entities,
    constraints: [fixed, revolute(2, 1, 2, vector(), vector(1), drive)]
  });
  const free = report('free hinge', hinge(seed));
  const driven = report('driven hinge', hinge(free.entities, 0.4));
  const repeated = report('repeated hinge drive', hinge(driven.entities, 0.4));
  const zero = report('zero hinge drive', hinge(repeated.entities, 0));

  // Coincident world pivot at (3,-2,1) with a nonzero follower anchor.
  const shifted = report('shifted leader pivot', {
    entities: [rigid(1, 0, 0, 0), rigid(2, 2, -2, 0)],
    constraints: [fixed, revolute(2, 1, 2, vector(3,-2,1), vector(1,0,1), -0.6)],
  });

  // Three links form a triangle with pivots at (0, 0), (2, 0), and (3, 1).
  // Perturb both moving links near this assembly branch before solving.
  const loop = report('triangular linkage', {
    entities: [rigid(1, 0, 0, 0), rigid(2, 0.1, 0.2, 0.1, 0.2), rigid(3, 2.1, 0.1, -0.1, -0.2)],
    constraints: [
      fixed,
      revolute(2, 1, 2, vector(), vector()),
      revolute(3, 2, 3, vector(2), vector()),
      revolute(4, 3, 1, vector(1, 1), vector(3, 1))
    ]
  });

  // One pair of anchors cannot satisfy two different distance targets.
  const conflict = report('opposing distance targets', {
    entities: [rigid(1, 0, 0, 0), rigid(2, 3, 0, 0)],
    constraints: [
      fixed,
      {id: 2, kind: {type: 'distance', a: 1, b: 2, value: 2}},
      {id: 3, kind: {type: 'distance', a: 1, b: 2, value: 4}}
    ]
  });

  const obliqueDrive = (angle: number) => report('oblique hinge through shifted pivot', {
    entities: [rigid(1, 0, 0, 0), rigid(2, 2, -2, 0)],
    constraints: [fixed, revolute(2, 1, 2, vector(3,-2,1), vector(1,0,1), angle, vector(0,0.6,0.8))],
  });

  const direction = vector(0,0.6,0.8);
  const slider = report('oblique slider', {
    entities: [rigid(1,0,0,0),rigid(2,2,-2,0)],
    constraints: [fixed, {id:2,kind:{
      type:'prismatic',a:1,b:2,a_axis:{origin:vector(2,-2,0),direction},
      b_axis:{origin:vector(),direction},a_ref:vector(1),b_ref:vector(1),roll:0,drive:-5,
    }}],
  });
  const results = {slider, oblique: obliqueDrive(0.5), reversed: obliqueDrive(-0.5), free, driven, repeated, zero, shifted, loop, conflict};
  return Object.fromEntries(Object.entries(results).map(([name, {outcome, diagnostics, entities}]) => [
    name,
    {
      outcome,
      diagnostics,
      poses: outcome !== 'converged' || diagnostics.conflicts.length ? null : entities.map(({id, geometry}) => {
        if (geometry.type !== 'rigid3') throw new Error(`${name}: expected rigid body ${id}`);
        return {id, translation: geometry.pose.translation, rotation: geometry.pose.rotation.vector};
      })
    }
  ]));
}

// Same zero frame as the reference revolute at the leader origin. Reusing the
// captured transform ensures repeated drives cannot accumulate rotation.
export function nativeHinge() {
  const placements: AssemblyPlacement[] = [
    {id:'ground', position:[0,0,0], rotation:[0,0,0]},
    {id:'arm', position:[-1,0,0], rotation:[0,0,0]},
  ];
  const capture = hingeAssemblyMateFromPoses(resolveAssemblyPoses(placements, []), 'ground', 'arm', 0, 'Z');
  const pose = (radians: number) => resolveAssemblyPoses(placements, [
    {...capture, hingeAngle:radians * 180 / Math.PI},
  ]).get('arm')!;
  const shiftedPlacements: AssemblyPlacement[] = [
    placements[0], {...placements[1], position:[2,-2,0]},
  ];
  const shiftedMate = hingeAssemblyMateFromPoses(resolveAssemblyPoses(shiftedPlacements, []),
    'ground', 'arm', -0.6 * 180 / Math.PI, 'Z', [3,-2,1]);
  const shifted = resolveAssemblyPoses(shiftedPlacements, [shiftedMate]).get('arm')!;
  const obliqueMate = hingeAssemblyMateFromPoses(resolveAssemblyPoses(shiftedPlacements, []),
    'ground','arm', 0.5 * 180 / Math.PI, [0,3,4], [3,-2,1]);
  const oblique = resolveAssemblyPoses(shiftedPlacements, [obliqueMate]).get('arm')!;
  // Compare a positive angle around the reversed axis with a negative solver drive.
  const reversed = resolveAssemblyPoses(shiftedPlacements, [{
    ...obliqueMate, hingeAxis: reverseMateAxis(obliqueMate.hingeAxis), angularLimits: [0, 90],
  }]).get('arm')!;
  const rail=sliderAssemblyMateFromPoses(resolveAssemblyPoses(shiftedPlacements, []),
    'ground','arm',-5,[0,3,4],[-5,10]);
  const slider=resolveAssemblyPoses(shiftedPlacements,[rail]).get('arm')!;
  return {slider, oblique, reversed, driven:pose(0.4), repeated:pose(0.4), zero:pose(0), shifted};
}
