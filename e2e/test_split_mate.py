"""Choose a planar mate continuation after a linked Boolean splits its cap."""

from hashlib import sha256

import pytest
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_body_booleans import boolean
from test_boolean_chain import body_ids
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude, inspect, panel, select_sketch


def select_planar_face(dialog, label, normal):
    field = dialog.get_by_label(label, exact=True)
    option = field.locator('option').filter(has_text=f'n(0.000, 0.000, {normal:.3f})')
    expect(option).to_have_count(1, timeout=120000)
    index = option.get_attribute('value')
    field.select_option(index)
    return int(index)


def test_split_planar_mate_can_cancel_retry_choose_and_undo(page, tmp_path):
    prepare(page)
    sketch_id = create_sketch(page, width=5, height=3, plane='XY')
    extrude(page, depth=4)
    plate, = body_ids(page)
    # The cutter initially trims the end at x=4. At width 8 it separates
    # the two remaining top faces, spanning x=0..4 and x=6..8.
    create_box(page, size=(2, 5, 6), origin=(4, -1, -1))
    cutter, = body_ids(page) - {plate}
    result = boolean(page, tmp_path, 'cut', plate, cutter)['bodyId']
    assert inspect(page, result)['volume'] == pytest.approx(48)
    create_box(page, size=(2, 2, 2))
    support, = body_ids(page) - {plate, cutter, result}

    page.get_by_role('button', name='Сборка', exact=True).click()
    add_occurrence(page, result, 'Вычтенная плита', [0, 0, 0], [0, 0, 0])
    add_occurrence(page, support, 'Опора', [1, 0, 9], [0, 0, 0])
    instances = save_document(page, tmp_path, 'split-mate-occurrences.json')['assemblyInstances']
    leader, follower = (item['id'] for item in instances)
    assembly = page.get_by_role('region', name='Вхождения деталей', exact=True)
    assembly.get_by_role('button', name='Создать сопряжение', exact=True).click()
    dialog = page.get_by_role('dialog', name='Фиксированное сопряжение', exact=True)
    dialog.get_by_label('Тип сопряжения', exact=True).select_option('planar')
    dialog = page.get_by_role('dialog', name='Совмещение плоских граней', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    original_top = select_planar_face(dialog, 'Ведущая грань', 1)
    select_planar_face(dialog, 'Ведомая грань', -1)
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    before = save_document(page, tmp_path, 'split-mate-before.json')
    original_mate, = before['assemblyFixedMates']
    assert original_mate['leaderFace']['faceIndex'] == original_top

    page.get_by_role('button', name='Модель', exact=True).click()
    select_sketch(page, sketch_id)
    panel(page).get_by_role('button', name='Редактировать эскиз', exact=True).click()
    editor = page.get_by_role('dialog', name='Редактор эскиза', exact=True)
    width = editor.get_by_label('Ширина эскиза', exact=True)
    width.fill('8')
    apply_edit = editor.get_by_role('button', name='ОК', exact=True)
    apply_edit.click()

    chooser = page.get_by_role('dialog', name='Выбор опорной грани', exact=True)
    replacement = chooser.get_by_label('Новая опорная грань', exact=True)
    candidates = replacement.locator('option:not([value=""])')
    confirm = chooser.get_by_role('button', name='ОК', exact=True)
    expect(candidates).to_have_count(2, timeout=120000)
    expect(replacement).to_have_value('')
    expect(confirm).to_be_disabled()
    indices = candidates.evaluate_all('(options) => options.map(option => option.value)')
    assert len({int(index) for index in indices}) == 2
    replacement.select_option(indices[0])
    expect(confirm).to_be_enabled()
    chooser.get_by_role('button', name='Отмена', exact=True).click()
    expect(chooser).not_to_be_visible()
    expect(editor).to_be_visible()
    expect(width).to_have_value('8')

    apply_edit.click()
    expect(candidates).to_have_count(2, timeout=120000)
    expect(replacement).to_have_value('')
    expect(confirm).to_be_disabled()
    chosen_index = next(index for index in indices if int(index) != original_top)
    replacement.select_option(chosen_index)
    confirm.click()
    expect(chooser).not_to_be_visible(timeout=120000)
    expect(editor).not_to_be_visible(timeout=120000)

    after = save_document(page, tmp_path, 'split-mate-after.json')
    rebuilt_mate, = after['assemblyFixedMates']
    rebuilt_body = next(body for body in after['exactModel']['bodies'] if body['id'] == result)
    assert rebuilt_mate['leaderFace'] == {
        **original_mate['leaderFace'],
        'faceIndex': int(chosen_index),
        'snapshotDigest': sha256(rebuilt_body['brep'].encode()).hexdigest(),
    }
    assert rebuilt_mate['followerFace'] == original_mate['followerFace']
    assert inspect(page, result)['volume'] == pytest.approx(72)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'split-mate-undo.json')
    for key in ('sketchModel', 'exactModel', 'assemblyFixedMates', 'assemblyInstances'):
        assert undone[key] == before[key]
