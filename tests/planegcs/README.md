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

The Python fixture builds the test page in a temporary directory and serves it on loopback. The five valid inputs run both directly and after native document serialization and parsing. The conflicting draft runs once because the editor rejects it before saving.

| Sketch | Acceptance |
| --- | --- |
| Signed X and Y offsets | Preserve the negative direction on each axis |
| Two directed angle cases | Preserve +60° and −60° with the specified length |
| Tangent line and fixed arc | Preserve perpendicularity to the radius and one degree of freedom |
| Repeated width | Identify the same redundant dimension by ID |
| Contradictory widths | Report both `width-a` and `width-b` and withhold trial coordinates |

Python checks the geometry of each accepted solution independently with residuals below 1e-6 in model units, radians or normalized dot product. The solvers must agree on degrees of freedom. A free endpoint can have several valid positions.

BendCore counts the implicit radius equality of the fixed arc as one redundant equation. The adapter validates that equality before solving, so PlaneGCS reports no redundant user constraint there. The editor identifies conflicts and fully implied constraints only for linear sketches without curved geometry or holes. Movable arcs, equal lengths and nonlinear conflict identification remain outside this comparison.

## Dependency decision

The development dependency [@salusoft89/planegcs 1.3.0](https://github.com/Salusoft89/planegcs/tree/9d26baef0b240fe0eef4186d4e5e5e66ec3620b7) supplies the FreeCAD-derived WASM solver. Its npm metadata declares LGPL-2.0-or-later and the package includes the LGPL 2.1 text. Keep the evaluation build separate from application releases. Review redistribution and relinking requirements before any product integration.
