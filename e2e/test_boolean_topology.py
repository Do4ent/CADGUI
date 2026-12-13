"""Inspect real OCCT topology lineage for a source-linked subtraction."""
import re

from playwright.sync_api import expect

from test_body_booleans import boolean
from test_drawing import save_document
from test_kernel import create_box, prepare, rows
from test_regression import browser, page


def expect_subtraction_trace(page, feature_id):
    tree = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    row = tree.locator(f'[data-history-id="body-boolean:{feature_id}"]')
    row.click()
    expect(row).to_have_attribute('aria-selected', 'true')

    trace = page.get_by_role('region', name='Связи граней и рёбер', exact=True)
    trace.get_by_role('button', name='Проверить связи', exact=True).click()
    source = trace.get_by_role('combobox', name='Исходная грань или ребро', exact=True)
    status = trace.get_by_role('status')
    expect(source).to_be_enabled(timeout=120000)

    # The through slab divides some boundary faces and longitudinal edges of
    # the original box into two pieces. Indices are local to the current BRep.
    for kind, targets in [('face', 'Грани'), ('edge', 'Рёбра')]:
        option = source.locator(f'option[value^="a:{kind}:"]').filter(has_text='Разделено').first
        expect(option).to_be_attached(timeout=120000)
        source.select_option(value=option.get_attribute('value'))
        expect(status).to_contain_text('Разделено')
        target_pair = re.compile(rf'{targets} результата: №(\d+), №(\d+)\.')
        expect(status).to_contain_text(target_pair)
        first, second = target_pair.search(status.inner_text()).groups()
        assert first != second

    # At least one tool face lies wholly outside the target box.
    deleted = source.locator('option[value^="b:face:"]').filter(has_text='Удалено').first
    expect(deleted).to_be_attached()
    source.select_option(value=deleted.get_attribute('value'))
    expect(status).to_contain_text('Удалено')
    expect(status).to_contain_text('Связанные элементы результата отсутствуют.')


def test_through_slab_splits_faces_and_edges_and_can_be_inspected_after_native_reopen(page, tmp_path):
    prepare(page)
    create_box(page, size=(10, 10, 10))
    operand_a = rows(page).first.get_attribute('data-exact-body-row')
    create_box(page, size=(2, 12, 12), origin=(4, -1, -1))
    ids = rows(page).evaluate_all('(rows) => rows.map(row => row.dataset.exactBodyRow)')
    operand_b, = set(ids) - {operand_a}
    feature = boolean(page, tmp_path, 'cut', operand_a, operand_b)

    native_name = 'topology-before.json'
    before = save_document(page, tmp_path, native_name)
    expect_subtraction_trace(page, feature['id'])
    assert save_document(page, tmp_path, 'topology-after.json') == before

    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / native_name))
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    expect(tabs).to_have_count(2, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    expect_subtraction_trace(page, feature['id'])
    reopened = save_document(page, tmp_path, 'topology-reopened.json')
    assert reopened['sketchModel'] == before['sketchModel']
