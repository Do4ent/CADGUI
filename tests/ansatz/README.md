# Assembly solver comparison for P1-07

The product continues to resolve placements in dependency order. Its fixed mate dialog displays the translation in the leader frame and the smallest relative rotation angle. Both come from the same world transforms used to capture a mate.

[Ansatz](https://github.com/LAU-MARS/Ansatz) is a test dependency. The MIT-licensed npm package `ansatz-wasm` 0.5.0 includes a WASM binary, Node glue and typed assembly constraints. A test-only Vite plugin replaces the Node file read with a browser fetch and converts the exports to ES modules. A changed loader signature fails the build. The worker installs its listener before loading the module. The main thread terminates the worker after 30 seconds or on completion. No trial pose is returned for a conflict.

## Driven slider in the editor

Schema 47 adds `sliderAxis`, `sliderOffset` and optional `axialLimits` to the captured relative pose. The editor adds the signed offset times the unit axis to the zero translation in the leader frame. The relative rotation stays fixed. For a zero translation of (2, −2, 0) mm, direction (0, 3, 4) and travel of −5 mm, the expected result is (2, −5, −4) mm. The prismatic fixture compares this pose with Ansatz. Run `e2e/test_assembly_slider.py` against the preview to check editing and persistence across rotated parent assemblies.

**Обратить направление** applies the negative of the selected direction before computing the preview. The editor keeps the source direction intact and persists the resulting vector in `sliderAxis`. With a travel interval of [0, 20] mm, reversing X and entering 5 mm yields a local displacement of (−5, 0, 0) mm. No negative offset is needed. When editing an existing slider, reversal is relative to the stored axis. Reopening starts with the toggle off. The document history test checks the pose after serialization, undo and redo. The Chromium scenario in `e2e/test_assembly_slider.py` covers the edit dialog.

The face option captures the oriented normal from the leader’s BREP. No follower plane is needed. The OCCT test in `src/documents/assemblyFaceReferences.test.cjs` extrudes a 3–4–5 triangle and checks travel of ±5 mm on its sloping face with the leader rotated 90° around Z. The expected positive world displacement is (−4, 3, 0) mm. Run `e2e/test_assembly_face_slider.py` for face selection, highlighting, wrong-occurrence rejection and reopening.

The cylinder option takes the signed axis direction from the same analytic OCCT catalog used by the hinge. The axis midpoint is irrelevant to translation. A slider stores a copy of the direction when a face is selected and confirmed and does not track subsequent face edits. The OCCT regression rotates a leader 90° about Y so its local +Z axis points along world +X. It checks both travel limits and zero with an off-center cylinder. Run `e2e/test_assembly_cylinder_slider.py` for creation and reselection. Both face workflows use the same schema 47 direction vector. Reselection changes the axis of the existing mate and keeps its captured relative transform.

## Driven hinge in the editor

Schema 38 stores `hingeAxis` and `hingeAngle` alongside the zero translation
and quaternion in the leader frame. Earlier documents still open with their
original mate semantics. Schema 39 adds an optional `hingePivot` in leader-local millimetres.
A missing point in a schema 38 or 39 hinge means (0, 0, 0). Each coordinate
must be finite and within ±1,000,000 mm. Earlier schemas reject the new field.

Schema 40 accepts a direction triple in `hingeAxis` alongside the X, Y and Z
presets. Components are dimensionless, finite and bounded by ±1,000,000.
The editor preserves the numbers as entered and normalizes a copy for rotation.
For example, (0, 3, 4) and (0, 0.6, 0.8) produce the same rotation.
Reversing the vector reverses the sign of the rotation.

1. Add two occurrences and choose **Сборка → Создать сопряжение → Шарнир**.
2. Select the leader and follower, then choose the leader's local X, Y or Z
   direction or **Произвольное направление** and a nonzero vector. Set **Точка оси** to a point on the axis. Positive angles follow the right-hand rule.
3. Enter −180° to 180°. The dialog reports the predicted follower origin
   in leader coordinates. Confirm to apply the placement to the assembly.
4. Choose **Изменить угол шарнира** to change the angle, direction or point. All edits
   use the original zero pose.
   Detaching preserves the current world pose in the follower's parent frame.

For example, the follower starts at (10, 0, 0) mm in leader coordinates.
A +90° turn about Z places it at (0, 10, 0). Choosing Y instead gives
(0, 0, −10). Moving the Y axis through (2.5, −1, 1) gives (1.5, 0, −6.5).
For point p, rotation R and captured offset t, the new offset is p + R(t − p).
The same local rotation applies to the captured orientation.
Changing the drive never recaptures the current world pose. A follower on
the spin axis rotates in place. The existing **Угловое** mate keeps the
origin fixed and sets the relative heading.

## Reversing a hinge axis

**Обратить направление** negates the selected direction in the leader frame.
The preview and confirmation retain the pivot, angle, limits and captured zero pose.
Pressing twice restores the source, including named axes. After confirmation the
signed vector is the starting direction for the next edit. The Ansatz fixture
compares +0.5 radians about (0, −3, −4) with −0.5 radians about (0, 3, 4)
through (3, −2, 1) mm. The native drive stays within [0°, 90°].

## Hinge limits

Schema 46 permits an optional `angularLimits` pair on a hinge. Bounds are
inclusive, ordered and within ±180°. The entered angle must lie inside the
interval. The editor hides invalid previews and blocks confirmation without
changing the current pose. Removing the pair restores the full angle range.
The same interval validator applies to coaxial mates from schema 45.
The limits constrain prescribed angles. They do not simulate contact.

## Hinge perpendicular to a plane

Select a planar face of the leader by list or viewport and enter the pivot in
leader coordinates. The hinge stores the outward normal (or its reverse) and
the entered pivot independently. Reopening uses the saved numeric values.
The OCCT regression in `src/documents/assemblyFaceReferences.test.cjs` checks a
quarter turn about (0.6, 0.8, 0) through (2, 3, 0) mm on a rotated leader.
It also checks reversed travel and return to zero.

### Optional area centroid

Enable **Точка оси в центре грани** to use the plane origin from OCCT.
The backend projects `getSurfaceCenterOfMass(face)` onto the analytic plane.
The kernel regression checks a triangular cap and a rectangular cap with an
off-center circular hole using signed area moments. Reversing the normal
does not move the centroid. Changing a coordinate keeps the other two
values and starts manual entry. The centroid mode applies only to the
current dialog. Reopening shows the saved coordinates.

### Leader-local centroid offsets

For each leader axis, add the signed offset in millimeters to the OCCT
centroid before computing the driven pose. Keep this vector fixed in the
leader frame across face picks and normal reversal. Reject malformed input
and out-of-range sums before preview or confirmation. Clearing the checkbox
discards the offsets and restores the previous manual point. Editing an
absolute coordinate starts from the adjusted point. Only the resulting
pivot is saved.

## Shaft and bore selection

When creating a hinge or editing it with **Изменить угол шарнира**, enable **Ось по цилиндрической грани** and select a
leader face from the list or in 3D. The preview uses the direction of the
analytic cylinder and a point on its axis at the midpoint of the trimmed V
range. Positive angles follow the displayed direction. Use **Обратить направление**
to reverse motion while keeping the entered angle. A click on a cap or another occurrence leaves the picker
active. Escape returns to the dialog. Confirmation copies the point and
direction into the existing hinge fields. An edit starts with the stored numeric
values. Turn off cylinder selection before confirming to restore manual input.
Confirming a new face keeps the original zero pose. Undo and redo restore both
the point and the direction in one step. Changes to the source face require
explicit reselection.

## Reproduce

```sh
npm ci
python -m pip install -r e2e/requirements.txt
python -m playwright install --with-deps chromium
python -m pytest -q e2e/test_ansatz.py e2e/test_planegcs.py
# With a running production preview on port 4173
BENDCORE_URL=http://127.0.0.1:4173 python -m pytest -q e2e/test_assembly_hinge.py e2e/test_assembly_cylinder_hinge.py
```

The Python harness builds each comparison page separately in a temporary directory. Chromium runs the WASM solver. Python checks positions and rotations independently of solver diagnostics with a tolerance of 1e-7.

| Case | Expected result |
| --- | --- |
| Captured rigid transform | Ground the moved leader and align the captured mate frames with a zero-driven revolute. From the old follower pose, reach (−1, 12, −1) mm with zero DOF. Verify both quaternions up to sign. |
| Persistence | Reopen a native two-instance assembly using the OCCT box fixture. Compare both placements with an equivalent schema 15 document without mates. |
| Oblique axis | Drive by 0.5 radians around (0, 3, 4) through (3, −2, 1). Check position, quaternion and the reference rotation vector (0, 0.3, 0.4). |
| Shifted axis | Compare the native pose at −0.6 radians with a revolute constraint anchored at (3, −2, 1) in the leader and (1, 0, 1) in the follower. |
| Offset hinge | Leave one DOF free, drive to 0.4 radians, repeat without drift and return to zero. Compare the native follower position and quaternion to Ansatz for all three driven poses. Keep the pivot at the origin. |
| Closed loop | Solve a perturbed triangle of three revolute joints with zero DOF and check all three transforms. |
| Inconsistent distances | Identify constraints 2 and 3 targeting 2 and 4 mm on the same pair of origins. Withhold trial transforms. |

The browser comparison covers these fixtures only. The native editor still disallows cyclic dependencies and multiple leaders. Free hinges and closed chains remain comparison cases. The native driven hinge takes a point and direction in the leader frame. Cylinder selection is covered separately by the OCCT and viewport tests. Free dragging remains outside this scope. [FreeCAD OndselSolver](https://github.com/FreeCAD/OndselSolver) remains a C++ fallback under LGPL-2.1. It requires a separate binding and build and was not executed here.
