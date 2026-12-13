"""Rebind a planar assembly mate after rebuilding its source extrusion."""

import hashlib

import pytest
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_assembly_mates import assert_world_pose
from test_drawing import save_document
from test_kernel import prepare
from test_named_extrusion_caps import resolved_face
from test_regression import browser, page
from test_sketch import create_sketch, extrude, panel


def test_planar_mate_follows_extrusion_depth_through_history_and_reopen(page, tmp_path):
    prepare(page)
    create_sketch(page, plane='XY')
    extrude(page, depth=4)
    source = save_document(page, tmp_path, 'planar-rebuild-source.json')
    (extrusion,) = source['sketchModel']['extrusions']
    feature_id, body_id = extrusion['id'], extrusion['bodyId']
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    feature = history.locator(f'[data-history-id="extrusion:{feature_id}"]')
    feature.click()

    inspector = page.get_by_role('region', name='Грани выдавливания', exact=True)
    result = inspector.get_by_role('status')
    inspector.get_by_role('button', name='Начальная грань', exact=True).click()
    start = resolved_face(result, f'{feature_id}/start-cap')
    inspector.get_by_role('button', name='Конечная грань', exact=True).click()
    end = resolved_face(result, f'{feature_id}/end-cap')
    assert start != end

    assembly = page.get_by_role('button', name='Сборка', exact=True)
    assembly.click()
    add_occurrence(page, body_id, 'Ведущее выдавливание', [2, 3, 1], [0, 0, 0])
    add_occurrence(page, body_id, 'Ведомое выдавливание', [5, 7, 20], [0, 0, 35])
    occurrences = save_document(page, tmp_path, 'planar-rebuild-occurrences.json')['assemblyInstances']
    leader, follower = [item['id'] for item in occurrences]

    assembly_panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    assembly_panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
    dialog = page.get_by_role('dialog', name='Фиксированное сопряжение', exact=True)
    dialog.get_by_label('Тип сопряжения', exact=True).select_option('planar')
    dialog = page.get_by_role('dialog', name='Совмещение плоских граней', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    for label, index in (('Ведущая грань', end), ('Ведомая грань', start)):
        face = dialog.get_by_label(label, exact=True)
        expect(face.locator(f'option[value="{index}"]')).to_have_count(1, timeout=120000)
        face.select_option(str(index))
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)

    def check_state(file_name, depth):
        assert_world_pose(page, leader, [2, 3, 1], 0)
        assert_world_pose(page, follower, [5, 7, 1 + depth], 35)
        document = save_document(page, tmp_path, file_name)
        assert document['sketchModel']['extrusions'] == [{**extrusion, 'depth': depth}]
        (body,) = document['exactModel']['bodies']
        assert body['id'] == body_id
        digest = hashlib.sha256(body['brep'].encode('utf-8')).hexdigest()
        (mate,) = document['assemblyFixedMates']
        assert (mate['leaderId'], mate['followerId']) == (leader, follower)
        assert mate['translation'] == pytest.approx([3, 4, depth])
        for reference, occurrence in ((mate['leaderFace'], leader), (mate['followerFace'], follower)):
            assert reference['occurrenceId'] == occurrence
            assert reference['sourceBodyId'] == body_id
            assert reference['snapshotDigest'] == digest
        return mate

    initial = check_state('planar-rebuild-before.json', 4)
    assert initial['leaderFace']['faceIndex'] == end
    assert initial['followerFace']['faceIndex'] == start

    page.get_by_role('button', name='Модель', exact=True).click()
    feature.click()
    panel(page).get_by_role('button', name='Изменить выдавливание', exact=True).click()
    edit = page.get_by_role('dialog', name='Выдавливание эскиза', exact=True)
    edit.get_by_label('Глубина выдавливания', exact=True).fill('7')
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).not_to_be_visible(timeout=120000)
    assembly.click()

    rebuilt_file = 'planar-rebuild-after.json'
    rebuilt = check_state(rebuilt_file, 7)
    for key in ('leaderFace', 'followerFace'):
        assert rebuilt[key]['snapshotDigest'] != initial[key]['snapshotDigest']

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert check_state('planar-rebuild-undo.json', 4) == initial
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    assert check_state('planar-rebuild-redo.json', 7) == rebuilt

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    tab_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / rebuilt_file))
    expect(tabs).to_have_count(tab_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert check_state('planar-rebuild-reopened.json', 7) == rebuilt
