"""The driven joint rotates the follower origin and its local frame together."""
import json

import pytest
from playwright.sync_api import expect

from test_assembly_groups import add_subassembly
from test_assembly_instances import instance_marker
from test_assembly_mates import assert_world_pose
from test_cross_parent_assembly_mates import add_group_occurrence, reposition_group
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page


@pytest.mark.parametrize("shifted", [False, True])
def test_cross_parent_driven_hinge(page, tmp_path, shifted):
    prepare(page)
    create_box(page)
    source = save_document(page, tmp_path, 'source.json')['exactModel']
    source_id = source['bodies'][0]['id']
    page.get_by_role('button', name='Сборка', exact=True).click()
    base = add_subassembly(page, 'Основание', [10, 20, 3])
    arm = add_subassembly(page, 'Рычаг', [10, 30, 3])
    leader = add_group_occurrence(page, source_id, base, 'Ведущий', 1, 0)
    follower = add_group_occurrence(page, source_id, arm, 'Ведомый', 1, 30)
    assert_world_pose(page, leader, [10, 21, 3], 90)
    assert_world_pose(page, follower, [10, 31, 3], 120)
    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
    page.get_by_label('Тип сопряжения', exact=True).select_option('hinge')
    dialog = page.get_by_role('dialog', name='Шарнир', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    axis = dialog.get_by_label('Ось шарнира', exact=True)
    expect(axis).to_have_value('Z')
    value = dialog.get_by_label('Угол шарнира (°)', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    value.fill('181')
    expect(confirm).to_be_disabled()
    preview = dialog.locator('[data-hinge-preview]')
    expect(preview).to_have_count(0)
    value.fill('90')
    expect(preview).to_contain_text('Y = 10 мм')
    assert_world_pose(page, follower, [10, 31, 3], 120)
    axis.select_option('Y')
    expect(preview).to_contain_text('Z = -10 мм')
    assert_world_pose(page, follower, [10, 31, 3], 120)
    if shifted:
        x = dialog.get_by_label('Точка оси X (мм)', exact=True)
        x.fill('1000001')
        expect(confirm).to_be_disabled()
        expect(preview).to_have_count(0)
        x.fill('2,5')
        dialog.get_by_label('Точка оси Y (мм)', exact=True).fill('-1')
        dialog.get_by_label('Точка оси Z (мм)', exact=True).fill('1')
        expect(preview).to_contain_text('X = 1,5 мм')
        expect(preview).to_contain_text('Z = -6,5 мм')
        assert_world_pose(page, follower, [10, 31, 3], 120)
    confirm.click()
    expect(dialog).not_to_be_visible()
    # Local +X is world +Y. A 90° drive around local Y points it down.
    marker = instance_marker(page, follower)
    initial = [10, 22.5, -3.5] if shifted else [10, 21, -7]
    page.wait_for_function("""([id,z]) => {
        const node = document.querySelector('[data-assembly-instance="' + CSS.escape(id) + '"]');
        return node && Math.abs(JSON.parse(node.dataset.assemblyWorldPosition)[2] - z) < 1e-7;
    }""", arg=[follower, initial[2]])
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx(initial)
    expect(panel).to_contain_text('Шарнир · ось Y')
    edit = panel.get_by_role('button', name='Изменить угол шарнира', exact=True)

    def drive(angle):
        edit.click()
        editor = page.get_by_role('dialog', name='Угол шарнира', exact=True)
        editor.get_by_label('Угол шарнира (°)', exact=True).fill(str(angle))
        if shifted:
            x = editor.get_by_label('Точка оси X (мм)', exact=True)
            expect(x).to_have_value('2.5')
            if angle:
                x.fill('4')
        expected = 'X = 10 мм' if angle == 0 else ('Z = 7 мм' if shifted else 'Z = 10 мм')
        expect(editor.locator('[data-hinge-preview]')).to_contain_text(expected)
        editor.get_by_role('button', name='ОК', exact=True).click()
        expect(editor).not_to_be_visible()

    drive(0)
    assert_world_pose(page, follower, [10, 31, 3], 120)
    reposition_group(page, base, 30, 180)
    assert_world_pose(page, leader, [29, 20, 3], 180)
    assert_world_pose(page, follower, [19, 20, 3], 210)
    drive(-90)
    saved = save_document(page, tmp_path, 'hinge.json')
    assert saved['schemaVersion'] == 39
    assert saved['exactModel'] == source
    (mate,) = saved['assemblyFixedMates']
    assert (mate['leaderId'], mate['followerId']) == (leader, follower)
    assert mate['hingeAngle'] == -90 and mate['hingeAxis'] == 'Y'
    assert mate['translation'] == pytest.approx([10, 0, 0], abs=1e-8)
    assert mate.get('hingePivot', [0, 0, 0]) == ([4, -1, 1] if shifted else [0, 0, 0])
    final = [24, 20, 10] if shifted else [29, 20, 13]
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / 'hinge.json'))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    expect(marker).to_be_attached()
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx(final)
    orientation = json.loads(marker.get_attribute('data-assembly-world-quaternion'))
    detach = panel.get_by_role('button', name='Отсоединить сопряжение', exact=True)
    detach.click()
    page.get_by_role('dialog', name='Отсоединить сопряжение', exact=True).get_by_role(
        'button', name='ОК', exact=True
    ).click()
    expect(detach).to_have_count(0)
    detached = save_document(page, tmp_path, 'detached.json')
    assert detached['assemblyFixedMates'] == []
    pose = next(item for item in detached['assemblyInstances'] if item['id'] == follower)
    assert pose['parentId'] == arm
    assert pose['position'] == pytest.approx([-10, -14, 7] if shifted else [-10, -19, 10], abs=1e-8)
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx(final)
    after = json.loads(marker.get_attribute('data-assembly-world-quaternion'))
    assert abs(sum(a * b for a, b in zip(after, orientation))) == pytest.approx(1, abs=1e-8)
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(edit).to_have_count(1)
    assert save_document(page, tmp_path, 'undo.json')['assemblyFixedMates'] == [mate]
