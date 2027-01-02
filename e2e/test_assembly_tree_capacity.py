"""Exercise assembly capacity and viewport framing with one shared exact body."""

import base64
import json
import time

from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page


def assert_array_framed(canvas, stage):
    deadline = time.monotonic() + 10
    while True:
        screenshot = base64.b64encode(canvas.screenshot()).decode('ascii')
        frame = canvas.page.evaluate(
            """async png => {
                const image = new Image();
                image.src = 'data:image/png;base64,' + png;
                await image.decode();
                const {width, height} = image;
                const buffer = document.createElement('canvas');
                buffer.width = width;
                buffer.height = height;
                const ctx = buffer.getContext('2d');
                ctx.drawImage(image, 0, 0);
                const pixels = ctx.getImageData(0, 0, width, height).data;
                const mask = new Uint8Array(width * height);
                let left = width, right = -1, top = height, bottom = -1;
                for (let i = 0; i < mask.length; i++) {
                    const [r, g, b] = [pixels[4*i], pixels[4*i+1], pixels[4*i+2]];
                    if (r <= g + 40 || b <= g + 40) continue;
                    mask[i] = 1;
                    const x = i % width, y = Math.floor(i / width);
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                }
                const areas = [];
                for (let i = 0; i < mask.length; i++) {
                    if (!mask[i]) continue;
                    const component = [i];
                    mask[i] = 0;
                    for (let j = 0; j < component.length; j++) {
                        const pixel = component[j], x = pixel % width;
                        for (const neighbor of [
                            x > 0 ? pixel - 1 : -1,
                            x < width - 1 ? pixel + 1 : -1,
                            pixel - width,
                            pixel + width,
                        ]) {
                            if (!mask[neighbor]) continue;
                            mask[neighbor] = 0;
                            component.push(neighbor);
                        }
                    }
                    areas.push(component.length);
                }
                return {width, height, left, right, top, bottom, areas};
            }""",
            screenshot,
        )
        width, height = frame['width'], frame['height']
        left, right, top, bottom = (frame[edge] for edge in ('left', 'right', 'top', 'bottom'))
        areas = frame['areas']
        # All copies have the same projected area in an orthographic view.
        if (len(areas) == 100 and min(areas) >= max(areas) * 0.75
                and width * 0.03 <= left < right <= width * 0.97
                and height * 0.03 <= top < bottom <= height * 0.97
                and right - left >= min(width, height) * 0.33 and bottom - top >= height * 0.40):
            return
        if time.monotonic() >= deadline:
            raise AssertionError(f'{stage} did not frame all 100 rendered occurrences: {frame}')


