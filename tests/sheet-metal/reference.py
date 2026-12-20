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
Path(sys.argv[2]).write_text(json.dumps(results, indent=2) + '\n')
