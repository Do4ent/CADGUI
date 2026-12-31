"""Drawing and flat-pattern chunks are requested by their own actions."""
import re

from playwright.sync_api import expect

from test_drawing import sheet
from test_kernel import panel, prepare, rows
from test_regression import BASE, browser, page, reload_editor
from test_sheet_metal import apply_sheet, sheet_dialog
from test_workspace_ribbon import context_ribbon, ribbon_action


DRAWING_CHUNK = re.compile(r'/DrawingWorkspace(?:-[\w-]+\.js|\.tsx)(?:\?.*)?$')
SHEET_DXF_CHUNK = re.compile(r'/sheetDxf(?:-[\w-]+\.js|\.ts)(?:\?.*)?$')


def test_drawing_chunk_preserves_queued_sheet_request(page, browser):
    drawing_requests = []
    dxf_requests = []
    page.route(DRAWING_CHUNK, lambda route: drawing_requests.append(route))
    page.route(SHEET_DXF_CHUNK, lambda route: dxf_requests.append(route))
    reload_editor(page)
    expect(page.locator('.multi-view-tools')).to_be_visible()
    assert not drawing_requests
    assert not dxf_requests

    page.keyboard.press('Alt+2')
    add_sheet = ribbon_action(context_ribbon(page, 'Сборка'), 'sheet')
    with page.expect_request(DRAWING_CHUNK):
        add_sheet.press('Enter')
    expect(page.get_by_role('status').filter(has_text='Загрузка чертежа')).to_be_visible()
    expect(sheet(page)).to_have_count(0)
    page.keyboard.press('Alt+2')
    add_sheet.press('Enter')
    expect(page.get_by_role('status').filter(has_text='Загрузка чертежа')).to_be_visible()
    with page.expect_response(DRAWING_CHUNK):
        drawing_requests[0].continue_()

    expect(sheet(page)).to_be_visible()
    options = page.get_by_label('Лист чертежа', exact=True).locator('option')
    expect(options).to_have_text(['Лист 1', 'Лист 2', 'Лист 3'])
    page.keyboard.press('Control+z')
    expect(options).to_have_text(['Лист 1', 'Лист 2'])
    page.keyboard.press('Control+z')
    expect(options).to_have_text(['Лист 1'])
    assert not dxf_requests

    restored = browser.new_context(storage_state=page.context.storage_state())
    try:
        restored_page = restored.new_page()
        restored_page.goto(BASE, wait_until='domcontentloaded')
        expect(sheet(restored_page)).to_be_visible()
    finally:
        restored.close()


def test_drawing_chunk_failure_leaves_model_navigation_available(page):
    page.route(DRAWING_CHUNK, lambda route: route.abort())
    page.keyboard.press('Alt+4')
    expect(page.get_by_role('alert').filter(has_text='Не удалось загрузить чертёж')).to_be_visible()
    page.keyboard.press('Alt+1')
    expect(page.locator('.multi-view-tools')).to_be_visible()


def test_sheet_dxf_chunk_ignores_export_for_previous_selection(page):
    requests = []
    downloads = []
    page.route(SHEET_DXF_CHUNK, lambda route: requests.append(route))
    page.on('download', lambda download: downloads.append(download))
    prepare(page)
    apply_sheet(sheet_dialog(page))
    export = panel(page).get_by_role('button', name='Развёртка DXF', exact=True)
    expect(export).to_be_enabled()
    assert not requests

    with page.expect_request(SHEET_DXF_CHUNK):
        export.press('Enter')
    loading = panel(page).get_by_role('status').filter(has_text='Подготовка развёртки DXF')
    expect(loading).to_be_visible()
    expect(export).to_be_disabled()
    page.get_by_role('treeitem', name='Корпус редуктора').click()
    expect(loading).to_have_count(0)
    with page.expect_response(SHEET_DXF_CHUNK):
        requests[0].continue_()
    assert not downloads

    rows(page).first.get_by_role('button').click()
    with page.expect_download() as download:
        export.press('Enter')
    assert download.value.suggested_filename == 'flat-pattern.dxf'
    assert 'LWPOLYLINE' in download.value.path().read_text()
    assert downloads == [download.value]
    assert len(requests) == 1
