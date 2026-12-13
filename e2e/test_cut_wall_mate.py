"""A planar mate and named pocket edges follow a rectangular cutter edit."""

import re
from hashlib import sha256

import pytest
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_assembly_mates import assert_world_pose
from test_cut_mate import assert_cut_face_trace
from test_cuts import cut_dialog
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page
from test_sketch import create_sketch, edit_width, extrude, inspect, sketch_rows, start_sketch


def inspect_wall_floor_edge(page, cut_id, wall_index):
    wall_label = re.compile(r'(?=.*Стенка вырезания)(?=.*p2 → p3)')
    assert_cut_face_trace(page, cut_id, wall_label, wall_index)
    trace = page.get_by_role('region', name='Цепочка связей', exact=True)
    source = trace.get_by_role('combobox', name='Исходный элемент вырезания', exact=True)
    status = trace.get_by_role('status')
    target_label = re.compile(r'Рёбра результата: №(\d+)\.')
    edges = {}
    for support_label in ('Дно вырезания', 'Конечная грань'):
        edge = source.locator('option[value^="edge:"]').filter(
            has_text=support_label,
        ).filter(has_text=wall_label)
        expect(edge).to_have_count(1)
        key = edge.get_attribute('value')
        source.select_option(value=key)
        expect(status).to_contain_text(target_label)
        edges[support_label] = key, int(target_label.search(status.inner_text()).group(1))

    floor_key, floor_index = edges['Дно вырезания']
    opening_key, opening_index = edges['Конечная грань']
    assert floor_key != opening_key
    assert floor_index != opening_index
    return edges


