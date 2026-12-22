"""Drive a slider using the signed normal of an exact leader face."""

import pytest
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_assembly_mates import assert_world_pose
from test_assembly_viewport_face_pick import click_face
from test_drawing import save_document
from test_kernel import create_box, prepare, rows
from test_regression import browser, page


def test_face_normal_slider_pick_move_and_reopen(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page, size=(3, 3, 3), origin=(-1.5, -1.5, -1.5))
    source = save_document(page, tmp_path, 'face-slider-source.json')['exactModel']
    rows(page).locator('input[type="checkbox"]').uncheck()
    page.get_by_role('button', name='Сборка', exact=True).click()
    page.locator('.multi-view-tools').get_by_role('button', name='4', exact=True).click()
    page.locator('.view-wrap').first.get_by_title('Развернуть / восстановить', exact=True).click()
    view = page.locator('.view-wrap')
    expect(view).to_have_count(1)
    expect(view.locator('.filetab')).to_contain_text('Спереди')
    canvas = view.locator('.viewport canvas').first
    expect(canvas).to_be_visible()

    body = source['bodies'][0]['id']
    add_occurrence(page, body, 'Рельс', [-3, 0, 0], [0, 0, 90])
    add_occurrence(page, body, 'Каретка', [3, 0, 0], [0, 0, 30])
    before = save_document(page, tmp_path, 'face-slider-before.json')
    leader, follower = (item['id'] for item in before['assemblyInstances'])
    assert_world_pose(page, leader, [-3, 0, 0], 90)
    assert_world_pose(page, follower, [3, 0, 0], 30)

    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
    page.get_by_label('Тип сопряжения', exact=True).select_option('slider')
    dialog = page.get_by_role('dialog', name='Ползун', exact=True)
    select_leader = dialog.get_by_label('Ведущее вхождение', exact=True)
    select_follower = dialog.get_by_label('Ведомое вхождение', exact=True)
    select_leader.select_option(leader)
    select_follower.select_option(follower)
    offset = dialog.get_by_label('Осевое смещение (мм)', exact=True)
    offset.fill('-2')
    dialog.get_by_label('Ограничить осевой ход', exact=True).check()
    minimum = dialog.get_by_label('Минимум (мм)', exact=True)
    maximum = dialog.get_by_label('Максимум (мм)', exact=True)
    minimum.fill('-2')
    maximum.fill('1')
    axis = dialog.get_by_label('Ось ползуна', exact=True)
    axis.select_option('custom')
    custom_y = dialog.get_by_label('Направление Y', exact=True)
    custom_y.fill('3')
    mode = dialog.get_by_label('Ось по нормали к грани', exact=True)
    mode.check()

    face = dialog.get_by_label('Ведущая грань', exact=True)
    pick = dialog.get_by_role('button', name='Выбрать ведущую грань в 3D', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    preview = dialog.locator('[data-slider-preview]')
    reverse = dialog.get_by_role('button', name='Обратить направление', exact=True)
    highlight = page.locator('[data-assembly-face-highlight="leader"]').first
    expect(face.locator('option[value="0"]')).to_have_count(1, timeout=120000)
    expect(dialog.get_by_label('Ведомая грань', exact=True)).to_have_count(0)
    expect(confirm).to_be_disabled()
    expect(preview).to_have_count(0)
    expect(reverse).to_be_disabled()

    # Face 0 has a -X outward normal. Negative travel along it moves the
    # follower in +X in the leader frame, which is +Y in the viewport.
    face.select_option('0')
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '0')
    expect(preview).to_contain_text('X = 2 мм')
    expect(confirm).to_be_enabled()
    reverse.click()
    expect(reverse).to_have_attribute('aria-pressed', 'true')
    expect(preview).to_contain_text('X = -2 мм')
    reverse.click()
    expect(reverse).to_have_attribute('aria-pressed', 'false')
    expect(preview).to_contain_text('X = 2 мм')
    reverse.click()

    select_leader.select_option(follower)
    select_follower.select_option(leader)
    expect(face).to_have_value('')
    expect(reverse).to_have_attribute('aria-pressed', 'false')
    expect(reverse).to_be_disabled()
    expect(highlight).to_have_count(0)
    expect(confirm).to_be_disabled()
    select_leader.select_option(leader)
    select_follower.select_option(follower)

    mode.uncheck()
    expect(axis).to_have_value('custom')
    expect(custom_y).to_have_value('3')
    mode.check()
    expect(confirm).to_be_disabled()
    pick.click()
    expect(dialog).not_to_be_visible()
    click_face(page, canvas, [.75, .67, .83, .59, .9], page.get_by_text(
        'Выбрана грань другого вхождения.', exact=True
    ))
    expect(dialog).not_to_be_visible()
    click_face(page, canvas, [.25, .17, .33, .1, .41], dialog)
    expect(pick).to_be_focused()
    expect(face).to_have_value('5')
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '5')
    expect(preview).to_contain_text('Z = -2 мм')

    face.select_option('0')
    reverse.click()
    expect(preview).to_contain_text('X = -2 мм')
    expect(offset).to_have_value('-2')
    expect(minimum).to_have_value('-2')
    expect(maximum).to_have_value('1')
    assert_world_pose(page, follower, [3, 0, 0], 30)
    confirm.click()
    expect(dialog).not_to_be_visible()
    expect(highlight).to_have_count(0)
    assert_world_pose(page, follower, [3, -2, 0], 30)

    filename = 'face-slider.json'
    saved = save_document(page, tmp_path, filename)
    assert saved['exactModel'] == before['exactModel']
    (mate,) = saved['assemblyFixedMates']
    assert (mate['leaderId'], mate['followerId']) == (leader, follower)
    assert mate['sliderAxis'] == pytest.approx([1, 0, 0])
    assert mate['sliderOffset'] == -2
    assert mate['axialLimits'] == [-2, 1]
    assert mate['translation'] == pytest.approx([0, -6, 0], abs=1e-8)
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    assert_world_pose(page, follower, [3, -2, 0], 30)
    reopened = save_document(page, tmp_path, 'face-slider-reopened.json')
    assert reopened['assemblyFixedMates'] == [mate]
