"""Trace named extrusion elements through two OCCT subtractions."""
import re

from playwright.sync_api import expect

from test_body_booleans import boolean
from test_drawing import save_document
from test_kernel import create_box, prepare, rows
from test_regression import browser, page
from test_sketch import create_sketch, extrude


def body_ids(page):
    return set(rows(page).evaluate_all('(rows) => rows.map(row => row.dataset.exactBodyRow)'))


def inspect_chain(page, feature_id, extrusion_id):
    tree = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    row = tree.locator(f'[data-history-id="body-boolean:{feature_id}"]')
    row.click()
    expect(row).to_have_attribute('aria-selected', 'true')

    trace = page.get_by_role('region', name='Цепочка связей', exact=True)
    trace.get_by_role('button', name='Проверить цепочку', exact=True).click()
    source = trace.get_by_role('combobox', name='Элемент исходного выдавливания', exact=True)
    expect(source).to_be_enabled(timeout=120000)
    status = trace.get_by_role('status')

    face = source.locator('option[value^="face:"]').filter(has_text='p1 → p2')
    edge = source.locator('option[value^="edge:"]').filter(
        has_text='p1 → p2',
    ).filter(has_text='Начальная грань')

    def check_split(option, target_label):
        expect(option).to_have_count(1)
        key = option.get_attribute('value')
        assert extrusion_id in key
        source.select_option(value=key)

        expect(status).to_contain_text('Шагов: 2.')
        expect(status).to_contain_text('Разделено')
        targets = re.compile(rf'{target_label} результата: №(\d+), №(\d+), №(\d+)\.')
        expect(status).to_contain_text(targets)
        assert len(set(targets.search(status.inner_text()).groups())) == 3
        return key

    return check_split(face, 'Грани'), check_split(edge, 'Рёбра')


def test_named_face_and_edge_split_into_three_through_two_subtractions_after_native_reopen(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=10, plane='XY')
    extrude(page, depth=10)
    original = save_document(page, tmp_path, 'chain-extrusion.json')
    extrusion = original['sketchModel']['extrusions'][0]

    target_id = extrusion['bodyId']
    for x in (2, 6):
        before = body_ids(page)
        create_box(page, size=(1, 12, 12), origin=(x, -1, -1))
        slab_id, = body_ids(page) - before
        feature = boolean(page, tmp_path, 'cut', target_id, slab_id)
        target_id = feature['bodyId']

    native_name = 'boolean-chain.json'
    save_document(page, tmp_path, native_name)
    keys = inspect_chain(page, feature['id'], extrusion['id'])

    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / native_name))
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    expect(tabs).to_have_count(2, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert inspect_chain(page, feature['id'], extrusion['id']) == keys
