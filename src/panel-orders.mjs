import { pack } from './archive.mjs';
import { NORMAL_CAPS, TIGHT_CAPS, openingLog, solveOrders } from './plan.mjs';

const $ = id => document.getElementById(id);

function download(name, source, type) {
  const anchor = document.createElement('a');
  anchor.href = type ? URL.createObjectURL(new Blob([source], { type })) : source;
  anchor.download = name;
  anchor.click();
  if (type) setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

const TIERS = {
  normal: NORMAL_CAPS,
  tight: TIGHT_CAPS,
};

// Click the page's REAL dpad / mount controls so every stroke below goes
// through ui.mjs's actual handlers and the real journal, not a side channel.
function realClick(selector) {
  const button = document.querySelector(selector);
  if (!button) throw new Error(`缺少实控件：${selector}`);
  if (button.disabled) throw new Error(`实控件当前不可用：${selector}`);
  button.click();
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export function initOrdersPanel() {
  const tierSelect = $('wo-tier');
  const solveButton = $('wo-solve');
  const issueButton = $('wo-issue');
  const openingButton = $('wo-opening');
  const plansBody = $('wo-plans');
  const reasonBox = $('wo-reason');
  const feasibleOut = $('wo-count-feasible');
  const paretoOut = $('wo-count-pareto');
  const fastestMeta = $('wo-fastest-meta');
  const frugalMeta = $('wo-frugal-meta');
  const fastestSeq = $('wo-fastest-seq');
  const frugalSeq = $('wo-frugal-seq');
  const fastestRun = $('wo-run-fastest');
  const frugalRun = $('wo-run-frugal');
  const fastestStep = $('wo-fastest-step');
  const frugalStep = $('wo-frugal-step');
  const issueStatus = $('wo-issue-status');
  const handoffFastest = $('wo-handoff-fastest');
  const handoffFrugal = $('wo-handoff-frugal');

  let solution = null;
  let issuedTier = null;
  let running = false;

  function setHandoffLinks(enabled) {
    for (const link of [handoffFastest, handoffFrugal]) {
      if (enabled) {
        link.classList.remove('disabled');
        link.removeAttribute('aria-disabled');
        link.style.pointerEvents = '';
      } else {
        link.classList.add('disabled');
        link.setAttribute('aria-disabled', 'true');
        link.style.pointerEvents = 'none';
      }
    }
  }

  function render() {
    if (!solution) return;
    feasibleOut.value = String(solution.feasible.length);
    paretoOut.value = String(solution.frontier.length);
    reasonBox.textContent = solution.reasonLines.join(' ');
    reasonBox.hidden = solution.hasSolution; // normal tier shows counts in table; tight shows the reason
    if (!solution.hasSolution) reasonBox.hidden = false;
    reasonBox.className = `wo-reason ${solution.hasSolution ? 'ok' : 'blocked'}`;

    plansBody.replaceChildren(...solution.feasible.map(plan => {
      const tr = document.createElement('tr');
      if (plan.badges.includes('pareto')) tr.className = 'wo-pareto';
      const seq = document.createElement('td');
      seq.textContent = plan.sequence;
      const counts = [String(plan.beats), String(plan.pushes), String(plan.firstArrivalTick)];
      const cells = [seq, ...counts.map(value => {
        const td = document.createElement('td'); td.textContent = value; return td;
      })];
      const badgeCell = document.createElement('td');
      const badges = plan.badges.filter(b => b !== 'feasible').map(b => {
        const span = document.createElement('span');
        span.className = `wo-badge wo-badge-${b}`;
        span.textContent = { fastest: '最快', frugal: '最省推', pareto: '不被支配' }[b] ?? b;
        return span;
      });
      badgeCell.append(...badges);
      cells.push(badgeCell);
      tr.append(...cells);
      tr.dataset.commands = plan.commands.join(',');
      return tr;
    }));
    if (solution.feasible.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.className = 'wo-empty';
      td.textContent = '本档无合法办法：不能开续单，也不能签收。';
      tr.append(td);
      plansBody.append(tr);
    }

    fastestMeta.value = solution.fastest ? `${solution.fastest.beats} 拍 / ${solution.fastest.pushes} 推` : '—';
    frugalMeta.value = solution.frugal ? `${solution.frugal.beats} 拍 / ${solution.frugal.pushes} 推` : '—';
    fastestSeq.textContent = solution.fastest ? solution.fastest.sequence : '无';
    frugalSeq.textContent = solution.frugal ? solution.frugal.sequence : '无';

    const canIssue = solution.hasSolution;
    issueButton.disabled = !canIssue || issuedTier === tierSelect.value;
    issueButton.textContent = issuedTier === tierSelect.value ? '续单已开出' : '开出续单';
    const routesEnabled = canIssue && issuedTier === tierSelect.value && !running;
    fastestRun.disabled = !routesEnabled || !solution.fastest;
    frugalRun.disabled = !routesEnabled || !solution.frugal;
    setHandoffLinks(routesEnabled);
  }

  function solve() {
    const caps = TIERS[tierSelect.value];
    solution = solveOrders(caps);
    issuedTier = null;
    fastestStep.textContent = '';
    frugalStep.textContent = '';
    issueStatus.textContent = solution.hasSolution
      ? `已按${tierSelect.value === 'normal' ? '普通档 (5/5)' : '收紧档'}实盘枚举：${solution.feasible.length} 条可行，${solution.frontier.length} 条不被支配。`
      : '收紧档无合法解：开续单与签收已禁用，普通档仍保留。';
    render();
    window.inertiaOrders = { get solution() { return solution; } };
  }

  async function runPrefix(routeId) {
    if (running || !solution) return;
    const plan = routeId === 'fastest' ? solution.fastest : solution.frugal;
    const step = routeId === 'fastest' ? fastestStep : frugalStep;
    if (!plan) return;
    running = true;
    render();
    try {
      step.textContent = '正在用真实控件挂载 Glide…';
      const card = $('card');
      card.value = 'glide';
      realClick('#load');
      await delay(90);
      step.textContent = '共同首用 Glide 的真实第一空拍（Drift / wait）…';
      realClick('button[data-command="wait"]');
      await delay(90);
      step.textContent = `第一追加推：${plan.commands[0]}（真实方向按钮，经拍首盘轴转向世界）…`;
      realClick(`button[data-command="${plan.commands[0]}"]`);
      await delay(90);
      step.textContent =
        `已到第一追加推检查点（本页 Tick=${$('t').value}，盘位 ${$('local').value}）。` +
        '现在请点 Journal 的 “Save motion” 存原件，然后打开 390px 交接页加载并续跑剩余指令。';
      issueStatus.textContent = `${routeId === 'fastest' ? '最快' : '最省推'}路线已在本页跑完共同首空拍 + 第一追加推，等待存原件与 390px 交接。`;
    } catch (error) {
      step.textContent = `实控中断：${error.message}`;
    } finally {
      running = false;
      render();
    }
  }

  solveButton.addEventListener('click', solve);
  tierSelect.addEventListener('change', () => {
    issuedTier = null;
    issueStatus.textContent = '档位已切换，请重新求解。';
    // Reset the table to the prompt state until re-solved.
    solution = null;
    feasibleOut.value = '—';
    paretoOut.value = '—';
    fastestMeta.value = '—';
    frugalMeta.value = '—';
    fastestSeq.textContent = '尚未求解。';
    frugalSeq.textContent = '尚未求解。';
    reasonBox.hidden = true;
    plansBody.innerHTML = '<tr><td colspan="5" class="wo-empty">选择档位后点“实盘枚举求解”，从 Glide 真实第一空拍之后开续。</td></tr>';
    issueButton.disabled = true;
    fastestRun.disabled = true;
    frugalRun.disabled = true;
    setHandoffLinks(false);
  });
  issueButton.addEventListener('click', () => {
    if (!solution?.hasSolution) return;
    issuedTier = tierSelect.value;
    issueStatus.textContent =
      `续单已开出（${tierSelect.value === 'normal' ? '普通档：追加 ≤ 5 拍、推 ≤ 5' : '收紧档'}）。` +
      '请选择“最快”或“最省推”路线，在本页用实控跑到第一追加推。';
    render();
  });
  openingButton.addEventListener('click', () => {
    const record = pack(openingLog());
    download('work-order-opening-glide-first-empty.json', JSON.stringify(record, null, 2), 'application/json');
    issueStatus.textContent = '工单原首已导出：Glide 挂载后真实第一空拍（tick 1，wait）的完整带标记原件。';
  });
  fastestRun.addEventListener('click', () => runPrefix('fastest'));
  frugalRun.addEventListener('click', () => runPrefix('frugal'));
  for (const link of [handoffFastest, handoffFrugal]) {
    link.addEventListener('click', event => {
      if (link.classList.contains('disabled')) {
        event.preventDefault();
        issueStatus.textContent = '当前档位没有合法解，禁止开续交接页与签收。';
      }
    });
  }

  // The ordinary page opens with the normal 5/5 tier already solved so the
  // feasible and non-dominated methods are visible immediately.
  solve();
}
