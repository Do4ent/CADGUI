"""Check the pinned WASM solver in a dedicated browser worker."""
import math

import pytest
from solver_worker import run_comparison
from test_regression import browser


@pytest.fixture(scope='module')
def comparison(browser, tmp_path_factory):
    result = run_comparison(browser, tmp_path_factory, 'build:assembly-comparison')
    assert result['version'] == '0.5.0'
    return result


def test_rigid_mate_survives_reopen_and_matches_legacy_placement(comparison):
    rigid = comparison['rigid']
    assert rigid['outcome'] == 'converged'
    assert rigid['dof'] == 0
    assert rigid['maxResidual'] < 1e-7
    assert rigid['iterations'] > 0
    assert rigid['nativeMateCount'] == 1
    assert not rigid['legacyHasMates']
    # Z(90°) followed by the captured local X(30°) for the follower.
    half = math.sqrt(0.5)
    x, w = half * math.sin(math.pi / 12), half * math.cos(math.pi / 12)
    expected = {'leader': ([1, 2, 3], [0, 0, half, half]),
                'follower': ([-1, 12, -1], [x, x, w, w])}
    for path in ('bendcore', 'reopened', 'legacy', 'ansatz'):
        for name, (position, quaternion) in expected.items():
            pose = rigid[path][name]
            assert pose['position'] == pytest.approx(position, abs=1e-7)
            actual = pose['quaternion']
            sign = 1 if actual[3] >= 0 else -1
            assert actual == pytest.approx([sign * v for v in quaternion], abs=1e-7)


def solved(comparison, name, dof):
    case = comparison['joints'][name]
    assert case['outcome'] == 'converged'
    diagnostics = case['diagnostics']
    assert diagnostics['dof_remaining'] == dof
    assert not diagnostics['conflicts']
    assert diagnostics['max_residual']['residual'] < 1e-7
    return {p['id']: p for p in case['poses']}


def translation(pose):
    return [pose['translation'][axis] for axis in 'xyz']


@pytest.mark.parametrize('name', ['free', 'driven', 'repeated', 'zero'])
def test_offset_hinge_preserves_pivot(comparison, name):
    poses = solved(comparison, name, int(name == 'free'))
    assert translation(poses[1]) == pytest.approx([0, 0, 0], abs=1e-7)
    assert poses[1]['rotation'] == pytest.approx([0, 0, 0], abs=1e-7)
    angle = poses[2]['rotation'][2] if name == 'free' else (0 if name == 'zero' else 0.4)
    assert poses[2]['rotation'] == pytest.approx([0, 0, angle], abs=1e-7)
    assert translation(poses[2]) == pytest.approx([-math.cos(angle), -math.sin(angle), 0], abs=1e-7)
    if name != 'free':
        native = comparison['nativeHinge'][name]
        assert native['position'] == pytest.approx(translation(poses[2]), abs=1e-7)
        half = poses[2]['rotation'][2] / 2
        assert native['quaternion'] == pytest.approx([0, 0, math.sin(half), math.cos(half)], abs=1e-7)
    if name == 'repeated':
        assert poses == solved(comparison, 'driven', 0)


def test_closed_triangle(comparison):
    poses = solved(comparison, 'loop', 0)
    for body, x in [(1, 0), (2, 0), (3, 2)]:
        assert translation(poses[body]) == pytest.approx([x, 0, 0], abs=1e-7)
        assert poses[body]['rotation'] == pytest.approx([0, 0, 0], abs=1e-7)


def test_conflicting_distances_withhold_trial_placements(comparison):
    conflict = comparison['joints']['conflict']
    assert conflict['outcome'] == 'inconsistent'
    assert conflict['poses'] is None
    assert [set(c['constraint_ids']) for c in conflict['diagnostics']['conflicts']] == [{2, 3}]
    assert conflict['diagnostics']['max_residual']['residual'] == pytest.approx(1)


def test_shifted_leader_pivot(comparison):
    reference = solved(comparison, 'shifted', 0)[2]
    expected = [3 - math.cos(0.6), -2 + math.sin(0.6), 0]
    assert translation(reference) == pytest.approx(expected, abs=1e-7)
    assert reference['rotation'] == pytest.approx([0, 0, -0.6], abs=1e-7)
    native = comparison['nativeHinge']['shifted']
    assert native['position'] == pytest.approx(translation(reference), abs=1e-7)
    assert native['quaternion'] == pytest.approx([0, 0, -math.sin(0.3), math.cos(0.3)], abs=1e-7)


def test_oblique_hinge_axis(comparison):
    reference = solved(comparison, 'oblique', 0)[2]
    assert reference['rotation'] == pytest.approx([0, 0.3, 0.4], abs=1e-7)
    native = comparison['nativeHinge']['oblique']
    assert native['position'] == pytest.approx(translation(reference), abs=1e-7)
    assert native['quaternion'] == pytest.approx(
        [0, 0.6 * math.sin(0.25), 0.8 * math.sin(0.25), math.cos(0.25)], abs=1e-7)


def test_reversed_oblique_hinge_axis(comparison):
    reference = solved(comparison, 'reversed', 0)[2]
    assert reference['rotation'] == pytest.approx([0, -0.3, -0.4], abs=1e-7)
    native = comparison['nativeHinge']['reversed']
    assert native['position'] == pytest.approx(translation(reference), abs=1e-7)
    assert native['quaternion'] == pytest.approx(
        [0, -0.6 * math.sin(0.25), -0.8 * math.sin(0.25), math.cos(0.25)], abs=1e-7)


def test_oblique_prismatic_joint(comparison):
    reference = solved(comparison, 'slider', 0)[2]
    assert translation(reference) == pytest.approx([2, -5, -4], abs=1e-7)
    assert reference['rotation'] == pytest.approx([0, 0, 0], abs=1e-7)
    native = comparison['nativeHinge']['slider']
    assert native['position'] == pytest.approx(translation(reference), abs=1e-7)
    assert native['quaternion'] == pytest.approx([0, 0, 0, 1], abs=1e-7)
