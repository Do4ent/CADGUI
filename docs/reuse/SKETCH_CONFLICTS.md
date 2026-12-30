# Sketch constraint diagnostics

After an edit fails, **Конфликт ограничений** lists the supporting constraints
in document order. **Конфликт** marks the rows that already exist in the
accepted sketch. A proposed new row appears only in the error. Correct the
input or choose **Отменить неудачное изменение** to clear the rejected draft.

## Supported explanations

| Rejected change | Evidence |
| --- | --- |
| A line has an X offset of 5 mm and a proposed length of 4 mm | The X offset and length. No Y value is needed. |
| X and Y offsets of 3 and 4 mm with a length of 6 mm | Both coordinate paths and the length. The implied length is 5 mm. |
| A 2 mm line must equal a 3 mm line | Both driving lengths and the equality links connecting them. |
| A closing length exceeds the sum of an alternate path, even without diagonals | The closing dimension and the shortest supporting chain of upper bounds, including equality links. |
| A triangle has side lengths 2, 3 and 6 mm | The driving bounds and any equality links proving the triangle inequality fails. |
| Directed rotations of 90°, 90° and 0° return to the first direction | The cycle sums to 180° instead of a whole turn. Reversing endpoints changes the orientation. |
| A line meets the radius at a prescribed angle of 45° with tangency | The angle and tangent relation. Tangency permits either perpendicular direction. |

## Implementation and limits

The existing solver remains responsible for accepting or rejecting edits.
Diagnostics run only on rejected drafts. Direct contradictions take priority,
followed by length and angular chains, then projection checks. No additional
nonlinear solves or saved-document changes are required.

- Coordinate paths reuse the linear constraint forest. Each contributing
  equation adds its allowed coordinate error. The two coordinate errors
  combine by Euclidean norm.
- The existing Graphlib dependency finds shortest paths in the undirected
  equality graph. Each path expands the driving interval by the solver
  tolerance per link. Triangle checks compare a lower bound with the sum of
  the two other upper bounds.
- Directed angle cycles use a spanning forest and signed rotations. A second
  pass uses a half-turn period for paths containing tangent relations.
  Numerical tolerances accumulate only on the cycle.

Standalone and mixed arcs link their start and end radii in the equality
graph. Each such link contributes one solver tolerance. The editor reports
only the editable dimensions and equalities involved in the contradiction.

This is a set of sufficient tests. It can miss coupled nonlinear failures,
other implicit arc relations and conflicts outside the selected cycles. Evidence
may cover multiple contradictions. The UI makes no claim of a globally
minimal set. The existing solver message remains available when no supported
explanation is found. PlaneGCS remains a separate [comparison](../../tests/planegcs/README.md).

## On-demand checks for rejected drafts

**Найти конфликтующие ограничения** runs the existing sketch solver in a
short-lived browser worker on the rejected candidate. It removes one row
at a time while the reduced system still fails. For the resulting set it
checks that removing each remaining row individually allows convergence
from the same coordinates. A failed trial with an invalid or singular
control cannot establish the group. This reports solver behavior at one
starting configuration, not a proof of geometric impossibility.

The search accepts up to 10 points, 16 constraints and 16 mixed segments.
It uses at most 33 distinct solves and times out after 15 seconds. Cancelling
the edit, changing candidates or closing the editor discards stale results.
The original analytical diagnostics remain available for larger sketches.

**Показать степени свободы** displays global DOF for the last accepted draft
and the selected point's local mobility. A temporary copy pins that point
at its solved coordinates. The rank increase is the number of independent
directions of motion lost, between zero and two. Local counts are not additive.
At the constraint limit only the global count may be available.

**Выделить зависимые элементы** follows constraint references transitively,
including circle and arc relations. A plain line without a constraint does
not couple its endpoints. Highlighting indicates connectivity rather than
a prediction that all highlighted points will move together.

The Chromium fixture constrains a triangle to lengths 2, 3 and √13 mm.
The three dimensions and a 60° turn form the failing group. The same
lengths admit a 90° turn. The fourth point stays independent and cancelling
the dialog preserves the saved document.
