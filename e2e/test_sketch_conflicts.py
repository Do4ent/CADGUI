"""Sketch diagnostics and transactional rejection of nonlinear conflicts."""
import re

import pytest
from playwright.sync_api import expect
from test_regression import browser, page
from test_drawing import save_document
from test_kernel import prepare
from test_sketch import create_sketch, extrude, select_sketch, panel


def add_constraint(dialog, kind, points, value=None):
    dialog.get_by_label('Тип ограничения', exact=True).select_option(kind)
    labels = ['Первая точка', 'Вторая точка', 'Третья точка', 'Четвёртая точка']
    for label, point in zip(labels, points):
        dialog.get_by_label(label, exact=True).select_option(f'p{point}')
    if value is not None:
        dialog.get_by_label('Значение ограничения', exact=True).fill(str(value))
    dialog.get_by_role('button', name='Добавить ограничение', exact=True).click()


@pytest.mark.parametrize('kind', ['distance', 'equal-length', 'triangle', 'angle'])
def test_nonlinear_conflict_evidence_and_cancel(page, tmp_path, kind):
    prepare(page)
    sketch_id = create_sketch(page)
    extrude(page)
    before = save_document(page, tmp_path, 'before.json')
    select_sketch(page, sketch_id)
    panel(page).get_by_role('button', name='Редактировать эскиз', exact=True).click()
    dialog = page.get_by_role('dialog', name='Редактор эскиза', exact=True)
    if kind == 'angle':
        add_constraint(dialog, 'angle', (1, 2, 2, 3), 90)
        add_constraint(dialog, 'angle', (2, 3, 3, 4), 90)
    if kind in ('equal-length', 'triangle'):
        add_constraint(dialog, 'distance', (1, 2), 2)
        add_constraint(dialog, 'distance', (2, 3), 3)
    current = dialog.locator('[data-sketch-constraint-id]')
    expect(dialog.locator('[data-sketch-editor-valid]')).to_have_attribute('data-sketch-editor-valid', 'true')
    count = current.count()
    if kind == 'distance':
        add_constraint(dialog, kind, (2, 1), 1)
        expected = ['width', 'c1']
    elif kind == 'triangle':
        add_constraint(dialog, 'distance', (1, 3), 6)
        expected = ['c1', 'c2', 'c3']
    elif kind == 'equal-length':
        add_constraint(dialog, kind, (1, 2, 2, 3))
        expected = ['c1', 'c2', 'c3']
    else:
        add_constraint(dialog, kind, (3, 4, 1, 2), 0)
        expected = ['c1', 'c2', 'c3']
    evidence = dialog.locator('[data-conflicting-id]')
    expect(evidence).to_have_count(len(expected))
    marked = dialog.locator('[data-sketch-conflict-row]')
    expect(marked).to_have_count(len(expected) - 1)
    assert evidence.evaluate_all('(rows) => rows.map(row => row.dataset.conflictingId)') == expected
    if kind == 'equal-length':
        expect(evidence.last).to_contain_text('p1 → p2, p2 → p3')
    expect(current).to_have_count(count)
    dialog.get_by_role('button', name='Отменить неудачное изменение', exact=True).click()
    expect(evidence).to_have_count(0)
    expect(marked).to_have_count(0)
    expect(current).to_have_count(count)
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    assert save_document(page, tmp_path, 'after.json') == before


def test_solver_diagnostics_for_incompatible_triangle_angle(page, tmp_path):
    prepare(page)
    sketch_id = create_sketch(page)
    extrude(page)
    before = save_document(page, tmp_path, 'before-diagnostics.json')
    select_sketch(page, sketch_id)
    panel(page).get_by_role('button', name='Редактировать эскиз', exact=True).click()
    dialog = page.get_by_role('dialog', name='Редактор эскиза', exact=True)
    current = dialog.locator('[data-sketch-constraint-id]')
    remove = dialog.get_by_role('button', name=re.compile(r'^Удалить ограничение '))
    for _ in range(remove.count()):
        remove.first.click()
    expect(current).to_have_count(0)

    add_constraint(dialog, 'distance', (1, 2), 2)
    add_constraint(dialog, 'distance', (2, 3), 3)
    add_constraint(dialog, 'distance', (1, 3), 13 ** 0.5)
    expect(current).to_have_count(3)

    find_conflicts = dialog.get_by_role('button', name='Найти конфликтующие ограничения', exact=True)
    show_dof = dialog.get_by_role('button', name='Показать степени свободы', exact=True)
    highlight = dialog.get_by_role('button', name='Выделить зависимые элементы', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    dof = dialog.locator('[data-sketch-dof]')
    diagnosis = dialog.locator('[data-sketch-diagnosis]')
    suspects = dialog.locator('[data-sketch-suspect=true]')
    expect(find_conflicts).to_be_disabled()
    expect(diagnosis).to_have_count(0)
    expect(dof).to_have_count(0)
    show_dof.click()
    expect(dof).to_have_attribute('data-sketch-dof', '5')
    expect(dialog.locator('[data-sketch-point-dof]')).to_have_attribute('data-sketch-point-dof', '2')
    show_dof.click()
    expect(dof).to_have_count(0)

    points = dialog.locator('circle[data-sketch-point-id]')
    dependent_points = points.and_(dialog.locator('[data-sketch-dependent=true]'))
    dependent_constraints = dialog.locator('li[data-sketch-constraint-id][data-sketch-dependent=true]')
    point_table = dialog.get_by_role('table', name='Координаты точек', exact=True)
    point_table.get_by_role('button', name='p1', exact=True).click()
    highlight.click()
    expect(dependent_points).to_have_count(3)
    assert dependent_points.evaluate_all('(nodes) => nodes.map(node => node.dataset.sketchPointId)') == ['p1', 'p2', 'p3']
    expect(dependent_constraints).to_have_count(3)
    point_table.get_by_role('button', name='p4', exact=True).click()
    expect(dependent_points).to_have_attribute('data-sketch-point-id', 'p4')
    expect(dependent_constraints).to_have_count(0)
    highlight.click()
    expect(dependent_points).to_have_count(0)
    expect(dependent_constraints).to_have_count(0)

    coordinates = points.evaluate_all(
        '(nodes) => nodes.map(node => [node.dataset.sketchPointX, node.dataset.sketchPointY])'
    )
    add_constraint(dialog, 'angle', (1, 2, 2, 3), 60)
    expect(dialog.locator('[data-sketch-draft-status]')).to_have_attribute('data-sketch-draft-status', 'rejected')
    expect(confirm).to_be_disabled()
    expect(find_conflicts).to_be_enabled()
    expect(diagnosis).to_have_count(0)
    find_conflicts.click()
    expect(diagnosis).to_be_visible()
    expect(suspects).to_have_count(4)
    assert set(suspects.evaluate_all('(nodes) => nodes.map(node => node.dataset.sketchSuspectId)')) == {
        'c1', 'c2', 'c3', 'c4',
    }
    expect(current).to_have_count(3)
    assert points.evaluate_all(
        '(nodes) => nodes.map(node => [node.dataset.sketchPointX, node.dataset.sketchPointY])'
    ) == coordinates

    dialog.get_by_role('button', name='Отменить неудачное изменение', exact=True).click()
    expect(diagnosis).to_have_count(0)
    expect(suspects).to_have_count(0)
    add_constraint(dialog, 'angle', (1, 2, 2, 3), 90)
    expect(current).to_have_count(4)
    expect(confirm).to_be_enabled()
    expect(find_conflicts).to_be_disabled()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    assert save_document(page, tmp_path, 'after-diagnostics.json') == before
