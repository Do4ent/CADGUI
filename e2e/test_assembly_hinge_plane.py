"""Create a driven hinge from an exact planar face and a leader-local point."""

import pytest
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_assembly_mates import assert_world_pose
from test_drawing import save_document
from test_kernel import create_box, prepare, rows
from test_regression import browser, page


def test_create_hinge_from_planar_face_through_typed_pivot(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page, size=(3, 3, 3), origin=(-1.5, -1.5, -1.5))
    source = save_document(page, tmp_path, 'plane-hinge-source.json')['exactModel']
    rows(page).locator('input[type="checkbox"]').uncheck()
    page.get_by_role('button', name='Сборка', exact=True).click()
    body = source['bodies'][0]['id']
    add_occurrence(page, body, 'Опора', [2, 0, 0], [0, 0, 90])
    add_occurrence(page, body, 'Рычаг', [2, 10, 0], [0, 0, 120])
    before = save_document(page, tmp_path, 'plane-hinge-before.json')
    leader, follower = (item['id'] for item in before['assemblyInstances'])
    assert_world_pose(page, leader, [2, 0, 0], 90)
    assert_world_pose(page, follower, [2, 10, 0], 120)

    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
    page.get_by_label('Тип сопряжения', exact=True).select_option('hinge')
    dialog = page.get_by_role('dialog', name='Шарнир', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    angle = dialog.get_by_label('Угол шарнира (°)', exact=True)
    angle.fill('90')
    axis = dialog.get_by_label('Ось шарнира', exact=True)
    axis.select_option('custom')
    manual_z = dialog.get_by_label('Направление Z', exact=True)
    manual_z.fill('2')
    plane = dialog.get_by_label('Ось по нормали к грани', exact=True)
    cylinder = dialog.get_by_label('Ось по цилиндрической грани', exact=True)
    face = dialog.get_by_label('Ведущая грань', exact=True)
    reverse = dialog.get_by_role('button', name='Обратить направление', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    preview = dialog.locator('[data-hinge-preview]')
    highlight = page.locator('[data-assembly-face-highlight="leader"]').first

    cylinder.check()
    plane.check()
    expect(cylinder).not_to_be_checked()
    expect(axis).not_to_be_visible()
    expect(manual_z).not_to_be_visible()
    expect(face).to_have_value('')
    expect(reverse).to_be_disabled()
    expect(confirm).to_be_disabled()
    expect(preview).to_have_count(0)

    # The +Z cap is centered at (0, 0, 1.5); the typed point offsets its axis.
    for coordinate, value in zip('XYZ', ('2', '1', '0')):
        pivot = dialog.get_by_label(f'Точка оси {coordinate} (мм)', exact=True)
        expect(pivot).to_be_visible()
        pivot.fill(value)
    expect(face.locator('option[value="5"]')).to_have_count(1, timeout=120000)
    face.select_option('5')
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '5')
    expect(preview).to_contain_text('Y = 9 мм')
    reverse.click()
    expect(reverse).to_have_attribute('aria-pressed', 'true')
    expect(preview).to_contain_text('Y = -7 мм')

    face.select_option('0')
    expect(reverse).to_have_attribute('aria-pressed', 'false')
    expect(highlight).to_have_attribute('data-face-index', '0')
    reverse.click()
    cylinder.check()
    expect(plane).not_to_be_checked()
    expect(reverse).to_have_attribute('aria-pressed', 'false')
    expect(reverse).to_be_disabled()
    expect(face).not_to_be_visible()
    plane.check()
    expect(cylinder).not_to_be_checked()
    face.select_option('5')
    expect(reverse).to_have_attribute('aria-pressed', 'false')
    expect(preview).to_contain_text('Y = 9 мм')
    reverse.click()
    expect(preview).to_contain_text('Y = -7 мм')
    expect(angle).to_have_value('90')
    assert_world_pose(page, follower, [2, 10, 0], 120)

    confirm.click()
    expect(dialog).not_to_be_visible()
    expect(highlight).to_have_count(0)
    # The reversed local rotation gives (1, -7, 0), then the leader maps it to world space.
    assert_world_pose(page, follower, [9, 1, 0], 30)
    saved = save_document(page, tmp_path, 'plane-hinge.json')
    assert saved['exactModel'] == before['exactModel']
    (mate,) = saved['assemblyFixedMates']
    assert (mate['leaderId'], mate['followerId']) == (leader, follower)
    assert mate['translation'] == pytest.approx([10, 0, 0], abs=1e-8)
    assert mate['hingeAxis'] == pytest.approx([0, 0, -1])
    assert mate['hingePivot'] == [2, 1, 0]
    assert mate['hingeAngle'] == 90

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert_world_pose(page, follower, [2, 10, 0], 120)
    expect(panel.get_by_role('button', name='Изменить угол шарнира', exact=True)).to_have_count(0)
    page.keyboard.press('Control+y')
    assert_world_pose(page, follower, [9, 1, 0], 30)