def test_full_capacity_tree_search_and_round_trip(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page, size=(6, 6, 6))
    doc = save_document(page, tmp_path, 'source.json')
    body = doc['exactModel']['bodies'][0]
    body.update(color='#ff00ff', visible=False)
    source = body['id']
    groups = [
        dict(id=f'group-{i}', name=f'Узел {i}',
             position=[420 + i % 10 * 20, 260 + i // 10 * 20, -310], rotation=[0, 0, 0])
        for i in range(100)
    ]
    parts = [
        dict(id=f'part-{i}', parentId=g['id'], sourceBodyId=source, name=f'Втулка {i}',
             designation=f'ДЕТ-{i:03}', position=[0, 0, 0], rotation=[0, 0, 0])
        for i, g in enumerate(groups)
    ]
    doc.update(schemaVersion=60, assemblyGroups=groups, assemblyInstances=parts)
    fixture = tmp_path / 'capacity.json'
    fixture.write_text(json.dumps(doc), encoding='utf-8')
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(fixture))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    page.get_by_role('button', name='Сборка', exact=True).click()
    tree = page.get_by_role('tree', name='Компоненты модели')
    rows = tree.locator('[data-occurrence-id]')
    expect(rows).to_have_count(100, timeout=120000)
    expect(tree.locator('[data-group-id]')).to_have_count(100)
    view = page.locator('.view-wrap')
    expect(view.locator('.filetab')).to_contain_text('Изометрия')
    canvas = view.locator('.viewport canvas').first
    meshes = view.locator('[data-assembly-instance][data-occurrence-visible="true"]')
    expect(meshes).to_have_count(100, timeout=120000)
    assert_array_framed(canvas, 'Initial isometric view')
    view.get_by_title('Вписать модель', exact=True).click()
    expect(meshes).to_have_count(100, timeout=120000)
    assert_array_framed(canvas, 'Fit model')
    # The global shortcut must reach the active viewport, even after orbit zoom.
    canvas.hover()
    page.mouse.wheel(0, -1800)
    page.evaluate('document.activeElement?.blur()')
    previous = canvas.element_handle()
    page.keyboard.press('f')
    page.wait_for_function('element => !element.isConnected', arg=previous)
    expect(meshes).to_have_count(100, timeout=120000)
    assert_array_framed(canvas, 'Fit shortcut')

    actions = page.get_by_role('group', name='Управление группами дерева сборки')
    actions.get_by_role('button', name='Свернуть всё').click()
    expect(rows).to_have_count(0)
    search = page.get_by_placeholder('Фильтр компонентов')
    search.fill('дет-099')
    expect(rows).to_have_count(1)
    expect(rows).to_have_attribute('data-occurrence-id', 'part-99')
    expect(tree.locator('[data-group-id]')).to_have_attribute('data-group-id', 'group-99')
    search.clear()
    expect(rows).to_have_count(0)
    actions.get_by_role('button', name='Развернуть всё').click()
    expect(rows).to_have_count(100)
    saved = save_document(page, tmp_path, 'capacity-saved.json')
    assert saved['assemblyGroups'] == groups
    assert saved['assemblyInstances'] == parts


def test_thousand_shared_occurrences_import_search_and_save(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page, size=(6, 6, 6))
    doc = save_document(page, tmp_path, 'shared-source.json')
    body = doc['exactModel']['bodies'][0]
    body['visible'] = False
    groups = [
        dict(id=f'array-{i}', name=f'Секция {i}',
             position=[i % 5 * 120, i // 5 * 120, 0], rotation=[0, 0, 0])
        for i in range(10)
    ]
    parts = [
        dict(id=f'copy-{i:04}', parentId=groups[i // 100]['id'],
             sourceBodyId=body['id'], name=f'Пластина {i}', designation=f'ПЛ-{i:04}',
             position=[i % 10 * 12, i // 10 % 10 * 12, 0], rotation=[0, 0, 0])
        for i in range(1000)
    ]
    doc.update(schemaVersion=60, assemblyGroups=groups, assemblyInstances=parts)
    fixture = tmp_path / 'shared-array.json'
    fixture.write_text(json.dumps(doc), encoding='utf-8')

    page.get_by_role('button', name='Сборка', exact=True).click()
    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    add_occurrence = panel.get_by_role('button', name='Добавить вхождение', exact=True)
    expect(add_occurrence).to_be_enabled()
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    heap_before = page.evaluate('performance.memory?.usedJSHeapSize ?? null')
    start = time.monotonic()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(fixture))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    tree = page.get_by_role('tree', name='Компоненты модели')
    rows = tree.locator('[data-occurrence-id]')
    expect(rows).to_have_count(1000, timeout=120000)
    meshes = page.locator('.view-wrap').locator('[data-assembly-instance][data-occurrence-visible="true"]')
    expect(meshes).to_have_count(1000, timeout=120000)
    expect(meshes.and_(page.locator('[data-assembly-instance="copy-0999"]'))).to_be_attached()
    load_ms = (time.monotonic() - start) * 1000
    heap_after = page.evaluate('performance.memory?.usedJSHeapSize ?? null')
    print(f'1000 assembly occurrences import to ready: {load_ms:.0f} ms')
    if heap_before is not None and heap_after is not None:
        print(f'Browser JS heap before and after import: {heap_before:,} and {heap_after:,} bytes')

    # Verify a real GPU draw, independently of the DOM occurrence markers.
    canvas = page.locator('.view-wrap .viewport canvas').first
    counts = canvas.evaluate("""async canvas => {
        const gl = canvas.getContext('webgl2');
        const draw = gl.drawElementsInstanced;
        const counts = [];
        gl.drawElementsInstanced = function(...args) {
            counts.push(args[4]);
            return draw.apply(this, args);
        };
        try {
            const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
            await frame();
            counts.length = 0;
            await frame();
            return counts;
        } finally {
            gl.drawElementsInstanced = draw;
        }
    }""")
    assert counts.count(1000) == 1, counts
    expect(add_occurrence).to_be_disabled()
    search = page.get_by_placeholder('Фильтр компонентов')
    search.fill('пл-0999')
    expect(rows).to_have_count(1)
    expect(rows).to_have_attribute('data-occurrence-id', 'copy-0999')
    expect(tree.locator('[data-group-id]')).to_have_attribute('data-group-id', 'array-9')
    search.clear()
    expect(rows).to_have_count(1000)

    saved = save_document(page, tmp_path, 'shared-array-saved.json')
    assert saved['schemaVersion'] == doc['schemaVersion']
    assert saved['assemblyGroups'] == groups
    assert saved['assemblyInstances'] == parts
    assert saved['exactModel']['bodies'] == [body]
