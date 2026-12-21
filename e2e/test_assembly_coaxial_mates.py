"""Align an offset shaft and a bored sleeve in different subassemblies."""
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
    assert_world_pose(page, follower, [-4, 9, 2], 90)
    confirm.click()
    expect(dialog).not_to_be_visible(timeout=120000)
    expect(panel).to_contain_text('Соосность · Вал')
    # Both axes now pass through world XY (10,22). The axial station is unchanged.
    assert_world_pose(page, follower, [12, 22, 2], 90)
    reposition_group(page, base, 30, 180)
    assert_world_pose(page, follower, [28, 22, 2], 180)
    saved = save_document(page, tmp_path, 'coaxial.json')
    assert saved['schemaVersion'] == 41 and saved['exactModel'] == source
    (mate,) = saved['assemblyFixedMates']
    assert mate['coaxial'] is True
    assert mate['translation'] == pytest.approx([1, -2, -1])
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / 'coaxial.json'))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    assert_world_pose(page, follower, [28, 22, 2], 180)
    panel.get_by_role('button', name='Отсоединить сопряжение', exact=True).click()
    page.get_by_role('dialog', name='Отсоединить сопряжение', exact=True).get_by_role(
        'button', name='ОК', exact=True
    ).click()
    detached = save_document(page, tmp_path, 'detached.json')
    assert detached['assemblyFixedMates'] == []
    assert_world_pose(page, follower, [28, 22, 2], 180)


def test_pick_both_cylinders_in_3d(page, tmp_path):
    from test_assembly_cylinder_hinge import rotated_cylinder_pair
    from test_assembly_viewport_face_pick import click_face

    canvas, _, leader, follower = rotated_cylinder_pair(page, tmp_path)
    page.get_by_label('Тип сопряжения', exact=True).select_option('coaxial')
    dialog = page.get_by_role('dialog', name='Соосность', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    for side, fractions in [('ведущего', [.25, .3, .2, .35]), ('ведомого', [.75, .7, .8, .65])]:
        dialog.get_by_role('button', name=f'Выбрать цилиндрическую грань {side} в 3D').click()
        expect(dialog).not_to_be_visible()
        click_face(page, canvas, fractions, dialog)
        expect(dialog.get_by_label(f'Цилиндрическая грань {side}', exact=True)).to_have_value('0')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    (mate,) = save_document(page, tmp_path, 'picked.json')['assemblyFixedMates']
    assert mate['coaxial'] is True
    assert mate['translation'] == pytest.approx([0, 0, 0], abs=1e-8)
