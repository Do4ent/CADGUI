"""Exercise the evaluation worker without shipping it in the CAD application."""
import math
import subprocess
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import pytest
from test_regression import browser


ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope='module')
def comparison(browser, tmp_path_factory):
    output = tmp_path_factory.mktemp('solver-evaluation')
    subprocess.run(['npm', 'run', 'build:solver-comparison', '--', '--outDir', str(output)],
                   cwd=ROOT, check=True, timeout=120)
    handler = partial(SimpleHTTPRequestHandler, directory=str(output))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            page = browser.new_page()
            try:
                page.goto(f'http://127.0.0.1:{server.server_port}/')
                results = page.evaluate('window.compare()')
            finally:
                page.close()
        finally:
            server.shutdown()
            thread.join()
    assert len(results) == len({row['name'] for row in results})
    return {row['name']: row for row in results}


def residuals(sketch, solution):
    points = {p['id']: complex(p['x'], p['y']) for p in solution}
    assert points.keys() == {p['id'] for p in sketch['points']}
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
            if kind == 'angle':
                second = points[constraint['d']] - points[constraint['c']]
                ratio = second / delta
                assert abs(ratio) > 0
                target = math.radians(constraint['value'])
                yield abs(math.remainder(math.atan2(ratio.imag, ratio.real) - target, math.tau))
            else:
                actual = {'dx': delta.real, 'dy': delta.imag, 'distance': abs(delta)}[kind]
                yield abs(actual - constraint['value'])


@pytest.mark.parametrize('name', ['signed', 'angle-positive', 'angle-negative', 'tangent', 'redundant'])
@pytest.mark.parametrize('suffix', ['', '-reopened'])
def test_solutions_preserve_geometry_and_freedom(comparison, name, suffix):
    row = comparison[name + suffix]
    reference, candidate = row['bendcore'], row['candidate']
    assert reference['status'] != 'inconsistent'
    assert candidate['status'] in (0, 1)
    assert not candidate['conflicts']
    assert candidate['dof'] == reference['dof']
    for solver in (reference, candidate):
        assert max(residuals(row['sketch'], solver['points'])) < 1e-6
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


def test_conflict_rejects_solution_and_identifies_dimensions(comparison):
    row = comparison['conflict']
    assert row['bendcore']['status'] == 'inconsistent'
    assert row['candidate']['points'] is None
    assert set(row['candidate']['conflicts']) == {'width-a', 'width-b'}
    assert set(row['diagnostics']['conflicts']) == set(row['candidate']['conflicts'])
