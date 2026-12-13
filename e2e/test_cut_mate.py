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


def test_cut_top_face_mate_follows_extrusion_depth_and_survives_reopen(page, tmp_path):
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
    top_options = dialog.get_by_label('Ведущая грань', exact=True).locator('option')
    # Both the pocket floor and the top of the plate face up. The top of the plate lies at Z=4.
    top = top_options.filter(has_text='n(0.000, 0.000, 1.000)').filter(has_text=', 4.000)')
    expect(top).to_have_count(1, timeout=120000)
    top_index = top.get_attribute('value')
    dialog.get_by_label('Ведущая грань', exact=True).select_option(top_index)
    select_planar_face(dialog, 'Ведомая грань', -1)
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    assert_world_pose(page, follower, [1, 2, 4], 0)
    before = save_document(page, tmp_path, 'cut-mate-before.json')
    original_mate, = before['assemblyFixedMates']
    assert original_mate['leaderFace']['faceIndex'] == int(top_index)

    page.get_by_role('button', name='Модель', exact=True).click()
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    history.locator(f'[data-history-id="cut:{cut["id"]}"]').click()
    trace = page.get_by_role('region', name='Цепочка связей', exact=True)
    trace.get_by_role('button', name='Проверить цепочку', exact=True).click()
    source = trace.get_by_role('combobox', name='Элемент исходного выдавливания', exact=True)
    expect(source).to_be_enabled(timeout=120000)
    cap = source.locator('option[value^="face:"]').filter(has_text='Конечная грань')
    expect(cap).to_have_count(1)
    source.select_option(value=cap.get_attribute('value'))
    expect(trace.get_by_role('status')).to_contain_text(f'Грани результата: №{top_index}.')
    expect(source.locator('option[value^="edge:"]').first).to_be_attached()
    history.locator(f'[data-history-id="extrusion:{extrusion["id"]}"]').click()
    panel(page).get_by_role('button', name='Изменить выдавливание', exact=True).click()
    edit = page.get_by_role('dialog', name='Выдавливание эскиза', exact=True)
    edit.get_by_label('Глубина выдавливания', exact=True).fill('7')
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).not_to_be_visible(timeout=120000)

    after = save_document(page, tmp_path, 'cut-mate-rebuilt.json')
    rebuilt_mate, = after['assemblyFixedMates']
    rebuilt_body = next(body for body in after['exactModel']['bodies'] if body['id'] == cut['bodyId'])
    rebuilt_face = rebuilt_mate['leaderFace']
    assert after['sketchModel']['extrusions'] == [{**extrusion, 'depth': 7}]
    assert after['sketchModel']['cuts'] == [cut]
    assert rebuilt_face['sourceBodyId'] == cut['bodyId']
    assert rebuilt_face['occurrenceId'] == leader
    assert rebuilt_face['snapshotDigest'] == sha256(rebuilt_body['brep'].encode()).hexdigest()
    assert rebuilt_face['snapshotDigest'] != original_mate['leaderFace']['snapshotDigest']
    assert rebuilt_mate['followerFace'] == original_mate['followerFace']
    assert rebuilt_mate['translation'] == pytest.approx([1, 2, 7])
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(700 - 2 * math.pi, rel=1e-7)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'cut-mate-undone.json')
    for key in ('sketchModel', 'exactModel', 'assemblyFixedMates', 'assemblyInstances'):
        assert undone[key] == before[key]
    assembly_button.click()
    assert_world_pose(page, follower, [1, 2, 4], 0)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(
        str(tmp_path / 'cut-mate-rebuilt.json'),
    )
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert_world_pose(page, follower, [1, 2, 7], 0)
    reopened = save_document(page, tmp_path, 'cut-mate-reopened.json')
    assert reopened['assemblyFixedMates'] == [rebuilt_mate]
