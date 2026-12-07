"""Local Chromium smoke and regression checks. Requires Python Playwright and Chromium."""
from playwright.sync_api import sync_playwright, expect
import os, sys, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root/'dist')))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 ctx=browser.new_context(viewport={'width':1440,'height':1000},reduced_motion='reduce')
 page=ctx.new_page(); errors=[];page.on('pageerror',lambda err:errors.append(str(err)))
 page.goto(url);expect(page.locator('#session-count')).to_have_text('60');expect(page.locator('#conflict-count')).to_have_text('0')
 print('PASS baseline and real timetable')
 if os.getenv('SCREENSHOT_DIR'):page.screenshot(path=str(Path(os.environ['SCREENSHOT_DIR'])/'campusflow-desktop.png'),full_page=True)
 page.locator('#generate').click();expect(page.locator('#apply')).to_be_visible(timeout=10000);expect(page.locator('#impacted-count')).to_have_text('1');expect(page.locator('#plans .plan')).to_have_count(3)
 print('PASS live room recovery, alternatives and comparison')
 if os.getenv('SCREENSHOT_DIR'):page.screenshot(path=str(Path(os.environ['SCREENSHOT_DIR'])/'campusflow-recovery.png'),full_page=True)
 page.locator('#apply').click();expect(page.locator('#conflict-count')).to_have_text('0');expect(page.locator('#history-list')).to_contain_text('1 recovered')
 page.reload();expect(page.locator('#undo')).to_be_visible();expect(page.locator('#conflict-count')).to_have_text('0');page.locator('#undo').click();expect(page.locator('#impacted-count')).to_have_text('1');expect(page.locator('#conflict-count')).to_have_text('1')
 print('PASS apply, reload persistence and undo')
 page.locator('#reset').click();expect(page.locator('#conflict-count')).to_have_text('0');page.locator('#type').select_option('faculty');page.locator('#resource').select_option('f1');page.locator('#generate').click();expect(page.locator('#apply')).to_be_visible(timeout=10000);page.locator('#apply').click();expect(page.locator('#conflict-count')).to_have_text('0')
 print('PASS live faculty recovery')
 page.locator('#reset').click();page.locator('#type').select_option('room');page.locator('#resource').select_option('r8');page.locator('#day').select_option('2');page.locator('#generate').click();expect(page.locator('#apply')).to_be_visible(timeout=10000);page.locator('#apply').click();expect(page.locator('#conflict-count')).to_have_text('0')
 print('PASS live multi-slot laboratory recovery')
 page.locator('#reset').click();page.locator('#resource').select_option('r10');page.locator('#generate').click();expect(page.locator('#status')).to_contain_text('No sessions affected');expect(page.locator('#comparison')).to_be_hidden()
 print('PASS no-impact scenario')
 page.locator('#reset').click();page.locator('#type').select_option('faculty');page.locator('#resource').select_option('f1');page.locator('#day').select_option('0');page.locator('#room-only').check();page.locator('#generate').click();expect(page.locator('#status')).to_contain_text('No valid plan exists');expect(page.locator('#comparison')).to_be_hidden();page.locator('#room-only').uncheck();page.locator('#generate').click();expect(page.locator('#apply')).to_be_visible(timeout=10000)
 print('PASS impossible restricted mode and regeneration')
 page.locator('#reset').click();page.evaluate("localStorage.setItem('campusflow-state-v1','broken')");page.reload();expect(page.locator('#status')).to_contain_text('Saved data is invalid');expect(page.locator('#generate')).to_be_disabled();page.locator('#reset').click();expect(page.locator('#generate')).to_be_enabled()
 print('PASS corrupt storage reset')
 page.locator('#type').select_option('room');page.locator('#resource').select_option('r1');page.locator('#day').select_option('0');page.locator('#generate').click();expect(page.locator('#apply')).to_be_visible(timeout=10000)
 other=ctx.new_page();other.goto(url);other.locator('#reset').click();expect(page.locator('#comparison')).to_be_hidden();expect(page.locator('#status')).to_contain_text('Another tab updated');other.close()
 print('PASS cross-tab invalidation')
 for w in [390,768,1440]:
  page.set_viewport_size({'width':w,'height':900});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),f'overflow at {w}'
  if w==390 and os.getenv('SCREENSHOT_DIR'):page.screenshot(path=str(Path(os.environ['SCREENSHOT_DIR'])/'campusflow-mobile.png'),full_page=True)
 page.reload();page.keyboard.press('Tab');expect(page.locator('.skip')).to_be_focused();page.keyboard.press('Enter');assert page.evaluate("location.hash === '#main'")
 print('PASS responsive widths 390/768/1440 and keyboard skip link')
 assert not errors,errors
 print('PASS no uncaught page errors')
 browser.close()
server.shutdown()
