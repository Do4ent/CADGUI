#!/usr/bin/env python3
"""Compare DrawingWorkspace loading on two running Vite production previews.

Install Python Playwright and its Chromium, then run this script. CHROMIUM_PATH
can select a system Chromium. Each sample opens Assembly in a fresh context.
The drawing command follows a 600 ms dwell on the drawing tab or a 600 ms wait
with the pointer parked away from it. The controls observe Assembly for the same
time, with or without a brief pass over the tab at the start of the window.

An in-page capture listener timestamps trusted click/Alt+4 input. A
MutationObserver timestamps the drawing sheet SVG's insertion (DOM readiness).
Chromium network timestamps distinguish DrawingWorkspace chunk requests already
started when input arrived from all such requests through sheet insertion or
the control window. No requests are intercepted. Timings are host-dependent
observations.
"""

import argparse
import json
import os
import re
from statistics import median

from playwright.sync_api import sync_playwright


DWELL_MS = 600
TIMEOUT_MS = 10_000
CHUNK = re.compile(r"/DrawingWorkspace(?:-[\w-]+\.js|\.tsx)(?:\?.*)?$")
SHEET = 'svg[data-drawing-sheet="true"]'
SCENARIOS = ("hover-click", "direct-shortcut", "assembly-only", "pointer-pass")

OBSERVE_SHEET = """
({button, selector, useClick}) => {
  const result = window.drawingBenchmark = {command: null, sheet: null};
  const eventType = useClick ? "click" : "keydown";
  function onCommand(event) {
    if (!event.isTrusted) return;
    if (useClick ? !button.contains(event.target) : !(event.altKey && event.key === "4")) return;
    result.command = performance.now();
    window.removeEventListener(eventType, onCommand, true);
  }
  window.addEventListener(eventType, onCommand, true);
  const observer = new MutationObserver(() => {
    if (result.command !== null && document.querySelector(selector)) {
      result.sheet = performance.now();
      observer.disconnect();
    }
  });
  observer.observe(document.documentElement, {subtree: true, childList: true});
}
"""


def sample(browser, url, scenario):
    with browser.new_context(viewport={"width": 1440, "height": 900}) as context:
        page = context.new_page()
        page.set_default_timeout(TIMEOUT_MS)
        cdp = context.new_cdp_session(page)
        requests = []
        cdp.on(
            "Network.requestWillBeSent",
            lambda event: requests.append(event["wallTime"] * 1000)
            if CHUNK.search(event["request"]["url"])
            else None,
        )
        cdp.send("Network.enable")
        page.goto(url, wait_until="domcontentloaded")
        nav = page.get_by_role("navigation", name="Рабочие среды")
        drawing = nav.get_by_role("button", name="Чертёж", exact=True)
        page.locator(".multi-view-tools").wait_for()
        page.keyboard.press("Alt+2")
        assembly = nav.get_by_role("button", name="Сборка", exact=True)
        assembly.and_(nav.locator("button.active")).wait_for()

        parked = (1, 1)
        page.mouse.move(*parked)
        origin = page.evaluate("performance.timeOrigin")
        use_click = scenario == "hover-click"
        measure_sheet = use_click or scenario == "direct-shortcut"
        if measure_sheet:
            page.evaluate(
                OBSERVE_SHEET,
                {"button": drawing.element_handle(), "selector": SHEET, "useClick": use_click},
            )
        if scenario in ("hover-click", "pointer-pass"):
            rect = drawing.bounding_box()
            if rect is None:
                raise RuntimeError("The drawing workspace button is absent")
            page.mouse.move(rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2)
        if scenario == "pointer-pass":
            page.mouse.move(*parked)

        page.wait_for_timeout(DWELL_MS)

        if not measure_sheet:
            if page.locator(SHEET).count():
                raise RuntimeError(f"The sheet opened during the {scenario} control")
            return {"command_to_svg_ms": None, "requests_before_command": None,
                    "requests_total": len(requests)}

        if use_click:
            page.mouse.down()
            page.mouse.up()
        else:
            page.keyboard.press("Alt+4")
        timing = page.wait_for_function(
            "() => window.drawingBenchmark.sheet === null ? null : window.drawingBenchmark"
        ).json_value()
        return {
            "command_to_svg_ms": round(timing["sheet"] - timing["command"], 2),
            "requests_before_command": sum(time < origin + timing["command"] for time in requests),
            "requests_total": sum(time <= origin + timing["sheet"] for time in requests),
        }


def summarize(samples):
    times = [entry["command_to_svg_ms"] for entry in samples
             if entry["command_to_svg_ms"] is not None]
    return {
        "median_command_to_svg_ms": round(median(times), 2) if times else None,
        "requests_before_command": [entry["requests_before_command"] for entry in samples],
        "requests_total": [entry["requests_total"] for entry in samples],
        "samples": samples,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--baseline", default="http://127.0.0.1:4498")
    parser.add_argument("--candidate", default="http://127.0.0.1:4499")
    parser.add_argument("--runs", type=int, default=5, help="samples per build and scenario")
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("--runs must be positive")

    urls = {"baseline": args.baseline, "candidate": args.candidate}
    executable = os.getenv("CHROMIUM_PATH")
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=executable, args=["--no-sandbox", "--disable-dev-shm-usage"]
        )
        results = {}
        for index, scenario in enumerate(SCENARIOS):
            samples = {build: [] for build in urls}
            for run in range(args.runs):
                order = list(urls)
                if (index + run) % 2:
                    order.reverse()
                for build in order:
                    samples[build].append(sample(browser, urls[build], scenario))
            results[scenario] = {build: summarize(entries) for build, entries in samples.items()}
        browser.close()
    print(json.dumps({"urls": urls, "dwell_ms": DWELL_MS, "results": results}, indent=2))


if __name__ == "__main__":
    main()
