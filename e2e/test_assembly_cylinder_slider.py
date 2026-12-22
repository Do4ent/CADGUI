"""Capture the direction of an analytic leader cylinder for a driven slider."""

import json

import pytest
from playwright.sync_api import expect

from test_assembly_cylinder_hinge import rotated_cylinder_pair
from test_assembly_instances import instance_marker
from test_assembly_viewport_face_pick import click_face
from test_drawing import save_document
from test_regression import browser, page


@pytest.mark.parametrize('selection', ['list', 'viewport'])
def test_cylinder_slider_capture_move_and_reopen(page, tmp_path, selection):
    canvas, before, leader, follower = rotated_cylinder_pair(page, tmp_path)
    marker = instance_marker(page, follower)
    initial_orientation = json.loads(marker.get_attribute('data-assembly-world-quaternion'))
    page.get_by_label('Тип сопряжения', exact=True).select_option('slider')
    dialog = page.get_by_role('dialog', name='Ползун', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    offset = dialog.get_by_label('Осевое смещение (мм)', exact=True)
    offset.fill('-3')
    dialog.get_by_label('Ограничить осевой ход', exact=True).check()
    minimum = dialog.get_by_label('Минимум (мм)', exact=True)
    maximum = dialog.get_by_label('Максимум (мм)', exact=True)
    minimum.fill('-3')
    maximum.fill('2')
    axis = dialog.get_by_label('Ось ползуна', exact=True)
    axis.select_option('custom')
    custom_y = dialog.get_by_label('Направление Y', exact=True)
    custom_y.fill('3')

    cylinder_mode = dialog.get_by_label('Ось по цилиндрической грани', exact=True)
    planar_mode = dialog.get_by_label('Ось по нормали к грани', exact=True)
    faces = dialog.get_by_label('Цилиндрическая грань ведущего', exact=True)
    pick = dialog.get_by_role('button', name='Выбрать цилиндрическую грань в 3D', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    preview = dialog.locator('[data-slider-preview]')
    reverse = dialog.get_by_role('button', name='Обратить направление', exact=True)
    highlight = page.locator('[data-assembly-face-highlight="leader"]').first

    cylinder_mode.check()
    expect(faces.locator('option[value="0"]')).to_contain_text('Ø4 мм', timeout=120000)
    expect(dialog.get_by_label('Цилиндрическая грань ведомого', exact=True)).to_have_count(0)
    expect(confirm).to_be_disabled()
    expect(preview).to_have_count(0)
    expect(reverse).to_be_disabled()
    faces.select_option('0')
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '0')

    reverse.click()
    expect(reverse).to_have_attribute('aria-pressed', 'true')
    planar_mode.check()
    expect(cylinder_mode).not_to_be_checked()
    expect(reverse).to_have_attribute('aria-pressed', 'false')
    expect(reverse).to_be_disabled()
    planar_faces = dialog.get_by_label('Ведущая грань', exact=True)
    expect(planar_faces).to_have_value('')
    expect(highlight).to_have_count(0)
    expect(confirm).to_be_disabled()
    planar_faces.select_option(index=1, timeout=120000)
    expect(confirm).to_be_enabled()
    cylinder_mode.check()
    expect(planar_mode).not_to_be_checked()
    expect(faces).to_have_value('')
    expect(highlight).to_have_count(0)
    expect(confirm).to_be_disabled()
    cylinder_mode.uncheck()
    expect(axis).to_have_value('custom')
    expect(custom_y).to_have_value('3')
    cylinder_mode.check()
    expect(confirm).to_be_disabled()

    if selection == 'list':
        faces.select_option('0')
    else:
        pick.click()
        expect(dialog).not_to_be_visible()
        click_face(page, canvas, [.75, .7, .8, .65], page.get_by_text(
            'Выбрана грань другого вхождения.', exact=True
        ))
        expect(dialog).not_to_be_visible()
        click_face(page, canvas, [.25, .3, .2, .35], dialog)
        expect(pick).to_be_focused()
        expect(faces).to_have_value('0')

    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '0')
    expect(page.locator('[data-assembly-face-highlight="follower"]')).to_have_count(0)
    expect(preview).to_contain_text('X = 8 мм')
    expect(preview).to_contain_text('Z = -3 мм')
    reverse.click()
    expect(reverse).to_have_attribute('aria-pressed', 'true')
    expect(preview).to_contain_text('Z = 3 мм')
    reverse.click()
    expect(reverse).to_have_attribute('aria-pressed', 'false')
    expect(preview).to_contain_text('Z = -3 мм')
    reverse.click()
    expect(preview).to_contain_text('X = 8 мм')
    expect(preview).to_contain_text('Z = 3 мм')
    expect(offset).to_have_value('-3')
    expect(minimum).to_have_value('-3')
    expect(maximum).to_have_value('2')
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx([4, 0, 0])
    confirm.click()
    expect(dialog).not_to_be_visible()
    expect(highlight).to_have_count(0)

    # The reversed local -Z axis points along world +Y after the leader's 90° X rotation.
    travel_pose = [4, -3, 0]
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx(travel_pose)
    assert json.loads(marker.get_attribute('data-assembly-world-quaternion')) == pytest.approx(initial_orientation)
    filename = 'cylinder-slider.json'
    saved = save_document(page, tmp_path, filename)
    assert saved['schemaVersion'] == 47
    assert saved['exactModel'] == before['exactModel']
    (mate,) = saved['assemblyFixedMates']
    assert (mate['leaderId'], mate['followerId']) == (leader, follower)
    assert mate['sliderAxis'] == pytest.approx([0, 0, -1])
    assert mate['sliderOffset'] == -3
    assert mate['axialLimits'] == [-3, 2]
    assert mate['translation'] == pytest.approx([8, 0, 0], abs=1e-8)
    assert mate['quaternion'] == pytest.approx([0, 0, 0, 1])
    assert set(mate) == {
        'leaderId', 'followerId', 'translation', 'quaternion', 'sliderAxis', 'sliderOffset', 'axialLimits'
    }

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    expect(marker).to_be_attached(timeout=120000)
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx(travel_pose)
    assert json.loads(marker.get_attribute('data-assembly-world-quaternion')) == pytest.approx(initial_orientation)
    reopened = save_document(page, tmp_path, 'cylinder-slider-reopened.json')
    assert reopened['assemblyFixedMates'] == [mate]

    page.get_by_role('button', name='Изменить смещение ползуна', exact=True).click()
    editor = page.get_by_role('dialog', name='Смещение ползуна', exact=True)
    edit_cylinder = editor.get_by_label('Ось по цилиндрической грани', exact=True)
    edit_planar = editor.get_by_label('Ось по нормали к грани', exact=True)
    edit_faces = editor.get_by_label('Цилиндрическая грань ведущего', exact=True)
    edit_pick = editor.get_by_role('button', name='Выбрать цилиндрическую грань в 3D', exact=True)
    edit_confirm = editor.get_by_role('button', name='ОК', exact=True)
    edit_preview = editor.locator('[data-slider-preview]')
    edit_reverse = editor.get_by_role('button', name='Обратить направление', exact=True)
    expect(edit_cylinder).not_to_be_checked()
    expect(edit_preview).to_contain_text('Z = 3 мм')

    edit_cylinder.check()
    expect(edit_faces.locator('option[value="0"]')).to_contain_text('Ø4 мм', timeout=120000)
    edit_faces.select_option('0')
    edit_reverse.click()
    expect(edit_reverse).to_have_attribute('aria-pressed', 'true')
    expect(edit_preview).to_contain_text('Z = 3 мм')
    edit_planar.check()
    expect(edit_cylinder).not_to_be_checked()
    expect(edit_reverse).to_have_attribute('aria-pressed', 'false')
    expect(edit_reverse).to_be_disabled()
    expect(edit_confirm).to_be_disabled()
    expect(highlight).to_have_count(0)
    edit_planar_face = editor.get_by_label('Ведущая грань', exact=True)
    expect(edit_planar_face).to_have_value('')
    edit_planar_face.select_option(index=1, timeout=120000)
    expect(edit_confirm).to_be_enabled()
    expect(highlight).to_have_attribute('data-occurrence-id', leader)

    edit_cylinder.check()
    expect(edit_planar).not_to_be_checked()
    expect(edit_faces).to_have_value('')
    expect(highlight).to_have_count(0)
    expect(edit_confirm).to_be_disabled()
    expect(edit_preview).to_have_count(0)
    edit_cylinder.uncheck()
    expect(editor.get_by_label('Ось ползуна', exact=True)).to_have_value('custom')
    expect(editor.get_by_label('Направление Z', exact=True)).to_have_value('-1')
    expect(edit_preview).to_contain_text('Z = 3 мм')
    edit_cylinder.check()
    if selection == 'list':
        edit_faces.select_option('0')
    else:
        edit_pick.click()
        expect(editor).not_to_be_visible()
        # The follower has travelled along Y. Fitting the taller assembly
        # places the shaft closer to the horizontal center after reopening.
        click_face(page, canvas, [.43, .4, .37, .33, .3, .25], editor)
        expect(edit_pick).to_be_focused()
        expect(edit_faces).to_have_value('0')

    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(highlight).to_have_attribute('data-face-index', '0')
    expect(edit_reverse).to_have_attribute('aria-pressed', 'false')
    expect(edit_preview).to_contain_text('X = 8 мм')
    expect(edit_preview).to_contain_text('Z = -3 мм')
    expect(editor.get_by_label('Осевое смещение (мм)', exact=True)).to_have_value('-3')
    expect(editor.get_by_label('Минимум (мм)', exact=True)).to_have_value('-3')
    expect(editor.get_by_label('Максимум (мм)', exact=True)).to_have_value('2')
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx(travel_pose)
    edit_confirm.click()
    expect(editor).not_to_be_visible()
    expect(highlight).to_have_count(0)
    edited_pose = [4, 3, 0]
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx(edited_pose)
    assert json.loads(marker.get_attribute('data-assembly-world-quaternion')) == pytest.approx(initial_orientation)

    edited = 'cylinder-slider-reselected.json'
    edited_mate = {**mate, 'sliderAxis': [0, 0, 1]}
    edited_document = save_document(page, tmp_path, edited)
    assert edited_document['schemaVersion'] == 47 and edited_document['exactModel'] == before['exactModel']
    assert edited_document['assemblyFixedMates'] == [edited_mate]
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / edited))
    expect(tabs).to_have_count(count + 2, timeout=120000)
    expect(marker).to_be_attached(timeout=120000)
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx(edited_pose)
    assert json.loads(marker.get_attribute('data-assembly-world-quaternion')) == pytest.approx(initial_orientation)
    assert save_document(page, tmp_path, 'cylinder-slider-reselected-reopened.json')['assemblyFixedMates'] == [
        edited_mate
    ]
