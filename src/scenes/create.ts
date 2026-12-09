// Character creation (task S8): a name (1-6 characters) and one of 4 preset looks, swiped left and right.
import './intro.css';
import { LOOK_COUNT, NAME_MAX, cleanPlayerName } from '../systems';
import { btn, h } from '../ui/dom';
import { t } from '../ui/i18n';
import { playSfx } from '../ui/sound';
import { assetUrl } from './common';

export interface Creation {
  name: string;
  look: number;
}

const LETTERS = 'abcd';

/** Shows creation and resolves with the chosen name and look. `initial` pre-fills the form (used by the debug screenshots). */
export function showCreate(root: HTMLElement, initial: Partial<Creation> = {}): Promise<Creation> {
  const wrap = h('div', 'intro create');
  const inner = h('div', 'cr-wrap');
  wrap.append(inner);
  root.append(wrap);

  let look = Math.min(LOOK_COUNT - 1, Math.max(0, initial.look ?? 0));

  // --- preview swiper ---
  const track = h('div', 'cr-track');
  for (let i = 0; i < LOOK_COUNT; i++) {
    const portrait = h('img', 'cr-portrait');
    portrait.alt = '';
    portrait.src = assetUrl(`portrait_player_${LETTERS[i]}`) ?? '';
    const sprite = h('div', 'cr-sprite');
    sprite.style.backgroundImage = `url("${assetUrl(`unit_player_${LETTERS[i]}`) ?? ''}")`;
    track.append(
      h('div', 'cr-slide',
        h('div', 'cr-pair', portrait, sprite),
        h('div', 'cr-cap', h('span', '', t('creation.portrait')), h('span', '', t('creation.sprite'))),
        h('div', 'cr-look', t(`creation.looks.${LETTERS[i]}`))),
    );
  }
  const dots = Array.from({ length: LOOK_COUNT }, () => h('div', 'cr-dot'));
  const prev = btn('‹', () => go(look - 1));
  const nextBtn = btn('›', () => go(look + 1));
  prev.classList.add('cr-arrow', 'prev');
  nextBtn.classList.add('cr-arrow', 'next');
  prev.setAttribute('aria-label', t('creation.prev'));
  nextBtn.setAttribute('aria-label', t('creation.next'));
  const card = h('div', 'cr-card sign', track, h('div', 'cr-dots', ...dots), prev, nextBtn);

  function paint(): void {
    dots.forEach((d, i) => d.classList.toggle('on', i === look));
    prev.disabled = look === 0;
    nextBtn.disabled = look === LOOK_COUNT - 1;
  }
  function go(i: number): void {
    look = Math.min(LOOK_COUNT - 1, Math.max(0, i));
    track.scrollTo({ left: look * track.clientWidth, behavior: 'smooth' });
    paint();
  }
  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (i !== look) {
      look = Math.min(LOOK_COUNT - 1, Math.max(0, i));
      paint();
    }
  }, { passive: true });

  // --- name field: at most 6 characters (counted as characters, so 𠮷 is one), never cut during IME composition ---
  const input = h('input', 'cr-input');
  input.type = 'text';
  input.placeholder = t('creation.namePlaceholder');
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.enterKeyHint = 'done';
  input.value = initial.name ?? '';
  const count = h('span', '', '');
  const err = h('div', 'cr-err');
  const clip = () => {
    const chars = Array.from(input.value);
    if (chars.length > NAME_MAX) input.value = chars.slice(0, NAME_MAX).join('');
    count.textContent = `${Array.from(input.value).length}/${NAME_MAX}`;
  };
  input.addEventListener('input', (e) => {
    if (!(e as InputEvent).isComposing) clip();
    err.textContent = '';
  });
  input.addEventListener('compositionend', clip);
  clip();

  return new Promise<Creation>((resolve) => {
    const submit = () => {
      const name = cleanPlayerName(input.value);
      if (!name) {
        err.textContent = t(Array.from(input.value.trim()).length > NAME_MAX ? 'creation.errLong' : 'creation.errEmpty');
        err.classList.remove('shake');
        void err.offsetWidth;
        err.classList.add('shake');
        playSfx('error');
        input.focus();
        return;
      }
      wrap.remove();
      resolve({ name, look });
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
    inner.append(
      h('h1', 'cr-head', t('creation.heading')),
      card,
      h('div', 'cr-field', h('label', '', h('span', '', t('creation.nameLabel')), count), input, err),
      btn(t('creation.done'), submit, { kind: 'primary' }),
    );
    inner.lastElementChild?.classList.add('cr-go');
    paint();
    requestAnimationFrame(() => track.scrollTo({ left: look * track.clientWidth }));
  });
}
