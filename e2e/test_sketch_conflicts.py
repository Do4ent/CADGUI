"""Nonlinear witnesses in a rejected sketch must preserve the linked extrusion."""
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
