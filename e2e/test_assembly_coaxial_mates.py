"""Align an offset shaft and a bored sleeve in different subassemblies."""
import json
from copy import deepcopy
from hashlib import sha256

import pytest
from playwright.sync_api import expect

from test_assembly_groups import add_subassembly
from test_assembly_mates import assert_world_pose
from test_body_booleans import boolean
from test_cross_parent_assembly_mates import add_group_occurrence, reposition_group
from test_drawing import save_document
from test_kernel import create_cylinder, prepare, rows
from test_regression import browser, page


def test_coaxial_shaft_and_bore(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()

    def cylinder(radius, origin):
        ids = rows(page).evaluate_all('(rows)=>rows.map(row=>row.dataset.exactBodyRow)')
        create_cylinder(page, radius=radius, height=5, origin=origin)
        return next(key for key in rows(page).evaluate_all(
            '(rows)=>rows.map(row=>row.dataset.exactBodyRow)') if key not in ids)

    shaft = cylinder(1, (1, 0, 0))
    outer = cylinder(4, (0, 2, 1))
    tool = cylinder(1.5, (0, 2, 1))
    sleeve = boolean(page, tmp_path, 'cut', outer, tool)['bodyId']
    source = save_document(page, tmp_path, 'source.json')['exactModel']
    page.get_by_role('button', name='Сборка', exact=True).click()
    base = add_subassembly(page, 'Привод', [10, 20, 3])
    frame = add_subassembly(page, 'Рама', [-4, 7, 2])
    leader = add_group_occurrence(page, shaft, base, 'Вал', 1, 0)
    follower = add_group_occurrence(page, sleeve, frame, 'Втулка', 2, 0)
    assert_world_pose(page, follower, [-4, 9, 2], 90)
    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
    page.get_by_label('Тип сопряжения', exact=True).select_option('coaxial')
    dialog = page.get_by_role('dialog', name='Соосность', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    first = dialog.get_by_label('Цилиндрическая грань ведущего', exact=True)
    second = dialog.get_by_label('Цилиндрическая грань ведомого', exact=True)
    first.select_option('0')
    expect(confirm).to_be_disabled()
    bore = second.locator('option').filter(has_text='Ø3 мм')
    expect(bore).to_have_count(1, timeout=120000)
    second.select_option(bore.get_attribute('value'))
    for role, item in [('leader', leader), ('follower', follower)]:
        expect(page.locator(f'[data-assembly-face-highlight="{role}"]').first).to_have_attribute(
            'data-occurrence-id', item)
    offset = dialog.get_by_label('Осевое смещение (мм)', exact=True)
    expect(offset).to_have_value('0')
    offset.fill('1000001')
    expect(confirm).to_be_disabled()
    expect(dialog.locator('[data-coaxial-preview]')).to_have_count(0)
    offset.fill('2,5')
    limits = dialog.get_by_label('Ограничить осевой ход', exact=True)
    expect(limits).not_to_be_checked()
    limits.check()
    minimum = dialog.get_by_label('Минимум (мм)', exact=True)
    maximum = dialog.get_by_label('Максимум (мм)', exact=True)
    minimum.fill('3')
    maximum.fill('2,5')
    expect(confirm).to_be_disabled()
    expect(dialog.locator('[data-coaxial-preview]')).to_have_count(0)
    minimum.fill('-3,5')
    offset.fill('2,51')
    expect(confirm).to_be_disabled()
    offset.fill('2,5')
    angle = dialog.get_by_label('Угол поворота (°)', exact=True)
    expect(angle).to_have_value('0')
    angle.fill('181')
    expect(confirm).to_be_disabled()
    expect(dialog.locator('[data-coaxial-preview]')).to_have_count(0)
    angle.fill('90,0')
    restrict = dialog.get_by_label('Ограничить угол поворота', exact=True)
    expect(restrict).not_to_be_checked()
    restrict.check()
    lower = dialog.get_by_label('Минимум (°)', exact=True)
    upper = dialog.get_by_label('Максимум (°)', exact=True)
    lower.fill('91')
    upper.fill('90')
    expect(confirm).to_be_disabled()
    lower.fill('-90')
    upper.fill('89,9')
    expect(confirm).to_be_disabled()
    expect(dialog.locator('[data-coaxial-preview]')).to_have_count(0)
    upper.fill('90,0')
    expect(dialog.locator('[data-coaxial-preview]')).to_contain_text('X = 3 мм')
    expect(dialog.locator('[data-coaxial-preview]')).to_contain_text('Z = 1,5 мм')
    assert_world_pose(page, follower, [-4, 9, 2], 90)
    confirm.click()
    expect(dialog).not_to_be_visible(timeout=120000)
    expect(panel).to_contain_text('Соосность · Вал')
    expect(panel).to_contain_text('Осевой ход от -3,5 до 2,5 мм')
    expect(panel).to_contain_text('Диапазон поворота от -90° до 90°')
    # Both axes pass through world XY (10,22). Positive offsets follow the leader's +Z.
    assert_world_pose(page, follower, [10, 24, 4.5], 180)
    edit = panel.get_by_role('button', name='Изменить смещение и угол', exact=True)

    def drive(value, degrees, cancel=False):
        edit.click()
        editor = page.get_by_role('dialog', name='Осевое смещение и угол поворота сопряжения', exact=True)
        field = editor.get_by_label('Осевое смещение (мм)', exact=True)
        expect(editor.get_by_label('Ограничить осевой ход', exact=True)).to_be_checked()
        field.fill('-3,51')
        expect(editor.get_by_role('button', name='ОК', exact=True)).to_be_disabled()
        expect(editor.locator('[data-coaxial-preview]')).to_have_count(0)
        if cancel:
            editor.get_by_label('Минимум (мм)', exact=True).fill('-4')
        field.fill('-1000001')
        expect(editor.get_by_role('button', name='ОК', exact=True)).to_be_disabled()
        field.fill(value)
        turn = editor.get_by_label('Угол поворота (°)', exact=True)
        expect(editor.get_by_label('Ограничить угол поворота', exact=True)).to_be_checked()
        turn.fill('-90,1')
        expect(editor.get_by_role('button', name='ОК', exact=True)).to_be_disabled()
        expect(editor.locator('[data-coaxial-preview]')).to_have_count(0)
        if cancel:
            editor.get_by_label('Минимум (°)', exact=True).fill('-45')
        turn.fill('-181')
        expect(editor.get_by_role('button', name='ОК', exact=True)).to_be_disabled()
        turn.fill(degrees)
        expect(editor.locator('[data-coaxial-preview]')).to_be_visible()
        if cancel:
            page.keyboard.press('Escape')
        else:
            editor.get_by_role('button', name='ОК', exact=True).click()
        expect(editor).not_to_be_visible()

    drive('-4', '-45', cancel=True)
    assert_world_pose(page, follower, [10, 24, 4.5], 180)
    drive('2,5', '0')
    assert_world_pose(page, follower, [12, 22, 4.5], 90)
    drive('0', '0')
    assert_world_pose(page, follower, [12, 22, 2], 90)
    reposition_group(page, base, 30, 180)
    assert_world_pose(page, follower, [28, 22, 2], 180)
    drive('-3,5', '-90')
    assert_world_pose(page, follower, [30, 20, -1.5], 90)
    saved = save_document(page, tmp_path, 'coaxial.json')
    assert saved['schemaVersion'] == 47 and saved['exactModel'] == source
    (mate,) = saved['assemblyFixedMates']
    assert mate['coaxial'] is True
    assert 'cylinderFaces' not in mate
    assert mate['coaxialAxis'] == pytest.approx([0, 0, 1])
    assert mate['axialOffset'] == -3.5
    assert mate['axialLimits'] == [-3.5, 2.5]
    assert mate['coaxialPivot'] == pytest.approx([1, 0, 2.5])
    assert mate['coaxialAngle'] == -90
    assert mate['angularLimits'] == [-90, 90]
    assert mate['translation'] == pytest.approx([1, -2, -1])
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / 'coaxial.json'))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    assert_world_pose(page, follower, [30, 20, -1.5], 90)
    edit.click()
    reopened = page.get_by_role('dialog', name='Осевое смещение и угол поворота сопряжения', exact=True)
    expect(reopened.get_by_label('Ограничить угол поворота', exact=True)).to_be_checked()
    reopened.get_by_label('Осевое смещение (мм)', exact=True).fill('3')
    apply = reopened.get_by_role('button', name='ОК', exact=True)
    expect(apply).to_be_disabled()
    reopened.get_by_label('Ограничить осевой ход', exact=True).uncheck()
    apply.click()
    assert_world_pose(page, follower, [30, 20, 5], 90)
    unrestricted = save_document(page, tmp_path, 'unrestricted.json')
    assert 'axialLimits' not in unrestricted['assemblyFixedMates'][0]
    assert unrestricted['assemblyFixedMates'][0]['angularLimits'] == [-90, 90]
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert_world_pose(page, follower, [30, 20, -1.5], 90)
    assert save_document(page, tmp_path, 'undo.json')['assemblyFixedMates'] == [mate]
    edit.click()
    reopened.get_by_label('Угол поворота (°)', exact=True).fill('-91')
    expect(apply).to_be_disabled()
    reopened.get_by_label('Ограничить угол поворота', exact=True).uncheck()
    apply.click()
    without_angle = save_document(page, tmp_path, 'no-angle-limits.json')
    assert 'angularLimits' not in without_angle['assemblyFixedMates'][0]
    assert without_angle['assemblyFixedMates'][0]['axialLimits'] == [-3.5, 2.5]
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert_world_pose(page, follower, [30, 20, -1.5], 90)
    panel.get_by_role('button', name='Отсоединить сопряжение', exact=True).click()
    page.get_by_role('dialog', name='Отсоединить сопряжение', exact=True).get_by_role(
        'button', name='ОК', exact=True
    ).click()
    detached = save_document(page, tmp_path, 'detached.json')
    assert detached['assemblyFixedMates'] == []
    assert_world_pose(page, follower, [30, 20, -1.5], 90)

    # Schema 42 has the direction but no pivot. Only the offset can be edited.
    saved['schemaVersion'] = 42
    del mate['coaxialAngle'], mate['coaxialPivot'], mate['axialLimits'], mate['angularLimits']
    previous = tmp_path / 'offset-only.json'
    previous.write_text(json.dumps(saved), encoding='utf-8')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(previous))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    assert_world_pose(page, follower, [28, 22, -1.5], 180)
    expect(edit).to_have_count(0)
    offset_edit = panel.get_by_role('button', name='Изменить осевое смещение', exact=True)
    offset_edit.click()
    old_editor = page.get_by_role('dialog', name='Осевое смещение сопряжения', exact=True)
    expect(old_editor.get_by_label('Угол поворота (°)', exact=True)).to_have_count(0)
    expect(old_editor.get_by_label('Ограничить угол поворота', exact=True)).to_have_count(0)
    old_editor.get_by_label('Ограничить осевой ход', exact=True).check()
    old_editor.get_by_label('Минимум (мм)', exact=True).fill('1')
    old_editor.get_by_label('Максимум (мм)', exact=True).fill('1')
    old_editor.get_by_label('Осевое смещение (мм)', exact=True).fill('1')
    old_editor.get_by_role('button', name='ОК', exact=True).click()
    assert_world_pose(page, follower, [28, 22, 3], 180)

    # Schema 41 captured only a locked transform. Do not invent a direction on import.
    saved['schemaVersion'] = 41
    del mate['axialOffset'], mate['coaxialAxis']
    legacy = tmp_path / 'legacy.json'
    legacy.write_text(json.dumps(saved), encoding='utf-8')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(legacy))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    assert_world_pose(page, follower, [28, 22, 2], 180)
    expect(edit).to_have_count(0)
    expect(offset_edit).to_have_count(0)


