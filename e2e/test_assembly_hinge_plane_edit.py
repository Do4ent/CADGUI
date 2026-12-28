"""Edit a manual hinge with a picked leader face normal and centroid offsets."""

import pytest
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_assembly_mates import assert_world_pose
from test_assembly_viewport_face_pick import click_face
from test_drawing import save_document
from test_kernel import create_box, prepare, rows
from test_regression import browser, page


def test_edit_manual_hinge_with_picked_plane_normal(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page, size=(3, 3, 3), origin=(-1.5, -1.5, -1.5))
    source = save_document(page, tmp_path, 'hinge-source.json')['exactModel']
    rows(page).locator('input[type="checkbox"]').uncheck()
    page.get_by_role('button', name='Сборка', exact=True).click()
    page.locator('.multi-view-tools').get_by_role('button', name='4', exact=True).click()
    page.locator('.view-wrap').first.get_by_title('Развернуть / восстановить', exact=True).click()
    view = page.locator('.view-wrap')
    expect(view).to_have_count(1)
    expect(view.locator('.filetab')).to_contain_text('Спереди')
    canvas = view.locator('.viewport canvas').first
    expect(canvas).to_be_visible()

    body_id = source['bodies'][0]['id']
    add_occurrence(page, body_id, 'Ведущий', [-3, 0, 0], [0, 0, 90])
    add_occurrence(page, body_id, 'Ведомый', [3, 0, 0], [0, 0, 30])
    before = save_document(page, tmp_path, 'before-hinge.json')
    leader, follower = (item['id'] for item in before['assemblyInstances'])
    assert_world_pose(page, leader, [-3, 0, 0], 90)
    assert_world_pose(page, follower, [3, 0, 0], 30)

    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
    page.get_by_label('Тип сопряжения', exact=True).select_option('hinge')
    dialog = page.get_by_role('dialog', name='Шарнир', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    dialog.get_by_label('Ось шарнира', exact=True).select_option('X')
    dialog.get_by_label('Угол шарнира (°)', exact=True).fill('0')
    pivot = {'X': '2', 'Y': '1', 'Z': '0.5'}
    for coordinate, value in pivot.items():
        dialog.get_by_label(f'Точка оси {coordinate} (мм)', exact=True).fill(value)
    dialog.get_by_label('Ограничить угол поворота', exact=True).check()
    dialog.get_by_label('Минимум (°)', exact=True).fill('-45')
    dialog.get_by_label('Максимум (°)', exact=True).fill('90')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible()
    (original,) = save_document(page, tmp_path, 'manual-hinge.json')['assemblyFixedMates']
    assert original['hingeAxis'] == 'X'
    assert original['hingePivot'] == [2, 1, 0.5]
    assert original['hingeAngle'] == 0 and original['angularLimits'] == [-45, 90]

    panel.get_by_role('button', name='Изменить угол шарнира', exact=True).click()
    editor = page.get_by_role('dialog', name='Угол шарнира', exact=True)
    plane = editor.get_by_label('Ось по нормали к грани', exact=True)
    cylinder = editor.get_by_label('Ось по цилиндрической грани', exact=True)
    axis = editor.get_by_label('Ось шарнира', exact=True)
    face = editor.get_by_label('Ведущая грань', exact=True)
    pick = editor.get_by_role('button', name='Выбрать ведущую грань в 3D', exact=True)
    reverse = editor.get_by_role('button', name='Обратить направление', exact=True)
    confirm = editor.get_by_role('button', name='ОК', exact=True)
    preview = editor.locator('[data-hinge-preview]')
    highlight = page.locator('[data-assembly-face-highlight="leader"]').first

    expect(plane).not_to_be_checked()
    expect(cylinder).not_to_be_checked()
    expect(axis).to_have_value('X')
    plane.check()
    expect(axis).to_have_count(0)
    expect(cylinder).not_to_be_checked()
    expect(reverse).to_be_disabled()
    expect(confirm).to_be_disabled()
    expect(preview).to_have_count(0)
    for coordinate, value in pivot.items():
        field = editor.get_by_label(f'Точка оси {coordinate} (мм)', exact=True)
        expect(field).to_be_visible()
        expect(field).to_have_value(value)

    face.select_option('0', timeout=120000)
    reverse.click()
    expect(reverse).to_have_attribute('aria-pressed', 'true')
    cylinder.check()
    expect(plane).not_to_be_checked()
    expect(face).to_have_count(0)
    expect(reverse).to_have_attribute('aria-pressed', 'false')
    expect(reverse).to_be_disabled()
    plane.check()
    expect(cylinder).not_to_be_checked()
    expect(face).to_have_value('')
    expect(reverse).to_be_disabled()

    pick.click(timeout=120000)
    expect(editor).not_to_be_visible()
    click_face(page, canvas, [.25, .17, .33, .1, .41], editor)
    expect(pick).to_be_focused()
    expect(face).to_have_value('5')
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '5')

    # Face 5 contributes local +Z. A 90° drive about the typed pivot
    # sends the zero offset (0, -6, 0) to (9, -1, 0) in the leader frame.
    editor.get_by_label('Угол шарнира (°)', exact=True).fill('90')
    expect(preview).to_contain_text('X = 9 мм')
    expect(preview).to_contain_text('Y = -1 мм')
    reverse.click()
    expect(reverse).to_have_attribute('aria-pressed', 'true')
    expect(preview).to_contain_text('X = -5 мм')
    expect(preview).to_contain_text('Y = 3 мм')
    face.select_option('0')
    expect(reverse).to_have_attribute('aria-pressed', 'false')
    face.select_option('5')
    expect(preview).to_contain_text('X = 9 мм')
    reverse.click()
    expect(preview).to_contain_text('X = -5 мм')
    assert_world_pose(page, follower, [3, 0, 0], 30)
    confirm.click()
    expect(editor).not_to_be_visible()
    expect(highlight).to_have_count(0)
    assert_world_pose(page, follower, [-6, -5, 0], -60)

    saved = save_document(page, tmp_path, 'plane-hinge.json')
    assert saved['schemaVersion'] == before['schemaVersion']
    assert saved['exactModel'] == before['exactModel']
    assert saved['assemblyFixedMates'] == [{
        **original,
        'hingeAxis': pytest.approx([0, 0, -1]),
        'hingeAngle': 90,
    }]

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert_world_pose(page, follower, [3, 0, 0], 30)
    page.keyboard.press('Control+y')
    assert_world_pose(page, follower, [-6, -5, 0], -60)

    page.keyboard.press('Control+z')
    assert_world_pose(page, follower, [3, 0, 0], 30)
    panel.get_by_role('button', name='Изменить угол шарнира', exact=True).click()
    center = editor.get_by_label('Точка оси в центре грани', exact=True)
    fields = [editor.get_by_label(f'Точка оси {coordinate} (мм)', exact=True) for coordinate in 'XYZ']

    offsets = [
        editor.get_by_label(f'Смещение от центра {coordinate} (мм)', exact=True)
        for coordinate in 'XYZ'
    ]

    def assert_offsets(expected=None):
        for index, field in enumerate(offsets):
            if expected is None:
                expect(field).to_have_count(0)
            else:
                expect(field).to_be_visible()
                assert float(field.input_value()) == pytest.approx(expected[index], abs=1e-8)

    def assert_pivot(expected):
        assert [float(field.input_value()) for field in fields] == pytest.approx(expected, abs=1e-8)

    def select_plane_face(index):
        expect(face.locator(f'option[value="{index}"]')).to_have_count(1, timeout=120000)
        face.select_option(str(index))

    editor.get_by_label('Угол шарнира (°)', exact=True).fill('90')
    plane.check()
    expect(center).not_to_be_checked()
    expect(center).to_be_disabled()
    assert_pivot([2, 1, 0.5])
    assert_offsets()
    select_plane_face(5)
    expect(center).to_be_enabled()
    assert_offsets()
    center.check()
    assert_offsets([0, 0, 0])
    assert_pivot([0, 0, 1.5])
    expect(preview).to_contain_text('X = 6 мм')

    for field, value in zip(offsets, ['1', '2', '0.5']):
        field.fill(value)
    assert_pivot([1, 2, 2])
    expect(preview).to_contain_text('X = 9 мм')
    expect(preview).to_contain_text('Y = 1 мм')

    select_plane_face(0)
    expect(center).to_be_checked()
    assert_offsets([1, 2, 0.5])
    assert_pivot([-0.5, 2, 0.5])
    expect(highlight).to_have_attribute('data-face-index', '0')
    center.uncheck()
    assert_offsets()
    assert_pivot([2, 1, 0.5])
    center.check()
    assert_offsets([0, 0, 0])
    assert_pivot([-1.5, 0, 0])
    offsets[1].fill('1')
    fields[2].fill('2')
    expect(center).not_to_be_checked()
    assert_offsets()
    assert_pivot([-1.5, 1, 2])

    center.check()
    assert_offsets([0, 0, 0])
    offsets[0].fill('1')
    cylinder.check()
    expect(center).to_have_count(0)
    assert_offsets()
    plane.check()
    expect(center).not_to_be_checked()
    expect(center).to_be_disabled()
    expect(face).to_have_value('')
    assert_offsets()
    assert_pivot([-1.5, 1, 2])
    select_plane_face(0)
    center.check()
    assert_offsets([0, 0, 0])
    offsets[2].fill('0.5')

    pick.click(timeout=120000)
    expect(editor).not_to_be_visible()
    click_face(page, canvas, [.25, .17, .33, .1, .41], editor)
    expect(pick).to_be_focused()
    expect(face).to_have_value('5')
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '5')
    expect(center).to_be_checked()
    assert_offsets([0, 0, 0.5])
    assert_pivot([0, 0, 2])
    expect(preview).to_contain_text('X = 6 мм')

    reverse.click()
    expect(reverse).to_have_attribute('aria-pressed', 'true')
    assert_offsets([0, 0, 0.5])
    assert_pivot([0, 0, 2])
    expect(preview).to_contain_text('X = -6 мм')
    assert_world_pose(page, follower, [3, 0, 0], 30)
    confirm.click()
    expect(editor).not_to_be_visible()
    expect(highlight).to_have_count(0)
    assert_world_pose(page, follower, [-3, -6, 0], -60)

    centered = save_document(page, tmp_path, 'centered-plane-hinge.json')
    assert centered['schemaVersion'] == before['schemaVersion']
    assert centered['exactModel'] == before['exactModel']
    assert centered['assemblyFixedMates'] == [{
        **original,
        'hingeAxis': pytest.approx([0, 0, -1], abs=1e-8),
        'hingePivot': pytest.approx([0, 0, 2], abs=1e-8),
        'hingeAngle': 90,
    }]

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert_world_pose(page, follower, [3, 0, 0], 30)
    undone = save_document(page, tmp_path, 'undone-centered-hinge.json')
    assert undone['assemblyFixedMates'] == [original]
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    assert_world_pose(page, follower, [-3, -6, 0], -60)
    redone = save_document(page, tmp_path, 'redone-centered-hinge.json')
    assert redone['assemblyFixedMates'] == centered['assemblyFixedMates']

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(
        str(tmp_path / 'centered-plane-hinge.json')
    )
    expect(tabs).to_have_count(count + 1, timeout=120000)
    assert_world_pose(page, follower, [-3, -6, 0], -60)
    reopened = save_document(page, tmp_path, 'reopened-centered-hinge.json')
    assert reopened['assemblyFixedMates'] == centered['assemblyFixedMates']
    panel.get_by_role('button', name='Изменить угол шарнира', exact=True).click()
    expect(plane).not_to_be_checked()
    expect(cylinder).not_to_be_checked()
    expect(center).to_have_count(0)
    assert_offsets()
    assert_pivot([0, 0, 2])
    page.keyboard.press('Escape')
    expect(editor).not_to_be_visible()