def test_cut_wall_mate_follows_cutter_width_and_survives_undo_and_reopen(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=10)
    extrude(page, depth=4)
    base = save_document(page, tmp_path, 'cut-wall-base.json')
    extrusion, = base['sketchModel']['extrusions']

    profile = start_sketch(page, width=2, height=2)
    profile.get_by_label('Название эскиза', exact=True).fill('Профиль вырезания')
    profile.get_by_label('Начало X', exact=True).fill('3')
    profile.get_by_label('Начало Y', exact=True).fill('3')
    profile.get_by_role('button', name='ОК', exact=True).click()
    expect(profile).not_to_be_visible(timeout=120000)
    expect(sketch_rows(page)).to_have_count(2)

    cut_editor = cut_dialog(page, extrusion['bodyId'], depth=2)
    cut_editor.get_by_label('Опора вырезания', exact=True).select_option('end-cap')
    cut_editor.get_by_role('button', name='ОК', exact=True).click()
    expect(cut_editor).not_to_be_visible(timeout=120000)
    cut_document = save_document(page, tmp_path, 'cut-wall-source.json')
    cut, = cut_document['sketchModel']['cuts']
    cutter, = (
        sketch for sketch in cut_document['sketchModel']['sketches']
        if sketch['id'] != extrusion['sketchId']
    )
    assert cut['sketchId'] == cutter['id']
    assert cut['targetCap'] == {'featureId': extrusion['id'], 'role': 'end-cap'}
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(392, rel=1e-7)

    # The follower's +X face is at local X=0, so its X translation equals the wall's X.
    create_box(page, size=(2, 2, 2), origin=(-2, 0, 0))
    with_box = save_document(page, tmp_path, 'cut-wall-sources.json')
    support, = (
        body['id'] for body in with_box['exactModel']['bodies']
        if body['id'] not in {extrusion['bodyId'], cut['bodyId']}
    )
    assembly_button = page.get_by_role('button', name='Сборка', exact=True)
    model_button = page.get_by_role('button', name='Модель', exact=True)
    assembly_button.click()
    add_occurrence(page, cut['bodyId'], 'Плита с вырезом', [0, 0, 0], [0, 0, 0])
    add_occurrence(page, support, 'Опора', [0, 3, 2], [0, 0, 0])
    occurrences = save_document(page, tmp_path, 'cut-wall-occurrences.json')['assemblyInstances']
    leader, follower = (item['id'] for item in occurrences)

    assembly = page.get_by_role('region', name='Вхождения деталей', exact=True)
    assembly.get_by_role('button', name='Создать сопряжение', exact=True).click()
    dialog = page.get_by_role('dialog', name='Фиксированное сопряжение', exact=True)
    dialog.get_by_label('Тип сопряжения', exact=True).select_option('planar')
    dialog = page.get_by_role('dialog', name='Совмещение плоских граней', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    leader_face = dialog.get_by_label('Ведущая грань', exact=True)
    right_wall = leader_face.locator('option').filter(
        has_text='n(-1.000, 0.000, 0.000)',
    ).filter(has_text='p(5.000,')
    expect(right_wall).to_have_count(1, timeout=120000)
    wall_index = int(right_wall.get_attribute('value'))
    leader_face.select_option(str(wall_index))
    follower_face = dialog.get_by_label('Ведомая грань', exact=True)
    contact = follower_face.locator('option').filter(has_text='n(1.000, 0.000, 0.000)')
    expect(contact).to_have_count(1, timeout=120000)
    follower_face.select_option(value=contact.get_attribute('value'))
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)
    assert_world_pose(page, follower, [5, 3, 2], 0)
    before = save_document(page, tmp_path, 'cut-wall-before.json')
    original_mate, = before['assemblyFixedMates']
    assert original_mate['leaderFace']['faceIndex'] == wall_index

    model_button.click()
    original_edges = inspect_wall_floor_edge(page, cut['id'], wall_index)
    edit_width(page, cutter['id'], 4)

    rebuilt_filename = 'cut-wall-rebuilt.json'
    after = save_document(page, tmp_path, rebuilt_filename)
    rebuilt_mate, = after['assemblyFixedMates']
    rebuilt_body = next(body for body in after['exactModel']['bodies'] if body['id'] == cut['bodyId'])
    rebuilt_face = rebuilt_mate['leaderFace']
    assert after['sketchModel']['extrusions'] == [extrusion]
    assert after['sketchModel']['cuts'] == [cut]
    assert (rebuilt_mate['leaderId'], rebuilt_mate['followerId']) == (leader, follower)
    assert rebuilt_face['sourceBodyId'] == cut['bodyId']
    assert rebuilt_face['occurrenceId'] == leader
    assert rebuilt_face['snapshotDigest'] == sha256(rebuilt_body['brep'].encode()).hexdigest()
    assert rebuilt_face['snapshotDigest'] != original_mate['leaderFace']['snapshotDigest']
    assert rebuilt_mate['followerFace'] == original_mate['followerFace']
    assert rebuilt_mate['translation'] == pytest.approx([7, 3, 2])
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(384, rel=1e-7)
    assembly_button.click()
    assert_world_pose(page, follower, [7, 3, 2], 0)
    model_button.click()
    rebuilt_edges = inspect_wall_floor_edge(page, cut['id'], rebuilt_face['faceIndex'])
    for support_label, (original_key, _) in original_edges.items():
        assert rebuilt_edges[support_label][0] == original_key

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    undone = save_document(page, tmp_path, 'cut-wall-undone.json')
    for key in ('sketchModel', 'exactModel', 'assemblyFixedMates', 'assemblyInstances'):
        assert undone[key] == before[key]
    assembly_button.click()
    assert_world_pose(page, follower, [5, 3, 2], 0)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(
        str(tmp_path / rebuilt_filename),
    )
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert_world_pose(page, follower, [7, 3, 2], 0)
    reopened = save_document(page, tmp_path, 'cut-wall-reopened.json')
    assert reopened['assemblyFixedMates'] == [rebuilt_mate]
    model_button.click()
    assert inspect_wall_floor_edge(page, cut['id'], rebuilt_face['faceIndex']) == rebuilt_edges
