"""Preserve a planar assembly mate when its sketch-cut support moves."""

import math
from hashlib import sha256

import pytest
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_assembly_mates import assert_world_pose
from test_curves import open_curve
from test_cuts import cut_dialog
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude, inspect, panel
from test_split_mate import select_planar_face


def assert_cut_face_trace(page, cut_id, source_label, face_index):
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    history.locator(f'[data-history-id="cut:{cut_id}"]').click()
    trace = page.get_by_role('region', name='Цепочка связей', exact=True)
    trace.get_by_role('button', name='Проверить цепочку', exact=True).click()
    source = trace.get_by_role('combobox', name='Элемент исходного выдавливания', exact=True)
    expect(source).to_be_enabled(timeout=120000)
    face = source.locator('option[value^="face:"]').filter(has_text=source_label)
    expect(face).to_have_count(1)
    source.select_option(value=face.get_attribute('value'))
    expect(trace.get_by_role('status')).to_contain_text(f'Грани результата: №{face_index}.')
    expect(source.locator('option[value^="edge:"]').first).to_be_attached()


@pytest.mark.parametrize(
    'pocket_floor',
    [pytest.param(False, id='top-face'), pytest.param(True, id='pocket-floor')],
)
def test_cut_face_mate_follows_depth_edit_and_survives_reopen(page, tmp_path, pocket_floor):
    original_z, rebuilt_z = (2, 1) if pocket_floor else (4, 7)
    trace_label = 'Дно вырезания' if pocket_floor else 'Конечная грань'
    prepare(page)
    create_sketch(page, width=10, height=10)
    extrude(page, depth=4)
    base = save_document(page, tmp_path, 'cut-mate-base.json')
    extrusion, = base['sketchModel']['extrusions']

    profile = open_curve(page, radius=1)
    profile.get_by_label('Начало X', exact=True).fill('5')
    profile.get_by_label('Начало Y', exact=True).fill('5')
    profile.get_by_role('button', name='ОК', exact=True).click()
    expect(profile).not_to_be_visible(timeout=120000)

    cut_editor = cut_dialog(page, extrusion['bodyId'], depth=2)
    cut_editor.get_by_label('Опора вырезания', exact=True).select_option('end-cap')
    cut_editor.get_by_role('button', name='ОК', exact=True).click()
    expect(cut_editor).not_to_be_visible(timeout=120000)
    cut_document = save_document(page, tmp_path, 'cut-mate-cut.json')
    cut, = cut_document['sketchModel']['cuts']
    assert cut['targetCap'] == {'featureId': extrusion['id'], 'role': 'end-cap'}
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(400 - 2 * math.pi, rel=1e-7)

    create_box(page, size=(2, 2, 2))
    with_box = save_document(page, tmp_path, 'cut-mate-sources.json')
    support, = (
        body['id'] for body in with_box['exactModel']['bodies']
        if body['id'] not in {extrusion['bodyId'], cut['bodyId']}
    )
    assembly_button = page.get_by_role('button', name='Сборка', exact=True)
    assembly_button.click()
    add_occurrence(page, cut['bodyId'], 'Плита с вырезом', [0, 0, 0], [0, 0, 0])
    add_occurrence(page, support, 'Опора', [1, 2, 9], [0, 0, 0])
    occurrences = save_document(page, tmp_path, 'cut-mate-occurrences.json')['assemblyInstances']
    leader, follower = (item['id'] for item in occurrences)
    assembly = page.get_by_role('region', name='Вхождения деталей', exact=True)
    assembly.get_by_role('button', name='Создать сопряжение', exact=True).click()
    dialog = page.get_by_role('dialog', name='Фиксированное сопряжение', exact=True)
    dialog.get_by_label('Тип сопряжения', exact=True).select_option('planar')
    dialog = page.get_by_role('dialog', name='Совмещение плоских граней', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    leader_face = dialog.get_by_label('Ведущая грань', exact=True)
    # Both faces point up, so their heights distinguish the top from the pocket floor.
    face = leader_face.locator('option').filter(
        has_text='n(0.000, 0.000, 1.000)',
    ).filter(has_text=f', {original_z:.3f})')
    expect(face).to_have_count(1, timeout=120000)
    face_index = int(face.get_attribute('value'))
    leader_face.select_option(str(face_index))
    select_planar_face(dialog, 'Ведомая грань', -1)
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    assert_world_pose(page, follower, [1, 2, original_z], 0)
    before = save_document(page, tmp_path, 'cut-mate-before.json')
    original_mate, = before['assemblyFixedMates']
    assert original_mate['leaderFace']['faceIndex'] == face_index

    model_button = page.get_by_role('button', name='Модель', exact=True)
    model_button.click()
    assert_cut_face_trace(page, cut['id'], trace_label, face_index)
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    if pocket_floor:
        panel(page).get_by_role('button', name='Изменить вырезание', exact=True).click()
        edit = page.get_by_role('dialog', name='Вырезание по эскизу', exact=True)
        edit.get_by_label('Глубина вырезания', exact=True).fill('3')
        expected_extrusion, expected_cut = extrusion, {**cut, 'depth': 3}
    else:
        history.locator(f'[data-history-id="extrusion:{extrusion["id"]}"]').click()
        panel(page).get_by_role('button', name='Изменить выдавливание', exact=True).click()
        edit = page.get_by_role('dialog', name='Выдавливание эскиза', exact=True)
        edit.get_by_label('Глубина выдавливания', exact=True).fill('7')
        expected_extrusion, expected_cut = {**extrusion, 'depth': 7}, cut
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).not_to_be_visible(timeout=120000)

    after = save_document(page, tmp_path, 'cut-mate-rebuilt.json')
    rebuilt_mate, = after['assemblyFixedMates']
    rebuilt_body = next(body for body in after['exactModel']['bodies'] if body['id'] == cut['bodyId'])
    rebuilt_face = rebuilt_mate['leaderFace']
    assert after['sketchModel']['extrusions'] == [expected_extrusion]
    assert after['sketchModel']['cuts'] == [expected_cut]
    assert rebuilt_face['sourceBodyId'] == cut['bodyId']
    assert rebuilt_face['occurrenceId'] == leader
    assert rebuilt_face['snapshotDigest'] == sha256(rebuilt_body['brep'].encode()).hexdigest()
    assert rebuilt_face['snapshotDigest'] != original_mate['leaderFace']['snapshotDigest']
    assert rebuilt_mate['followerFace'] == original_mate['followerFace']
    assert rebuilt_mate['translation'] == pytest.approx([1, 2, rebuilt_z])
    expected_volume = 100 * expected_extrusion['depth'] - math.pi * expected_cut['depth']
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(expected_volume, rel=1e-7)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'cut-mate-undone.json')
    for key in ('sketchModel', 'exactModel', 'assemblyFixedMates', 'assemblyInstances'):
        assert undone[key] == before[key]
    assembly_button.click()
    assert_world_pose(page, follower, [1, 2, original_z], 0)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(
        str(tmp_path / 'cut-mate-rebuilt.json'),
    )
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert_world_pose(page, follower, [1, 2, rebuilt_z], 0)
    reopened = save_document(page, tmp_path, 'cut-mate-reopened.json')
    assert reopened['assemblyFixedMates'] == [rebuilt_mate]
    if pocket_floor:
        model_button.click()
        assert_cut_face_trace(page, cut['id'], trace_label, rebuilt_face['faceIndex'])
