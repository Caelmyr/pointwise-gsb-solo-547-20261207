#!/usr/bin/env python3
"""End-to-end evidence runner for the Inertia Dial work-order / catcher task.

Drives the REAL served pages with a bundled Chromium via Playwright:
  * Glide/Slip old-PNG exports + real first empty beat divergence
  * normal 5/5 work-order solver UI, fastest & frugal routes split at the
    first appended push: save the genuine original on the ordinary page,
    continue on a separate 390px page with real controls, sign receipts
  * tight 3/2 tier: explicit reason + disabled issue/sign gates
  * same short piece through three catcher seats, real X-first order save,
    390px Y read + 1.25 verdict + sign, covered pending, rotor/frugal
    same-position different-result, and tamper rejection in the UI

Run with the system Python (Playwright lives in /opt/pointwise-env):
  LD_LIBRARY_PATH=... /usr/bin/python3 -I tools/evidence_run.py
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

POINTWISE_SITE = '/opt/pointwise-env/site-packages'
if os.path.isdir(POINTWISE_SITE):
    sys.path.insert(0, POINTWISE_SITE)
EXTRA_LD = ('/home/node/.local/avahi-libs/extract/usr/lib/x86_64-linux-gnu:'
            '/opt/pointwise-env/libs/usr/lib/x86_64-linux-gnu:'
            '/opt/pointwise-env/libs/lib/x86_64-linux-gnu')
os.environ['LD_LIBRARY_PATH'] = EXTRA_LD + ':' + os.environ.get('LD_LIBRARY_PATH', '')

from playwright.sync_api import sync_playwright  # noqa: E402

CHROME = '/opt/pointwise-env/browsers/chromium-1255/chrome-linux64/chrome'
CHROME_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
               '--disable-font-subpixel-rendering']

parser = argparse.ArgumentParser()
parser.add_argument('--workspace', default='/workspace')
parser.add_argument('--out', default='/workspace/evidence')
parser.add_argument('--port', type=int, default=8123)
args = parser.parse_args()
WS = Path(args.workspace)
OUT = Path(args.out)
TOOLS = WS / 'tools'
for sub in ['png', 'csv', 'orders', 'catcher/fraud', 'screenshots', 'logs']:
    (OUT / sub).mkdir(parents=True, exist_ok=True)

R = {'checks': [], 'artifacts': [], 'pageErrors': [], 'logs': {}}


def check(name, cond, detail=''):
    ok = bool(cond)
    R['checks'].append({'name': name, 'ok': ok, 'detail': str(detail)[:800]})
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f' — {detail}' if detail and not ok else ''))
    return ok


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, 'rb') as fh:
        for chunk in iter(lambda: fh.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()


def track_file(dest: Path, kind='file', suggested=None):
    rec = {'dest': str(dest.relative_to(OUT)), 'kind': kind,
           'bytes': dest.stat().st_size, 'sha256': sha256(dest)}
    if suggested:
        rec['suggested'] = suggested
    R['artifacts'].append(rec)
    return rec


def png_size(path: Path):
    b = path.read_bytes()
    assert b[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'
    import struct
    w, h = struct.unpack('>II', b[16:24])
    return w, h


def server_up(base: str) -> bool:
    try:
        with urllib.request.urlopen(base + '/index.html', timeout=3) as r:
            return r.status == 200
    except Exception:
        return False


def ensure_server():
    base = f'http://127.0.0.1:{args.port}'
    if server_up(base):
        print('Reusing server at', base)
        return base, None
    logf = open(OUT / 'logs' / 'http-server.log', 'ab')
    proc = subprocess.Popen([sys.executable, '-I', '-m', 'http.server', str(args.port),
                             '--directory', str(WS)], stdout=logf, stderr=subprocess.STDOUT,
                            start_new_session=True)
    for _ in range(60):
        if server_up(base):
            print('Started server at', base)
            return base, proc
        time.sleep(0.1)
    raise RuntimeError('static server failed to start')


def run_node_tool(script, *tool_args):
    proc = subprocess.run(['node', str(TOOLS / script), *tool_args, str(OUT)],
                          cwd=str(WS), text=True, capture_output=True, timeout=120)
    (OUT / 'logs' / (script + '.log')).write_text(proc.stdout + proc.stderr, encoding='utf-8')
    print(proc.stdout.strip())
    if proc.returncode != 0:
        print(proc.stderr)
        raise RuntimeError(f'{script} failed: {proc.returncode}')
    return proc.stdout


def new_page(browser, width=1280, height=950):
    ctx = browser.new_context(viewport={'width': width, 'height': height},
                              accept_downloads=True, device_scale_factor=1)
    pg = ctx.new_page()
    pg.on('pageerror', lambda exc: R['pageErrors'].append(f'{pg.url}: {exc}'))
    return pg, ctx


def shot(pg, rel, full=False):
    path = OUT / 'screenshots' / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    pg.screenshot(path=str(path), full_page=full)
    return track_file(path, 'screenshot')


def download(pg, selector, rel):
    dest = OUT / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    with pg.expect_download(timeout=25000) as di:
        pg.click(selector)
    dl = di.value
    dl.save_as(str(dest))
    return track_file(dest, 'download', dl.suggested_filename)


def wait_tick(pg, n, tid='t', prop='value'):
    pg.wait_for_function(
        f"document.getElementById({json.dumps(tid)}).{prop} === {json.dumps(str(n))}",
        timeout=10000)


def figures(pg):
    return {k: pg.inner_text(f'#{k}').strip() for k in ['t', 'world', 'local', 'v']}


def norm_pair(s):
    return re.sub(r'\s+', '', s or '')


BASE, server_proc = ensure_server()

# ---- Authoritative solver / catcher dump from the real modules ----
plan_dump_stdout = run_node_tool('plan_dump.mjs')
R['logs']['planDump'] = plan_dump_stdout

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME, args=CHROME_ARGS, headless=True)

    # ===============================================================
    # Scenario 1: same old contour -> Glide/Slip old PNG exports and
    # the real first empty beat showing distinct positions/velocities.
    # ===============================================================
    print('\n=== S1 old PNGs + first beats (Glide / Slip) ===')
    pg, ctx = new_page(browser)
    pg.goto(BASE + '/index.html')
    pg.wait_for_selector('#wo-plans tr')

    pg.select_option('#card', 'glide')
    old_g = download(pg, '#old', 'png/dial-old-glide.png')
    pg.select_option('#card', 'glide')
    pg.click('#load')
    pg.click('button[data-command="wait"]')
    wait_tick(pg, 1)
    fig_g = figures(pg)
    shot(pg, 'glide-beat1.png')
    cur_g = download(pg, '#png', 'png/dial-current-glide-beat1.png')
    csv_g = download(pg, '#csv', 'csv/glide-first-beat.csv')

    pg.select_option('#card', 'slip')
    old_s = download(pg, '#old', 'png/dial-old-slip.png')
    pg.click('#load')
    pg.click('button[data-command="wait"]')
    wait_tick(pg, 1)
    fig_s = figures(pg)
    shot(pg, 'slip-beat1.png')
    cur_s = download(pg, '#png', 'png/dial-current-slip-beat1.png')
    csv_s = download(pg, '#csv', 'csv/slip-first-beat.csv')

    check('old export Glide is a 312px PNG', png_size(OUT / 'png/dial-old-glide.png') == (312, 312))
    check('old export Slip is a 312px PNG', png_size(OUT / 'png/dial-old-slip.png') == (312, 312))
    check('both cards export the SAME original old contour image',
          old_g['sha256'] == old_s['sha256'], f"{old_g['sha256'][:12]} vs {old_s['sha256'][:12]}")
    check('Glide first beat world/local/velocity',
          norm_pair(fig_g['world']) == '(2,0)' and norm_pair(fig_g['local']) == '(0,-2)'
          and norm_pair(fig_g['v']) == '(1,0)', json.dumps(fig_g, ensure_ascii=False))
    check('Slip first beat world/local/velocity',
          norm_pair(fig_s['world']) == '(1,1)' and norm_pair(fig_s['local']) == '(1,-1)'
          and norm_pair(fig_s['v']) == '(0,1)', json.dumps(fig_s, ensure_ascii=False))
    check('first-beat real positions differ', fig_g['world'] != fig_s['world'] and fig_g['local'] != fig_s['local'])
    check('first-beat real velocities differ', fig_g['v'] != fig_s['v'])
    R['scenario1'] = {'glide': fig_g, 'slip': fig_s,
                       'oldSha': {'glide': old_g['sha256'], 'slip': old_s['sha256']}}
    ctx.close()

    # ===============================================================
    # Scenario 2: work orders — normal 5/5 solver, two real routes,
    # checkpoint originals, 390px handoff continuation + sign-off.
    # ===============================================================
    print('\n=== S2 work orders normal tier + 390px handoff ===')
    pg, ctx = new_page(browser, 1280, 1100)
    pg.goto(BASE + '/index.html')
    pg.wait_for_selector('#wo-plans tr')
    pg.click('#wo-solve')
    pg.wait_for_function("document.getElementById('wo-count-feasible').value === '8'")
    wo_rows = pg.eval_on_selector_all('#wo-plans tr', '''els => els.map(tr => ({
        cls: tr.className, text: tr.innerText.replace(/\\n/g,' | '), commands: tr.dataset.commands || null }))''')
    R['wo_normal_rows'] = wo_rows
    check('normal tier lists 8 feasible methods', len([r for r in wo_rows if r['commands']]) == 8)
    check('normal tier highlights exactly 2 Pareto rows',
          len(pg.locator('#wo-plans tr.wo-pareto').all()) == 2)
    opening_ui = download(pg, '#wo-opening', 'orders/work-order-opening-ui.json')
    check('issue control is enabled for the solved normal tier', pg.is_disabled('#wo-issue') is False)
    pg.click('#wo-issue')
    check('issuing disables the issue button and enables route runs',
          pg.is_disabled('#wo-issue') and pg.inner_text('#wo-issue') == '续单已开出'
          and pg.is_disabled('#wo-run-fastest') is False and pg.is_disabled('#wo-run-frugal') is False)
    shot(pg, 'wo-normal-solved.png', full=True)
    ctx.close()

    routes = {
        'fastest': {'remaining': ['north', 'south'], 'finalTick': 4, 'meta': (3, 3),
                    'runSel': '#wo-run-fastest'},
        'frugal': {'remaining': ['wait', 'wait', 'north'], 'finalTick': 5, 'meta': (4, 2),
                   'runSel': '#wo-run-frugal'},
    }
    checkpoints = {}
    for route, spec in routes.items():
        print(f'-- route {route} --')
        pg, ctx = new_page(browser, 1280, 1100)
        pg.goto(BASE + '/index.html')
        pg.wait_for_selector('#wo-plans tr')
        pg.click('#wo-issue')
        pg.click(spec['runSel'])
        wait_tick(pg, 2)  # shared opening empty beat + first appended push (north)
        fig_cp = figures(pg)
        check(f'{route}: main page reaches first appended-push checkpoint tick 2',
              fig_cp['t'] == '2' and norm_pair(fig_cp['local']) == '(-2,0)', json.dumps(fig_cp))
        shot(pg, f'wo-{route}-checkpoint-index.png')
        cp_rec = download(pg, '#save', f'orders/{route}-checkpoint.json')
        download(pg, '#csv', f'csv/{route}-checkpoint.csv')
        checkpoints[route] = cp_rec
        ctx.close()

        # Separate 390px page loads the genuine original and continues via
        # the REAL dpad controls.
        hp, hctx = new_page(browser, 390, 844)
        hp.goto(f'{BASE}/handoff.html?route={route}')
        hp.wait_for_selector('#ho-sign')
        check(f'{route}: handoff page viewport is 390px', hp.evaluate('window.innerWidth') == 390)
        hp.set_input_files('#ho-open', str(OUT / f'orders/{route}-checkpoint.json'))
        hp.wait_for_function("document.getElementById('ho-verify').className.includes('ok')", timeout=8000)
        verify_text = hp.inner_text('#ho-verify')
        check(f'{route}: checkpoint archive verifies on the 390 page', '校验通过' in verify_text, verify_text[:200])
        expect_text = hp.inner_text('#ho-expect-text')
        for cmd in spec['remaining']:
            hp.click(f'button[data-command="{cmd}"]')
        wait_tick(hp, spec['finalTick'], tid='t', prop='textContent')
        hf = {k: hp.inner_text(f'#{k}').strip() for k in ['t', 'world', 'local', 'v']}
        latch_text = hp.inner_text('#latch')
        check(f'{route}: real-control continuation first-arrives at dial (1,-2)',
              norm_pair(hf['local']) == '(1,-2)' and 'at the dial latch' in latch_text,
              json.dumps(hf, ensure_ascii=False))
        shot(hp, f'handoff-{route}-done-390.png', full=True)
        download(hp, '#ho-csv', f'csv/route-{route}-full.csv')
        download(hp, '#ho-save', f'orders/{route}-completed.json')
        sign_rec = download(hp, '#ho-sign', f'orders/signoff-{route}.json')
        sign_status = hp.inner_text('#ho-sign-status')
        check(f'{route}: sign-off receipt exported with real counts',
              f"追加 {spec['meta'][0]} 拍" in sign_status and f"真实非空推 {spec['meta'][1]}" in sign_status
              and f"tick {spec['finalTick']}" in sign_status, sign_status)
        shot(hp, f'handoff-{route}-signed-390.png')
        R[f'scenario2_{route}'] = {'checkpointFigures': fig_cp, 'finalFigures': hf,
                                   'expectText': expect_text, 'signStatus': sign_status,
                                   'receipt': json.loads((OUT / f'orders/signoff-{route}.json').read_text())}
        hctx.close()

    check('both routes share the identical genuine first-push original bytes',
          checkpoints['fastest']['sha256'] == checkpoints['frugal']['sha256'],
          f"{checkpoints['fastest']['sha256'][:12]} vs {checkpoints['frugal']['sha256'][:12]}")

    # Invalid route parameter must not be signable.
    bp, bctx = new_page(browser, 390, 844)
    bp.goto(BASE + '/handoff.html?route=bogus')
    bp.wait_for_selector('#ho-sign')
    bp.set_input_files('#ho-open', str(OUT / 'orders/fastest-checkpoint.json'))
    bp.wait_for_function("document.getElementById('ho-verify').className.includes('ok')")
    for cmd in ['north', 'south']:
        bp.click(f'button[data-command="{cmd}"]')
    wait_tick(bp, 4, tid='t', prop='textContent')
    forced = []
    bp.on('download', lambda d: forced.append(d.suggested_filename))
    bp.click('#ho-sign')
    bp.wait_for_timeout(800)
    bogus_status = bp.inner_text('#ho-sign-status')
    check('unknown route sign-off is refused with no receipt download',
          forced == [] and '未知或未签发' in bogus_status, bogus_status)
    shot(bp, 'handoff-bogus-route-refused.png')
    bctx.close()

    # Tight tier 3 beats / 2 pushes: clear reason + gates. Normal tier kept.
    tp, tctx = new_page(browser, 1280, 1100)
    tp.goto(BASE + '/index.html')
    tp.wait_for_selector('#wo-plans tr')
    tp.select_option('#wo-tier', 'tight')
    tp.click('#wo-solve')
    tp.wait_for_selector('#wo-reason.blocked')
    reason = tp.inner_text('#wo-reason')
    check('tight reason names the 3-beat bottleneck needing 3 pushes',
          '≤ 3 拍' in reason and '北 N → 北 N → 南 S' in reason and '超过 2 推上限' in reason, reason[:300])
    check('tight reason names the 2-push bottleneck needing 4 beats',
          '2 次非空推' in reason and '4 拍' in reason)
    check('tight reason cites the two Pareto points and keeps normal tier',
          '(追加 3 拍, 3 推)' in reason and '(追加 4 拍, 2 推)' in reason and '普通档 (5, 5)' in reason)
    check('tight tier disables 开续单', tp.is_disabled('#wo-issue'))
    check('tight tier disables both route run controls',
          tp.is_disabled('#wo-run-fastest') and tp.is_disabled('#wo-run-frugal'))
    check('tight tier disables handoff links',
          'disabled' in (tp.get_attribute('#wo-handoff-fastest', 'class') or '') and
          tp.eval_on_selector('#wo-handoff-fastest', 'e => getComputedStyle(e).pointerEvents') == 'none')
    shot(tp, 'wo-tight-no-solution.png', full=True)
    tp.select_option('#wo-tier', 'normal')
    tp.click('#wo-solve')
    tp.wait_for_selector('#wo-plans tr.wo-pareto')
    check('normal first tier remains available after tightening',
          tp.is_disabled('#wo-issue') is False and tp.locator('#wo-plans tr.wo-pareto').count() == 2)
    shot(tp, 'wo-normal-restored.png', full=True)
    R['tightReason'] = reason
    tctx.close()

    # ===============================================================
    # Scenario 3: one SHORT piece to all three catcher seats; real X
    # first read saved as a standalone original; rotor + frugal piece
    # at the same exit reads differently.
    # ===============================================================
    print('\n=== S3 catcher seats + X first-read original ===')
    cp, cctx = new_page(browser, 1280, 1100)
    cp.goto(BASE + '/index.html')
    cp.wait_for_selector('#wo-plans tr')
    cp.select_option('#card', 'glide')
    cp.click('#load')
    for cmd in ['wait', 'north', 'north', 'south']:
        cp.click(f'button[data-command="{cmd}"]')
    wait_tick(cp, 4)
    short_fig = figures(cp)
    check('short piece really arrives at latch tick 4',
          norm_pair(short_fig['local']) == '(1,-2)' and 'at the dial latch' in cp.inner_text('#latch'),
          json.dumps(short_fig, ensure_ascii=False))
    shot(cp, 'short-at-latch.png', full=True)
    download(cp, '#csv', 'csv/short-track.csv')
    download(cp, '#save', 'catcher/short-source.json')
    download(cp, '#png', 'png/dial-current-short-latch.png')

    cp.click('#reads-all')
    matrix = cp.eval_on_selector_all('#catcher-matrix tr', 'els => els.map(tr => tr.innerText)')
    R['catcher_matrix_short'] = matrix
    check('matrix has three seat rows', len(matrix) == 3)
    check('fixed short row reads 0-ish? no: (-1,-1) acceptable',
          '固定夹座\t0\t-1\t-1\t可接（均 ≤ 1.25）' in matrix[0], matrix[0])
    check('rotor short row is (-2,-1.5) rejected',
          '实转夹座\t0.5\t-2\t-1.5\t不可接（超 1.25）' in matrix[1], matrix[1])
    check('covered short row keeps Y pending',
          '罩覆夹座\t0\t-1\t待补（罩）\t未知 · 待补' in matrix[2], matrix[2])
    shot(cp, 'catcher-three-seat-matrix.png', full=True)

    # Real X first read on the fixed seat, then save the standalone order.
    cp.select_option('#site', 'fixed')
    cp.select_option('#axis', '0')
    cp.click('#read')
    fixed_x_value = cp.inner_text('#value')
    check('real fixed X read is -1 with binding detail', 'Relative X: -1' in fixed_x_value, fixed_x_value)
    shot(cp, 'catcher-fixed-x-read.png')
    fixed_order_rec = download(cp, '#save-x-order', 'catcher/reading-x-fixed-short.json')
    check('X-first save button produced the reading order', fixed_order_rec['bytes'] > 100)

    # Real reads on the rotating seat for the same short piece.
    cp.select_option('#site', 'rotor')
    cp.select_option('#axis', '0')
    cp.click('#read')
    rotor_short_x = cp.inner_text('#value')
    cp.select_option('#axis', '1')
    cp.click('#read')
    rotor_short_y = cp.inner_text('#value')
    check('rotor short X=-2', 'Relative X: -2' in rotor_short_x, rotor_short_x)
    check('rotor short Y=-1.5', 'Relative Y: -1.5' in rotor_short_y, rotor_short_y)

    # Covered seat: real X numeric, real Y stays pending.
    cp.select_option('#site', 'covered')
    cp.select_option('#axis', '0')
    cp.click('#read')
    covered_x = cp.inner_text('#value')
    cp.select_option('#axis', '1')
    cp.click('#read')
    covered_y = cp.inner_text('#value')
    check('covered X reads -1', 'Relative X: -1' in covered_x, covered_x)
    check('covered Y is genuinely pending (null, not fabricated)', 'Covered · pending' in covered_y, covered_y)
    shot(cp, 'catcher-covered-pending-index.png')
    cp.select_option('#axis', '0')
    cp.click('#read')  # re-read real X so the save-X-order control is armed
    covered_order_rec = download(cp, '#save-x-order', 'catcher/reading-x-covered-short.json')
    check('covered X first-read order saved (Y still absent)', covered_order_rec['bytes'] > 100)

    # Bring the same-exit frugal piece in via the REAL Open-motion path and
    # read it on the real rotating seat: same q=(1,-2), different result.
    cp.set_input_files('#open', str(OUT / 'orders/frugal-completed.json'))
    cp.wait_for_function("document.getElementById('t').value === '5'", timeout=8000)
    check('frugal completed archive reopens on ordinary page at tick 5',
          'Reopened 5 recorded ticks' in cp.inner_text('#status'))
    cp.select_option('#site', 'rotor')
    cp.select_option('#axis', '0')
    cp.click('#read')
    rotor_frugal_x = cp.inner_text('#value')
    cp.select_option('#axis', '1')
    cp.click('#read')
    rotor_frugal_y = cp.inner_text('#value')
    check('rotor frugal X=0 at same q', 'Relative X: 0' in rotor_frugal_x, rotor_frugal_x)
    check('rotor frugal Y=-0.5 at same q (differs from short -1.5)',
          'Relative Y: -0.5' in rotor_frugal_y and '-1.5' not in rotor_frugal_y, rotor_frugal_y)
    shot(cp, 'catcher-rotor-frugal-same-q.png')
    R['catcher_live_reads'] = {
        'fixedX': fixed_x_value, 'rotorShortX': rotor_short_x, 'rotorShortY': rotor_short_y,
        'coveredX': covered_x, 'coveredY': covered_y,
        'rotorFrugalX': rotor_frugal_x, 'rotorFrugalY': rotor_frugal_y,
    }
    cctx.close()

    # ===============================================================
    # Scenario 4a: 390px catcher page loads the fixed X-first order,
    # really reads Y, judges <=1.25 and signs.
    # ===============================================================
    print('\n=== S4 catcher X->Y handoff (fixed, accepted) ===')
    ch, chctx = new_page(browser, 390, 844)
    ch.goto(BASE + '/catcher.html')
    ch.wait_for_selector('#ch-read')
    check('catcher handoff viewport is 390px', ch.evaluate('window.innerWidth') == 390)
    ch.set_input_files('#ch-open', str(OUT / 'catcher/reading-x-fixed-short.json'))
    ch.wait_for_selector('#ch-verify.ok', timeout=8000)
    ch_verify = ch.inner_text('#ch-verify')
    check('catcher page verifies the X-first original bindings',
          '首读原单校验通过' in ch_verify and '固定夹座' in ch_verify and 'X=-1' in ch_verify, ch_verify[:300])
    check('catcher page binds the same seat and Y axis',
          ch.eval_on_selector('#ch-site', 'e => e.value') == 'fixed' and
          ch.eval_on_selector('#ch-axis', 'e => e.value') == '1')
    ch.click('#ch-read')
    ch_value_y = ch.inner_text('#ch-value')
    check('second page really reads Y=-1', 'Relative Y: -1' in ch_value_y, ch_value_y)
    ch.click('#ch-judge')
    ch_verdict = ch.inner_text('#ch-verdict')
    check('judgment accepts both axes within 1.25',
          'X=-1，Y=-1' in ch_verdict and '均 ≤ 1.25' in ch_verdict and ch.is_disabled('#ch-sign') is False,
          ch_verdict)
    shot(ch, 'catcher-handoff-fixed-accepted-390.png', full=True)
    receipt_rec = download(ch, '#ch-sign', 'catcher/signoff-fixed-short.json')
    ch_sign_status = ch.inner_text('#ch-status')
    check('catcher sign-off receipt downloaded', receipt_rec['bytes'] > 200 and '已签收' in ch_sign_status,
          ch_sign_status)
    shot(ch, 'catcher-handoff-fixed-signed-390.png')
    R['catcher_handoff_fixed'] = {'verify': ch_verify, 'yRead': ch_value_y,
                                  'verdict': ch_verdict, 'signStatus': ch_sign_status}
    chctx.close()

    # Reload the genuine signed receipt to prove it self-verifies.
    cr, crctx = new_page(browser, 390, 844)
    cr.goto(BASE + '/catcher.html')
    cr.set_input_files('#ch-open', str(OUT / 'catcher/signoff-fixed-short.json'))
    cr.wait_for_selector('#ch-verify.ok', timeout=8000)
    check('genuine catcher receipt reloads and verifies', '已签回执校验通过' in cr.inner_text('#ch-verify'))
    shot(cr, 'catcher-receipt-reload.png')
    crctx.close()

    # 4b: covered seat handoff stays pending; sign disabled.
    print('=== S4b covered pending handoff ===')
    cc, ccctx = new_page(browser, 390, 844)
    cc.goto(BASE + '/catcher.html')
    cc.set_input_files('#ch-open', str(OUT / 'catcher/reading-x-covered-short.json'))
    cc.wait_for_selector('#ch-verify.ok', timeout=8000)
    check('covered X order verifies on handoff page', '罩覆夹座' in cc.inner_text('#ch-verify') and 'Y 罩住' in cc.inner_text('#ch-verify'))
    cc.click('#ch-read')
    cov_y_ui = cc.inner_text('#ch-value')
    check('covered Y read on second page is pending', 'pending' in cov_y_ui.lower() or '待补' in cov_y_ui, cov_y_ui)
    cc.click('#ch-judge')
    cov_verdict = cc.inner_text('#ch-verdict')
    check('covered judgment stays pending and sign is forbidden',
          '待补' in cov_verdict and cc.is_disabled('#ch-sign'), cov_verdict)
    shot(cc, 'catcher-covered-pending-390.png', full=True)
    R['catcher_handoff_covered'] = {'yRead': cov_y_ui, 'verdict': cov_verdict}
    ccctx.close()

    browser.close()

# ---- Node integrity: verify genuine docs + mint fraud cases ----
print('\n=== S5 integrity verification + fraud cases ===')
integ_stdout = run_node_tool('integrity_check.mjs')
R['logs']['integrity'] = integ_stdout
integ = json.loads((OUT / 'integrity.json').read_text())
integ_results = integ['results']
check('all genuine documents and work-order continuations verify',
      all(r['ok'] for r in integ_results['genuine'] + integ_results['workOrders']),
      json.dumps(integ_results, ensure_ascii=False)[:600])
check('all three semantic fraud cases are rejected by the verifier',
      all(r['ok'] for r in integ_results['fraud']), json.dumps(integ_results['fraud'], ensure_ascii=False)[:600])

# ---- Load each tampered file in the real 390px catcher page ----
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME, args=CHROME_ARGS, headless=True)
    for case in ['seat-swap', 'component-edit', 'covered-supplement']:
        fp = OUT / 'catcher/fraud' / f'{case}.json'
        fg, fctx = new_page(browser, 390, 844)
        fg.goto(BASE + '/catcher.html')
        fg.wait_for_selector('#ch-read')
        fg.set_input_files('#ch-open', str(fp))
        fg.wait_for_selector('#ch-verify.bad', timeout=8000)
        txt = fg.inner_text('#ch-verify')
        check(f'UI rejects fraud case {case}',
              ('拒绝' in txt or '不符' in txt or '不得' in txt or '失败' in txt), txt[:300])
        check(f'UI locks read/sign after {case} rejection',
              fg.is_disabled('#ch-read') and fg.is_disabled('#ch-sign'))
        shot(fg, f'fraud-{case}.png', full=True)
        R.setdefault('fraudUi', {})[case] = {'verifyText': txt}
        fctx.close()
    browser.close()

# ---- Page errors must be empty across all sessions ----
check('no uncaught page errors during the whole evidence run', R['pageErrors'] == [],
      json.dumps(R['pageErrors'], ensure_ascii=False)[:800])

# ---- Write machine-readable result + manifest ----
R['finishedAt'] = time.strftime('%Y-%m-%dT%H:%M:%S%z')
(OUT / 'EVIDENCE.json').write_text(json.dumps(R, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')

manifest = {'generatedAt': R['finishedAt'], 'files': []}
for path in sorted(OUT.rglob('*')):
    if path.is_file() and path.name != 'manifest.json':
        manifest['files'].append({
            'path': str(path.relative_to(OUT)), 'bytes': path.stat().st_size, 'sha256': sha256(path)})
(OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')

passed = sum(1 for c in R['checks'] if c['ok'])
failed = sum(1 for c in R['checks'] if not c['ok'])
print(f'\nEVIDENCE CHECKS: {passed} passed, {failed} failed')
print('Artifacts under', OUT, '— files:', len(manifest['files']))
if server_proc is not None:
    server_proc.terminate()
sys.exit(1 if failed or not integ['allOk'] else 0)
