"""Measure BendCore STEP exports with FreeCAD and the SheetMetal workbench."""
from pathlib import Path
import json
import sys
import FreeCAD
import Part
import SheetMetalNewUnfolder as sm

directory = Path(sys.argv[1])
results = []
for angle in (45, 90, 135, 180):
    params = json.loads((directory / f'{angle}.json').read_text())
    shape = Part.read(str(directory / f'{angle}.step'))
    assert shape.isValid() and len(shape.Solids) == 1
    face = next(i for i, f in enumerate(shape.Faces) if abs(f.CenterOfMass.y) < 1e-5)
    calculator = sm.BendAllowanceCalculator.from_single_value(params['kFactor'], 'ansi')
    edges, bends = sm.unfold(shape, face, calculator)
    assert len(bends) == 1
    points = [tuple(v.Point) for edge in edges for v in edge.Vertexes]
    results.append(dict(angle=angle, kFactor=params['kFactor'],
                        flatLength=max(p[0] for p in points),
                        bendCenter=bends[0].line.CenterOfMass.x,
                        width=max(p[2] for p in points), volume=shape.Volume))
# Verify the separate two-bend fixture without altering the single-bend baseline.
for name, count in [('z90', 2), ('mixed', 3)]:
    params = json.loads((directory / f'{name}.json').read_text())
    shape = Part.read(str(directory / f'{name}.step'))
    assert shape.isValid() and len(shape.Solids) == 1
    face = next(i for i, f in enumerate(shape.Faces) if abs(f.CenterOfMass.y) < 1e-5)
    calculator = sm.BendAllowanceCalculator.from_single_value(params['kFactor'], 'ansi')
    edges, bends = sm.unfold(shape, face, calculator)
    assert len(bends) == count
    points = [tuple(v.Point) for edge in edges for v in edge.Vertexes]
    xmin = min(p[0] for p in points)
    measured = dict(flatLength=max(p[0] for p in points) - xmin,
                    width=max(p[2] for p in points) - min(p[2] for p in points),
                    bendCenters=sorted(b.line.CenterOfMass.x - xmin for b in bends),
                    volume=shape.Volume)
    for key in ('flatLength', 'width', 'volume'):
        assert abs(measured[key] - params[key]) < 1e-6, (key, measured, params)
    for actual, expected in zip(measured['bendCenters'], params['bendCenters']):
        assert abs(actual - expected) < 1e-6, (actual, expected)
    (directory / f'{name}-measured.json').write_text(json.dumps(measured, indent=2) + '\n')
Path(sys.argv[2]).write_text(json.dumps(results, indent=2) + '\n')
