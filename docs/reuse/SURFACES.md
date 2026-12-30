# Open surfaces in the exact geometry panel

The first surface workflow uses the installed occt-wasm kernel and its existing
worker, BREP, mesh and AP214 STEP paths. No additional runtime package is needed.
The reducer skin exporter established the open-shell STEP path. A separate
surface inspection path keeps the existing solid-only import and boolean guards.

| Command | Supported operation |
| --- | --- |
| Поверхность по сечениям | A ruled shell between two coaxial circular wires along Z, using OCCT loft. |
| Поверхность по траектории | A circular wire carried along a planar circular arc of 1–180° by OCCT pipe. The path radius must exceed the section radius. |
| Обрезать поверхность | Rebuild the first 1–100% of the original axial length or arc. For a taper the final radius interpolates at the new end. |
| Сшить поверхности | Sew a cylindrical extension to the retained circular rim. This keeps two free end boundaries. |
| Редактировать поверхность | Change section sizes, path, retained fraction or extension. Set the extension to zero to remove it. |
| Импорт поверхности STEP | Load a single face or shell as a nonparametric snapshot. Export STEP preserves geometry only. |

Sewing checks that the two faces share a complete circumference. A tapered
transition meets the cylinder at a G0 corner. A cylinder or circular sweep
meets the extension tangentially (G1). The backend checks the area against
the analytic lateral area. The OCCT tests compare the shared edge lengths
and normals before and after a STEP round trip.

Schema 51 records the editable recipe and verifies the regenerated BREP when
opening a native document. A snapshot has no editable recipe. Surface bodies
report area and zero solids. Boolean operands are restricted to solids.

Freeform sections, arbitrary trim curves, and joining independently selected
shells remain outside this command set.
