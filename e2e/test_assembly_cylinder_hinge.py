"""Use an analytic cylinder on a rotated leader as a driven hinge axis."""
import json

import pytest
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence, instance_marker
from test_assembly_viewport_face_pick import click_face
from test_drawing import save_document
from test_kernel import create_cylinder, prepare, rows
from test_regression import browser, page


def rotated_cylinder_pair(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_cylinder(page, height=4, origin=(1, 0, -2))
    source = save_document(page, tmp_path, 'shaft.json')['exactModel']['bodies'][0]
    rows(page).locator('input[type="checkbox"]').uncheck()
    page.get_by_role('button', name='Сборка', exact=True).click()
    page.locator('.multi-view-tools').get_by_role('button', name='4', exact=True).click()
    page.locator('.view-wrap').first.get_by_title('Развернуть / восстановить', exact=True).click()
    canvas = page.locator('.view-wrap .viewport canvas').first
    add_occurrence(page, source['id'], 'Вал', [-4, 0, 0], [90, 0, 0])
    add_occurrence(page, source['id'], 'Ведомый', [4, 0, 0], [90, 0, 0])
    before = save_document(page, tmp_path, 'before.json')
    leader, follower = (item['id'] for item in before['assemblyInstances'])
    for item in (leader, follower):
        expect(instance_marker(page, item)).to_be_attached(timeout=120000)
    page.get_by_role('button', name='Создать сопряжение', exact=True).click()
    return canvas, before, leader, follower


@pytest.mark.parametrize('reverse_axis', [False, True])
def test_cylinder_hinge_pick(page, tmp_path, reverse_axis):
    canvas, before, leader, follower = rotated_cylinder_pair(page, tmp_path)
    page.get_by_label('Тип сопряжения', exact=True).select_option('hinge')
    dialog = page.get_by_role('dialog', name='Шарнир', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    dialog.get_by_label('Угол шарнира (°)', exact=True).fill('90')
    dialog.get_by_label('Ось по цилиндрической грани', exact=True).check()
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    flip = dialog.get_by_role('button', name='Обратить направление', exact=True)
    expect(flip).to_have_attribute('type', 'button')
    expect(flip).to_have_attribute('aria-pressed', 'false')
    expect(flip).to_be_disabled()
    expect(confirm).to_be_disabled()
    faces = dialog.get_by_label('Цилиндрическая грань ведущего', exact=True)
    expect(faces.locator('option[value="0"]')).to_contain_text('Ø4 мм', timeout=120000)
    faces.select_option('0')
    highlight = page.locator('[data-assembly-face-highlight="leader"]').first
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    preview = dialog.locator('[data-hinge-preview]')
    expect(preview).to_contain_text('Y = 7 мм')
    expect(flip).to_be_enabled()
    flip.click()
    expect(flip).to_have_attribute('aria-pressed', 'true')
    expect(preview).to_contain_text('Y = -7 мм')
    flip.click()
    expect(flip).to_have_attribute('aria-pressed', 'false')
    expect(preview).to_contain_text('Y = 7 мм')
    flip.click()
    faces.select_option('')
    expect(flip).to_be_disabled()
    expect(flip).to_have_attribute('aria-pressed', 'false')
    expect(highlight).to_have_count(0)
    pick = dialog.get_by_role('button', name='Выбрать цилиндрическую грань в 3D')
    pick.click()
    expect(dialog).not_to_be_visible()
    click_face(page, canvas, [.75, .7, .8, .65], page.get_by_text('Выбрана грань другого вхождения.'))
    click_face(page, canvas, [.25, .3, .2, .35], dialog)
    expect(faces).to_have_value('0')
    expect(highlight).to_have_attribute('data-face-index', '0')
    expect(flip).to_have_attribute('aria-pressed', 'false')
    minimum = dialog.get_by_label('Минимум (°)', exact=True)
    maximum = dialog.get_by_label('Максимум (°)', exact=True)
    dialog.get_by_label('Ограничить угол поворота', exact=True).check()
    minimum.fill('90')
    maximum.fill('90')
    direction = -1 if reverse_axis else 1
    if reverse_axis:
        flip.click()
        expect(flip).to_have_attribute('aria-pressed', 'true')
        expect(preview).to_contain_text('Y = -7 мм')
    expect(dialog.get_by_label('Угол шарнира (°)', exact=True)).to_have_value('90')
    expect(minimum).to_have_value('90')
    expect(maximum).to_have_value('90')
    confirm.click()
    expect(dialog).not_to_be_visible()
    saved = save_document(page, tmp_path, 'shaft-hinge.json')
    (mate,) = saved['assemblyFixedMates']
    assert mate['angularLimits'] == [90, 90]
    assert mate['hingePivot'] == pytest.approx([1, 0, 0])
    assert mate['hingeAxis'] == pytest.approx([0, 0, direction])
    assert mate['hingeAngle'] == 90
    assert saved['exactModel'] == before['exactModel']
    marker = instance_marker(page, follower)
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx(
        [-3, 0, 7 * direction]
    )


def test_reselect_existing_hinge_axis_from_leader_cylinder(page, tmp_path):
    canvas, before, leader, follower = rotated_cylinder_pair(page, tmp_path)
    page.get_by_label('Тип сопряжения', exact=True).select_option('hinge')
    creation = page.get_by_role('dialog', name='Шарнир', exact=True)
    creation.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    creation.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    creation.get_by_label('Ось шарнира', exact=True).select_option('X')
    creation.get_by_label('Точка оси X (мм)', exact=True).fill('2')
    creation.get_by_label('Угол шарнира (°)', exact=True).fill('90')
    creation.get_by_label('Ограничить угол поворота', exact=True).check()
    creation.get_by_label('Минимум (°)', exact=True).fill('-30')
    creation.get_by_label('Максимум (°)', exact=True).fill('90')
    creation.get_by_role('button', name='ОК', exact=True).click()
    expect(creation).not_to_be_visible()
    (original,) = save_document(page, tmp_path, 'manual-hinge.json')['assemblyFixedMates']
    assert original['hingeAxis'] == 'X'
    assert original['hingePivot'] == [2, 0, 0]
    assert original['hingeAngle'] == 90 and original['angularLimits'] == [-30, 90]

    marker = instance_marker(page, follower)

    def assert_follower_pose(position, quaternion):
        expect(marker).to_be_attached(timeout=120000)
        page.wait_for_function(
            """([id, xyz, rotation]) => {
                const node = document.querySelector(
                    '[data-assembly-instance="' + CSS.escape(id) + '"]'
                );
                if (!node) return false;
                const actual = JSON.parse(node.dataset.assemblyWorldPosition);
                const q = JSON.parse(node.dataset.assemblyWorldQuaternion);
                const dot = q.reduce((sum, component, i) => sum + component * rotation[i], 0);
                return actual.every((value, i) => Math.abs(value - xyz[i]) < 1e-7)
                    && Math.abs(Math.abs(dot) - 1) < 1e-7;
            }""",
            arg=[follower, position, quaternion],
        )

    # The manual X axis keeps the follower origin fixed. The cylinder axis
    # turns the leader-local offset to [1, 7, 0] before the leader rotates it.
    manual_pose = ([4, 0, 0], [1, 0, 0, 0])
    cylinder_pose = ([-3, 0, 7], [.5, -.5, .5, .5])
    assert_follower_pose(*manual_pose)

    edit = page.get_by_role('button', name='Изменить угол шарнира', exact=True)
    editor = page.get_by_role('dialog', name='Угол шарнира', exact=True)
    cylinder = editor.get_by_label('Ось по цилиндрической грани', exact=True)
    faces = editor.get_by_label('Цилиндрическая грань ведущего', exact=True)
    pick = editor.get_by_role('button', name='Выбрать цилиндрическую грань в 3D', exact=True)
    confirm = editor.get_by_role('button', name='ОК', exact=True)
    flip = editor.get_by_role('button', name='Обратить направление', exact=True)
    preview = editor.locator('[data-hinge-preview]')
    highlight = page.locator('[data-assembly-face-highlight="leader"]').first
    edit.click()
    expect(cylinder).not_to_be_checked()
    expect(preview).to_contain_text('X = 8 мм')
    cylinder.check()
    expect(confirm).to_be_disabled()
    expect(preview).to_have_count(0)
    expect(faces.locator('option[value="0"]')).to_contain_text('Ø4 мм', timeout=120000)
    faces.select_option('0')
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '0')
    expect(preview).to_contain_text('Y = 7 мм')
    expect(flip).to_have_attribute('type', 'button')
    expect(flip).to_have_attribute('aria-pressed', 'false')
    flip.click()
    expect(flip).to_have_attribute('aria-pressed', 'true')
    expect(preview).to_contain_text('Y = -7 мм')

    cylinder.uncheck()
    expect(flip).to_have_attribute('aria-pressed', 'false')
    expect(editor.get_by_label('Ось шарнира', exact=True)).to_have_value('X')
    expect(editor.get_by_label('Точка оси X (мм)', exact=True)).to_have_value('2')
    expect(preview).to_contain_text('X = 8 мм')
    expect(highlight).to_have_count(0)
    cylinder.check()
    expect(faces).to_have_value('')
    expect(confirm).to_be_disabled()
    expect(flip).to_be_disabled()
    faces.select_option('0')
    expect(flip).to_have_attribute('aria-pressed', 'false')
    expect(preview).to_contain_text('Y = 7 мм')
    flip.click()
    expect(preview).to_contain_text('Y = -7 мм')
    assert_follower_pose(*manual_pose)
    editor.get_by_role('button', name='Отмена', exact=True).click()
    expect(editor).not_to_be_visible()
    expect(highlight).to_have_count(0)
    assert_follower_pose(*manual_pose)
    cancelled = save_document(page, tmp_path, 'cancelled-hinge-edit.json')
    assert cancelled['assemblyFixedMates'] == [original]

    edit.click()
    expect(cylinder).not_to_be_checked()
    cylinder.check()
    pick.click()
    expect(editor).not_to_be_visible()
    cancel_pick = page.get_by_role('button', name='Отмена выбора грани', exact=True)
    expect(cancel_pick).to_be_focused()
    page.keyboard.press('Escape')
    expect(editor).to_be_visible()
    expect(pick).to_be_focused()
    expect(faces).to_have_value('')
    expect(confirm).to_be_disabled()

    pick.click()
    expect(editor).not_to_be_visible()
    click_face(page, canvas, [.25, .3, .2, .35], editor)
    expect(faces).to_have_value('0')
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '0')
    expect(preview).to_contain_text('Y = 7 мм')
    expect(preview).to_contain_text('X = 1 мм')
    angle = editor.get_by_label('Угол шарнира (°)', exact=True)
    expect(angle).to_have_value('90')
    expect(editor.get_by_label('Ограничить угол поворота', exact=True)).to_be_checked()
    expect(editor.get_by_label('Минимум (°)', exact=True)).to_have_value('-30')
    expect(editor.get_by_label('Максимум (°)', exact=True)).to_have_value('90')
    angle.fill('91')
    expect(confirm).to_be_disabled()
    expect(preview).to_have_count(0)
    angle.fill('90')
    expect(confirm).to_be_enabled()
    assert_follower_pose(*manual_pose)
    confirm.click()
    expect(editor).not_to_be_visible()
    expect(highlight).to_have_count(0)
    assert_follower_pose(*cylinder_pose)

    name = 'reselected-hinge.json'
    edited = save_document(page, tmp_path, name)
    assert edited['schemaVersion'] == before['schemaVersion']
    assert edited['exactModel'] == before['exactModel']
    assert edited['assemblyFixedMates'] == [{
        **original,
        'hingeAxis': pytest.approx([0, 0, 1]),
        'hingePivot': pytest.approx([1, 0, 0]),
    }]

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert_follower_pose(*manual_pose)
    assert save_document(page, tmp_path, 'undo-hinge-edit.json')['assemblyFixedMates'] == [original]
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    assert_follower_pose(*cylinder_pose)
    assert save_document(page, tmp_path, 'redo-hinge-edit.json')['assemblyFixedMates'] == edited[
        'assemblyFixedMates'
    ]

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / name))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    assert_follower_pose(*cylinder_pose)
    reopened = save_document(page, tmp_path, 'reopened-hinge-edit.json')
    assert reopened['assemblyFixedMates'] == edited['assemblyFixedMates']

    edit.click()
    expect(cylinder).not_to_be_checked()
    expect(flip).to_have_attribute('aria-pressed', 'false')
    cylinder.check()
    faces.select_option('0')
    flip.click()
    expect(flip).to_have_attribute('aria-pressed', 'true')
    expect(preview).to_contain_text('Y = -7 мм')
    expect(preview).to_contain_text('X = 1 мм')
    expect(angle).to_have_value('90')
    expect(editor.get_by_label('Минимум (°)', exact=True)).to_have_value('-30')
    expect(editor.get_by_label('Максимум (°)', exact=True)).to_have_value('90')
    flip.click()
    expect(flip).to_have_attribute('aria-pressed', 'false')
    expect(preview).to_contain_text('Y = 7 мм')
    flip.click()
    assert_follower_pose(*cylinder_pose)
    confirm.click()
    expect(editor).not_to_be_visible()
    assert_follower_pose([-3, 0, -7], [.5, .5, -.5, .5])

    (reversed_mate,) = save_document(page, tmp_path, 'reversed-cylinder-hinge.json')[
        'assemblyFixedMates'
    ]
    assert reversed_mate == {
        **edited['assemblyFixedMates'][0],
        'hingeAxis': pytest.approx([0, 0, -1]),
    }
    edit.click()
    expect(cylinder).not_to_be_checked()
    expect(flip).to_have_attribute('aria-pressed', 'false')
    expect(preview).to_contain_text('Y = -7 мм')
    editor.get_by_role('button', name='Отмена', exact=True).click()
