# Assembly mechanism preview

In Сборка → Вхождения деталей, choose Перетащить компонент on a driven follower.
A hinge exposes rotation, a slider exposes translation, and a driven coaxial mate
exposes the channels recorded in the document. Locked snapshots stay locked.

Drag that occurrence horizontally in a 3D view. Moving right by ten CSS pixels
adds 5° or 1 mm in the drive's positive direction. Release to keep previewing.
The range control supports keyboard movement. Numeric entry covers the full
drive range. Stored stops constrain the drag and invalid entries block Apply.

## Closure and verification

Замкнуть кинематическую цепь holds the original world pose of one directly
driven child using its matching rotation or translation channel. For example,
two hinges on the same axis can turn +90° and −90° together. Проверить механизм
reports the remaining position and orientation errors. Both must be at most
1e-6 in mm and degrees respectively. Missing or ambiguous children, incompatible
axes or pivots and insufficient travel can prevent closure.

The preview reuses Three.js vectors and quaternions, the assembly hierarchy,
and the existing driven local pose and relative pose transforms. It evaluates
each candidate from the committed document. The hierarchy resolves the result
again to measure the residuals. The same check runs before Apply is enabled.

Применить перемещение writes the drive values as one undoable edit using
existing mate records. Escape, cancellation or loss of pointer capture during
drag discards the preview. Changing documents also ends the session. Closure
is local to this edit. Arbitrary multi-link loops and persistent endpoint
constraints remain outside this command.

## Regression checks

Run `node src/documents/mechanism.test.cjs` for drive and residual checks.
Run `pytest -q e2e/test_mechanism.py` against the preview server for pointer
movement, limits, cancellation, compensation, serialization and history.
