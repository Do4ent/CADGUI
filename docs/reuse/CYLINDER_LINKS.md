# Associative coaxial mates

Enable **Привязать ось к граням** while creating a coaxial mate to retain
the two selected cylindrical faces. Each reference stores its occurrence,
source body, BREP digest and face ordinal. The document uses schema 52 while
these links exist. Legacy mates retain their original axis snapshots.
Hinges and sliders still use snapshots.

The existing OCCT face catalog supplies cylinder centers and directions.
The assembly hierarchy and relative coaxial transform handle parent poses.
**Обновить привязку** validates the current references and zero pose against
the analytic cylinders. Geometry changes trigger the actual update during
the rebuild. They preserve the axial and angular drives and limits.

- An unchanged snapshot uses its recorded ordinal.
- If the old and new bodies each have exactly one cylinder, the new cylinder
  supplies the axis. This relies on uniqueness, not feature history.
- With multiple cylinders on either snapshot, **Заменить потерянную грань**
  requires a choice from the new catalog. No candidate is preselected.
- A missing cylinder, stale result or cancelled selection stops the edit.
  Rebuilds stage the geometry and all affected mates before changing the
  document. Removing a component still uses the normal assembly pruning rules.

Native import checks the body identities, digests, cylinder ordinals, axis,
pivot and alignment before opening a tab. The tests use real OCCT solids
including a translated shaft and a bore, plus a browser round trip with
two rotated occurrences of the same source.
