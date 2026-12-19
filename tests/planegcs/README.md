# PlaneGCS comparison for P1-07

BendCore continues to solve user sketches with `solveSketch`. This test builds a separate Vite page and runs the two solvers in a dedicated Chromium worker. A 30-second timeout terminates the worker. Each solve has a fresh GCS system. Only a successful or converged result with no reported conflict can return coordinates.

## Reproduce

```sh
npm ci
python -m pip install -r e2e/requirements.txt
python -m playwright install --with-deps chromium
node tests/planegcs/adapter-check.cjs
python -m pytest -q e2e/test_planegcs.py
```

The Python fixture builds the test page in a temporary directory and serves it on loopback. The seven valid inputs run both directly and after native document serialization and parsing. The two conflicting drafts run once each because the editor rejects them before saving.

| Sketch | Acceptance |
| --- | --- |
| Signed X and Y offsets | Preserve the negative direction on each axis |
| Two directed angle cases | Preserve +60° and −60° with the specified length |
| Tangent line and fixed arc | Preserve perpendicularity to the radius and one degree of freedom |
| Equal lengths | Move the endpoint from (12, 1) to (13, 0) to match the 5 mm reference segment with zero DOF |
| Movable mixed arc | Change the radius from 5 to 6 mm, move both endpoints and preserve zero DOF |
| Repeated width | Identify the same redundant dimension by ID |
| Contradictory widths | Report both `width-a` and `width-b` and withhold trial coordinates |
| Opposing endpoint order | Reject 5 mm and 7 mm on the same segment and identify both `length-a` and `length-b` |

The adapter uses the existing PlaneGCS `equal_length` constraint between two auxiliary lines. For a movable arc those lines connect the center to each endpoint. They reference existing points without adding variables. The tests start from unsolved coordinates and check the expected branch of each solution. Native serialization normalizes points, so the reopen check also covers previously solved coordinates.

Python checks the geometry of each accepted solution independently with residuals below 1e-6 in model units, radians or normalized dot product. The solvers must agree on degrees of freedom. A free endpoint can have several valid positions.

BendCore counts the implicit radius equality of the fixed arc as one redundant equation. The adapter validates that equality before solving, so PlaneGCS reports no redundant user constraint there. The editor identifies linear conflict cycles and fully implied constraints in straight sketches without holes. It also compares pairs of distance or angle targets directly, including on mixed profiles. This accounts for reversed endpoints, swapped angle arms and ±180° equivalence. The native solver still decides whether to accept the edit. More general nonlinear conflict chains retain the standard solver error.

## Dependency decision

The development dependency [@salusoft89/planegcs 1.3.0](https://github.com/Salusoft89/planegcs/tree/9d26baef0b240fe0eef4186d4e5e5e66ec3620b7) supplies the FreeCAD-derived WASM solver. Its npm metadata declares LGPL-2.0-or-later and the package includes the LGPL 2.1 text. Keep the evaluation build separate from application releases. Review redistribution and relinking requirements before any product integration.