def test_pick_and_link_both_cylinders_in_3d(page, tmp_path):
    from test_assembly_cylinder_hinge import rotated_cylinder_pair
    from test_assembly_viewport_face_pick import click_face

    canvas, before, leader, follower = rotated_cylinder_pair(page, tmp_path)
    page.get_by_label('Тип сопряжения', exact=True).select_option('coaxial')
    dialog = page.get_by_role('dialog', name='Соосность', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    linked = dialog.get_by_role('checkbox', name='Привязать ось к граням', exact=True)
    expect(linked).not_to_be_checked()
    linked.check()
    for side, fractions in [('ведущего', [.25, .3, .2, .35]), ('ведомого', [.75, .7, .8, .65])]:
        dialog.get_by_role('button', name=f'Выбрать цилиндрическую грань {side} в 3D').click()
        expect(dialog).not_to_be_visible()
        click_face(page, canvas, fractions, dialog)
        expect(dialog.get_by_label(f'Цилиндрическая грань {side}', exact=True)).to_have_value('0')
        expect(linked).to_be_checked()
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    saved = save_document(page, tmp_path, 'linked.json')
    assert saved['schemaVersion'] == 52
    assert saved['exactModel'] == before['exactModel']
    (mate,) = saved['assemblyFixedMates']
    assert mate['coaxial'] is True
    assert mate['translation'] == pytest.approx([0, 0, 0], abs=1e-8)
    (body,) = saved['exactModel']['bodies']
    digest = sha256(body['brep'].encode('utf-8')).hexdigest()
    assert mate['cylinderFaces'] == {
        role: {
            'version': 1,
            'occurrenceId': occurrence,
            'sourceBodyId': body['id'],
            'snapshotDigest': digest,
            'faceIndex': 0,
        }
        for role, occurrence in [('leader', leader), ('follower', follower)]
    }

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'linked-undo.json')
    assert undone.get('assemblyFixedMates', []) == before.get('assemblyFixedMates', []) == []
    assert undone['schemaVersion'] == before['schemaVersion']
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    assert save_document(page, tmp_path, 'linked-redo.json')['assemblyFixedMates'] == [mate]

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    importer = page.get_by_label('Импорт документа JSON', exact=True)
    importer.set_input_files(str(tmp_path / 'linked.json'))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    panel.get_by_role('button', name='Обновить привязку', exact=True).click()
    expect(page.get_by_text('Привязка проверена', exact=True)).to_be_visible(timeout=120000)
    reopened = save_document(page, tmp_path, 'linked-reopened.json')
    assert reopened['schemaVersion'] == 52
    assert reopened['assemblyFixedMates'] == [mate]

    tampered = deepcopy(saved)
    tampered['assemblyFixedMates'][0]['cylinderFaces']['follower']['snapshotDigest'] = '0' * 64
    importer.set_input_files({
        'name': 'linked-stale.json',
        'mimeType': 'application/json',
        'buffer': json.dumps(tampered).encode('utf-8'),
    })
    alert = page.get_by_role('alert')
    expect(alert).to_contain_text('Геометрия цилиндрической грани изменилась', timeout=120000)
    expect(tabs).to_have_count(count + 1)
    page.get_by_role('button', name='Закрыть сообщение об ошибке', exact=True).click()
    assert save_document(page, tmp_path, 'linked-after-rejection.json')['assemblyFixedMates'] == [mate]
