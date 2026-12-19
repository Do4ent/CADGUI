# Assembly solver comparison for P1-07

The product continues to resolve placements in dependency order. Its fixed mate dialog displays the translation in the leader frame and the smallest relative rotation angle. Both come from the same world transforms used to capture a mate.

[Ansatz](https://github.com/LAU-MARS/Ansatz) is a test dependency. The MIT-licensed npm package `ansatz-wasm` 0.5.0 includes a WASM binary, Node glue and typed assembly constraints. A test-only Vite plugin replaces the Node file read with a browser fetch and converts the exports to ES modules. A changed loader signature fails the build. The worker installs its listener before loading the module. The main thread terminates the worker after 30 seconds or on completion. No trial pose is returned for a conflict.

## Reproduce

```sh
npm ci
python -m pip install -r e2e/requirements.txt
python -m playwright install --with-deps chromium
python -m pytest -q e2e/test_ansatz.py e2e/test_planegcs.py
```

The Python harness builds each comparison page separately in a temporary directory. Chromium runs the WASM solver. Python checks positions and rotations independently of solver diagnostics with a tolerance of 1e-7.

| Case | Expected result |
| --- | --- |
| Captured rigid transform | Ground the moved leader and align the captured mate frames with a zero-driven revolute. From the old follower pose, reach (−1, 12, −1) mm with zero DOF. Verify both quaternions up to sign. |
| Persistence | Reopen a native two-instance assembly using the OCCT box fixture. Compare both placements with an equivalent schema 15 document without mates. |
| Offset hinge | Leave one DOF free, drive to 0.4 radians, repeat without drift and return to zero. Keep the pivot at the origin. |
| Closed loop | Solve a perturbed triangle of three revolute joints with zero DOF and check all three transforms. |
| Inconsistent distances | Identify constraints 2 and 3 targeting 2 and 4 mm on the same pair of origins. Withhold trial transforms. |

The browser comparison covers these fixtures only. The native editor still disallows cyclic dependencies and multiple leaders. Free hinges, driven joints and closed chains are experimental solver cases. Product integration would need persistent joint frames, branch continuity and atomic edit recovery. [FreeCAD OndselSolver](https://github.com/FreeCAD/OndselSolver) remains a C++ fallback under LGPL-2.1. It requires a separate binding and build and was not executed here.
