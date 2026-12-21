"""Chamfer a directly named extrusion edge and rebuild its linked result."""

import json
import re
from pathlib import Path

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_workspace_recovery import PRIMARY, reload_workspace, replace_slots, slots
from test_regression import browser, page
from test_sketch import create_sketch, edit_width, extrude, inspect


def test_named_extrusion_edge_chamfer_survives_reopen_and_rebuild(page, tmp_path):
    prepare(page)
    sketch_id = create_sketch(page, width=20, height=12)
    extrude(page, depth=8)
    before = save_document(page, tmp_path, 'box.json')
    extrusion, = before['sketchModel']['extrusions']
    source_id = extrusion['bodyId']
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    history.locator(f'[data-history-id="extrusion:{extrusion["id"]}"]').click()

    edges = page.get_by_role('region', name='Рёбра выдавливания', exact=True)
    edges.get_by_role('button', name='Проверить рёбра', exact=True).click()
    selector = edges.get_by_role('combobox', name='Ребро выдавливания', exact=True)
    options = selector.locator('option')
    expect(options).to_have_count(13, timeout=120000)
    edge = options.filter(has_text=re.compile(r'(?=.*Конечная грань)(?=.*p2 → p3)'))
    expect(edge).to_have_count(1)
    selector.select_option(value=edge.get_attribute('value'))
    edges.get_by_role('button', name='Фаска ребра', exact=True).click()

    dialog = page.get_by_role('dialog', name='Фаска ребра', exact=True)
    size = dialog.get_by_label('Размер фаски, мм', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    size.fill('1')
    expect(confirm).to_be_disabled()
    dialog.get_by_role('button', name='Проверить', exact=True).click()
    expect(confirm).to_be_enabled(timeout=120000)
    confirm.click()
    expect(dialog).not_to_be_visible(timeout=120000)
    expect(edges).to_have_count(0)

    filename = 'chamfered-box.json'
    saved = save_document(page, tmp_path, filename)
    assert saved['schemaVersion'] == 39
    modifier, = saved['sketchModel']['edgeModifiers']
    assert modifier['id']
    assert modifier['edgeKey']
    assert modifier['kind'] == 'chamfer'
    assert modifier['sourceBodyId'] == source_id
    assert modifier['size'] == 1
    result_id = modifier['bodyId']
    bodies = {body['id']: body for body in saved['exactModel']['bodies']}
    assert bodies.keys() == {source_id, result_id}
    assert bodies[source_id]['visible'] is False
    assert bodies[result_id]['visible'] is True
    # The chamfer removes a 1 mm² / 2 triangular section along the 12 mm edge.
    removed_volume = 12 / 2
    assert inspect(page, result_id)['volume'] == pytest.approx(20 * 12 * 8 - removed_volume)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert inspect(page, result_id)['volume'] == pytest.approx(20 * 12 * 8 - removed_volume)

    edit_width(page, sketch_id, 24)
    wider = save_document(page, tmp_path, 'wider-box.json')
    assert wider['sketchModel']['edgeModifiers'] == [modifier]
    assert inspect(page, result_id)['volume'] == pytest.approx(24 * 12 * 8 - removed_volume)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'undo-width.json')
    assert undone['sketchModel'] == saved['sketchModel']
    assert undone['exactModel'] == saved['exactModel']

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    redone = save_document(page, tmp_path, 'redo-width.json')
    assert redone['sketchModel'] == wider['sketchModel']
    assert redone['exactModel'] == wider['exactModel']

    # Restore an outdated result in the autosave while keeping the wider profile.
    wider_brep = next(body['brep'] for body in wider['exactModel']['bodies'] if body['id'] == result_id)
    page.wait_for_function("""({key, resultId, brep}) => {
        const workspace = JSON.parse(localStorage.getItem(key));
        const active = workspace.tabs.find(tab => tab.document.id === workspace.activeId);
        return active.document.exactModel.bodies.some(body => body.id === resultId && body.brep === brep);
    }""", arg={'key': PRIMARY, 'resultId': result_id, 'brep': wider_brep})
    primary, backup = slots(page)
    workspace = json.loads(primary)
    active = next(tab['document'] for tab in workspace['tabs'] if tab['document']['id'] == workspace['activeId'])
    cached = next(body for body in active['exactModel']['bodies'] if body['id'] == result_id)
    assert cached['brep'] != bodies[result_id]['brep']
    cached['brep'] = bodies[result_id]['brep']
    replace_slots(page, json.dumps(workspace), backup)
    reload_workspace(page)
    prepare(page)
    assert inspect(page, result_id)['volume'] == pytest.approx(24 * 12 * 8 - removed_volume)
    recovered = save_document(page, tmp_path, 'recovered.json')
    assert recovered['sketchModel'] == wider['sketchModel']
    assert recovered['exactModel'] == wider['exactModel']


def test_legacy_occt_box_import_preserves_brep(page, tmp_path):
    prepare(page)
    fixture = Path(__file__).resolve().parents[1] / 'tests' / 'fixtures' / 'occt-5.15-box.json'
    box = json.loads(fixture.read_text(encoding='utf-8'))
    legacy = save_document(page, tmp_path, 'blank.json')
    legacy.pop('sketchModel')
    legacy.update(schemaVersion=4, id='legacy-box', name='Legacy box')
    legacy['exactModel'].update(kernelVersion='5.15.0', bodies=[box])
    path = tmp_path / 'legacy.json'
    path.write_text(json.dumps(legacy), encoding='utf-8')
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(path))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    assert inspect(page, box['id'])['volume'] == pytest.approx(6000)
    migrated = save_document(page, tmp_path, 'migrated.json')
    assert migrated['schemaVersion'] == 39
    assert migrated['exactModel']['kernelVersion'] == '5.27.0'
    assert migrated['exactModel']['bodies'] == [box]
