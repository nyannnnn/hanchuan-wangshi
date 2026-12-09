// 离线收益 modal: time away, ¥ earned (count-up), heat change, counterattack results.
import { formatMoney } from '../../systems/format';
import type { OfflineSummary } from '../../types';
import type { Ui } from '../context';
import { btn, h } from '../dom';
import { t } from '../i18n';
import { durationText, nodeName } from '../names';
import { playSfx } from '../sound';

function counterText(ui: Ui, code: string): string {
  const [kind, node] = code.split(':');
  const name = nodeName(ui.game.data, node ?? '');
  return kind === 'repelled' ? t('offline.repelled', { node: name }) : t('offline.pending', { node: name });
}

export function showOfflineSummary(ui: Ui, sum: OfflineSummary): void {
  const earned = h('div', 'v big good', formatMoney(0));
  const heatDelta = sum.heatBefore - sum.heatAfter;
  const heatText = heatDelta >= 0.5
    ? `${Math.round(sum.heatBefore)} ${t('offline.heatArrow')} ${Math.round(sum.heatAfter)} (${t('offline.heatDown', { n: Math.round(heatDelta) })})`
    : t('offline.heatSame');
  let close = () => {};
  const body = h('div', 'modal-body',
    h('h2', 'modal-title', t('offline.title')),
    h('div', 'note', t('offline.away', { time: durationText(sum.creditedSeconds) })),
    sum.capped ? h('div', 'note', t('offline.capped')) : null,
    h('div', 'kv col', h('span', 'k', t('offline.earnedLabel')), earned),
    h('div', 'kv', h('span', 'k', t('offline.heatChange')), h('span', 'v', heatText)),
    h('div', 'block-title', t('offline.counterattacks')),
    ...(sum.counterattacks.length
      ? sum.counterattacks.map((c) => h('div', `note ${c.startsWith('pending') ? 'danger' : 'good'}`, counterText(ui, c)))
      : [h('div', 'note', t('offline.counterNone'))]),
    btn(t('offline.got'), () => {
      cancelAnimationFrame(raf);
      close();
    }, { kind: 'primary', wide: true }),
  );
  close = ui.shell.openModal(body);

  // count-up over ~1.2 s with ticking coin sounds
  const start = performance.now();
  const dur = 1200;
  let raf = 0;
  let lastTick = -1;
  const frame = (now: number) => {
    const p = Math.min(1, (now - start) / dur);
    const eased = 1 - (1 - p) ** 3;
    earned.textContent = formatMoney(sum.moneyEarned * eased);
    const tick = Math.floor(p * 6);
    if (tick !== lastTick && sum.moneyEarned > 0) {
      lastTick = tick;
      playSfx('coin');
    }
    if (p < 1) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}
