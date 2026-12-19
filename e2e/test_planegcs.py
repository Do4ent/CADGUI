"""Exercise the evaluation worker without shipping it in the CAD application."""
import math

import pytest
from solver_worker import run_comparison
from test_regression import browser


@pytest.fixture(scope='module')
def comparison(browser, tmp_path_factory):
    results = run_comparison(browser, tmp_path_factory, 'build:solver-comparison')
    assert len(results) == len({row['name'] for row in results})
    return {row['name']: row for row in results}


def residuals(sketch, solution):
    points = {p['id']: complex(p['x'], p['y']) for p in solution}
    assert points.keys() == {p['id'] for p in sketch['points']}
    for segment in sketch.get('geometry', {}).get('segments', []):
        if segment['kind'] == 'arc':
            center = points[segment['center']]
            start = abs(points[segment['start']] - center)
            end = abs(points[segment['end']] - center)
            assert min(start, end) > 1e-5
            yield abs(start - end)
    for constraint in sketch['constraints']:
        kind = constraint['kind']
        if kind == 'fixed':
            yield abs(points[constraint['pointId']] - complex(constraint['x'], constraint['y']))
        elif kind == 'tangent':
            radius = points[constraint['point']] - points[constraint['center']]
            line = points[constraint['other']] - points[constraint['point']]
            yield abs((radius.conjugate() * line).real) / (abs(radius) * abs(line))
        else:
            delta = points[constraint['b']] - points[constraint['a']]
            if kind == 'equal-length':
                second = points[constraint['d']] - points[constraint['c']]
                yield abs(abs(delta) - abs(second))
            elif kind == 'angle':
                second = points[constraint['d']] - points[constraint['c']]
                ratio = second / delta
                assert abs(ratio) > 0
                target = math.radians(constraint['value'])
                yield abs(math.remainder(math.atan2(ratio.imag, ratio.real) - target, math.tau))
            else:
                actual = {'dx': delta.real, 'dy': delta.imag, 'distance': abs(delta),
                          'horizontal': delta.imag, 'vertical': delta.real}[kind]
                yield abs(actual - (0 if kind in ('horizontal', 'vertical') else constraint['value']))


@pytest.mark.parametrize('name', ['signed', 'angle-positive', 'angle-negative', 'tangent', 'redundant',
                                  'equal-length', 'movable-arc'])
@pytest.mark.parametrize('suffix', ['', '-reopened'])
def test_solutions_preserve_geometry_and_freedom(comparison, name, suffix):
    row = comparison[name + suffix]
    reference, candidate = row['bendcore'], row['candidate']
    assert reference['status'] != 'inconsistent'
    assert candidate['status'] in (0, 1)
    assert not candidate['conflicts']
    assert candidate['dof'] == reference['dof']
    if not suffix and name in ('equal-length', 'movable-arc'):
        assert max(residuals(row['sketch'], row['sketch']['points'])) > 0.5
    for solver in (reference, candidate):
        assert max(residuals(row['sketch'], solver['points'])) < 1e-6
        if name in ('equal-length', 'movable-arc'):
            assert solver['dof'] == 0
            points = {p['id']: complex(p['x'], p['y']) for p in solver['points']}
            if name == 'equal-length':
                assert points['d'] == pytest.approx(13 + 0j, abs=1e-6)
            else:
                assert points['start'] == pytest.approx(-6j, abs=1e-6)
                assert points['end'] == pytest.approx(6 + 0j, abs=1e-6)
    if name == 'redundant':
        assert reference['redundant'] == 1
        assert len(candidate['redundant']) == 1
        assert candidate['redundant'][0] in ('width-a', 'width-b')
        assert row['diagnostics']['redundant'] == candidate['redundant']
    else:
        assert not candidate['redundant']
    if name == 'tangent':
        # The fixed arc has one implicit equality in BendCore. The adapter checks it up front.
        assert reference['redundant'] == 1
        assert reference['dof'] == 1
    assert not row['diagnostics']['conflicts']
    assert not candidate['partial']


@pytest.mark.parametrize('name, ids', [
    ('conflict', {'width-a', 'width-b'}),
    ('distance-conflict', {'length-a', 'length-b'}),
])
def test_conflict_rejects_solution_and_identifies_dimensions(comparison, name, ids):
    row = comparison[name]
    assert row['bendcore']['status'] == 'inconsistent'
    assert row['candidate']['points'] is None
    assert set(row['candidate']['conflicts']) == ids
    assert set(row['diagnostics']['conflicts']) == set(row['candidate']['conflicts'])
