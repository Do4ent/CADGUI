"""Workspace recovery rebuilds cached geometry for a named extrusion-cap cut."""
import json
import math

import pytest
from playwright.sync_api import expect

from test_curves import open_curve
from test_cuts import cut_dialog
from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude, inspect, panel
from test_workspace_recovery import PRIMARY, reload_workspace, replace_slots, slots


@pytest.fixture
def end_cap_cut(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=10)
    extrude(page, depth=4)
    base = save_document(page, tmp_path, 'recovery-base.json')
    extrusion, = base['sketchModel']['extrusions']

    # The cutter sketch plane lies outside both extrusions.
    profile = open_curve(page, radius=1)
    for axis, coordinate in zip('XYZ', ('5', '5', '23')):
        profile.get_by_label(f'Начало {axis}', exact=True).fill(coordinate)
    profile.get_by_role('button', name='ОК', exact=True).click()
    expect(profile).not_to_be_visible(timeout=120000)
    dialog = cut_dialog(page, extrusion['bodyId'], depth=2)
    dialog.get_by_label('Опора вырезания', exact=True).select_option(label='Конечная грань выдавливания')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)

    created = save_document(page, tmp_path, 'recovery-created.json')
    assert created['schemaVersion'] == 37
    cut, = created['sketchModel']['cuts']
    assert cut['targetCap'] == {'featureId': extrusion['id'], 'role': 'end-cap'}
    return created


def test_recovery_rebuilds_stale_named_cap_cut(page, tmp_path, end_cap_cut):
    extrusion, = end_cap_cut['sketchModel']['extrusions']
    cut, = end_cap_cut['sketchModel']['cuts']
    body_id = cut['bodyId']
    assert inspect(page, body_id)['volume'] == pytest.approx(400 - 2 * math.pi, rel=1e-7)
    stale_brep = next(body['brep'] for body in end_cap_cut['exactModel']['bodies'] if body['id'] == body_id)

    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    history.locator(f'[data-history-id="extrusion:{extrusion["id"]}"]').click()
    panel(page).get_by_role('button', name='Изменить выдавливание', exact=True).click()
    edit = page.get_by_role('dialog', name='Выдавливание эскиза', exact=True)
    edit.get_by_label('Глубина выдавливания', exact=True).fill('-7')
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).not_to_be_visible(timeout=120000)

    page.wait_for_function('''key => {
        const workspace = JSON.parse(localStorage.getItem(key) || 'null');
        const document = workspace?.tabs.find(tab => tab.document.id === workspace.activeId)?.document;
        return document?.sketchModel.extrusions[0].depth === -7;
    }''', arg=PRIMARY)
    primary, backup = slots(page)
    workspace = json.loads(primary)
    tab = next(tab for tab in workspace['tabs'] if tab['document']['id'] == workspace['activeId'])
    document = tab['document']
    assert document['schemaVersion'] == 37
    assert document['sketchModel']['cuts'] == [cut]
    cached = next(body for body in document['exactModel']['bodies'] if body['id'] == body_id)
    assert cached['brep'] != stale_brep
    cached['brep'] = stale_brep
    replace_slots(page, json.dumps(workspace), backup)
    reload_workspace(page)
    prepare(page)

    recovered = inspect(page, body_id)
    assert recovered['volume'] == pytest.approx(700 - 2 * math.pi, rel=1e-7)
    assert [corner[2] for corner in recovered['bounds']] == pytest.approx([-7, 0], abs=1e-6)
    page.wait_for_function('''({key, bodyId, staleBrep}) => {
        const workspace = JSON.parse(localStorage.getItem(key));
        const document = workspace.tabs.find(tab => tab.document.id === workspace.activeId)?.document;
        const body = document?.exactModel.bodies.find(body => body.id === bodyId);
        return body && body.brep !== staleBrep;
    }''', arg={'key': PRIMARY, 'bodyId': body_id, 'staleBrep': stale_brep})
    exported = save_document(page, tmp_path, 'recovery-rebuilt.json')
    assert exported['schemaVersion'] == 37
    assert exported['sketchModel']['cuts'] == [cut]


def test_failed_linked_geometry_rebuild_preserves_workspace_generations(page, end_cap_cut):
    cut, = end_cap_cut['sketchModel']['cuts']
    page.wait_for_function('''({key, cutId}) => {
        const workspace = JSON.parse(localStorage.getItem(key) || 'null');
        const document = workspace?.tabs.find(tab => tab.document.id === workspace.activeId)?.document;
        return document?.sketchModel.cuts.some(cut => cut.id === cutId);
    }''', arg={'key': PRIMARY, 'cutId': cut['id']})
    backup, _ = slots(page)
    workspace = json.loads(backup)
    tab = next(tab for tab in workspace['tabs'] if tab['document']['id'] == workspace['activeId'])
    cutter = next(sketch for sketch in tab['document']['sketchModel']['sketches'] if sketch['id'] == cut['sketchId'])
    # This sketch is still valid, but the cutter can no longer intersect the target.
    cutter['origin'][0] = 100
    primary = json.dumps(workspace)
    replace_slots(page, primary, backup)
    page.reload(wait_until='domcontentloaded')

    expect(page.get_by_role('alert').filter(
        has_text='Не удалось перестроить вырезания с опорой на грань выдавливания',
    )).to_be_visible(timeout=120000)
    expect(page.get_by_role('button', name='Возобновить автосохранение', exact=True)).to_have_count(0)
    assert slots(page) == [primary, backup]
