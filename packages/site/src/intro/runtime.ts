import type { ProctorData } from '../proctor/data.js';
import { armSound, beep, music as setMusic, rain as setRain, soundLabel, soundState, subscribeSound, thunder, tick, toggleSound } from '../sound/engine.js';

/** Claude's illustrated scene. This timeline never runs or grades the emulator. */
export function mountIntro(root: ShadowRoot, data: ProctorData, clockIn: () => void): () => void {
  const $ = <T extends Element = HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
  const world = $('#world'), cap = $('#cap'), live = $('#live');
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = preference.matches, done = false;
  let cam = { x: 800, y: 450, z: 1 }, lines = [''];
  const timers = new Set<number>(), frames = new Set<number>();
  let typingTimer: number | undefined, captionTimer: number | undefined;
  const later = (ms: number, fn: () => void): number => {
    const id = window.setTimeout(() => { timers.delete(id); fn(); }, ms);timers.add(id);return id;
  };
  const nextFrame = (fn: () => void): void => {
    const id = requestAnimationFrame(() => { frames.delete(id);fn(); });frames.add(id);
  };
  const cancelAll = (): void => { timers.forEach(clearTimeout);timers.clear();frames.forEach(cancelAnimationFrame);frames.clear(); };
  const ns = 'http://www.w3.org/2000/svg';
  armSound();
  const soundButton = $('#sound');
  const paintSound = (state = soundState()): void => { soundButton.textContent = soundLabel(state);soundButton.setAttribute('aria-pressed', String(state.running)); };
  paintSound();const unsubscribeSound = subscribeSound(paintSound);
  soundButton.addEventListener('click', event => { event.stopPropagation();toggleSound(); });
  const gate = $('#gate');let gated = false;
  const rain = $('#rain');
  for (let i = 0; i < 110; i++) {
    const x = 90 + Math.random() * 430, y = -180 + Math.random() * 660, length = 18 + Math.random() * 22;
    const line = document.createElementNS(ns, 'line');
    for (const [key, value] of Object.entries({ x1: x, y1: y, x2: x - length * .25, y2: y + length, stroke: 'rgba(170,200,255,.32)', 'stroke-width': 1.4 })) line.setAttribute(key, String(value));
    rain.appendChild(line);
  }
  $('#world svg').appendChild($('#wfloppy'));
  const keys: SVGRectElement[] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 20; c++) {
    const key = document.createElementNS(ns, 'rect');
    for (const [name, value] of Object.entries({ x: 900 - r * 3 + c * 14.6, y: 656 + r * 7.6, width: 12, height: 5.6, rx: 1, class: 'key' })) key.setAttribute(name, String(value));
    $('#keys').appendChild(key);keys.push(key);
  }
  data.agents.forEach((agent, i) => {
    const figure = document.createElement('figure');figure.className = 'mini';figure.style.margin = '0';figure.style.transitionDelay = `${i * .16}s`;
    // The SVG is trusted project artwork; candidate labels are inserted as text.
    figure.innerHTML = `<svg viewBox="0 0 240 260"><g class="b" style="animation-delay:-${i * .5}s"><use href="#ghostSym" width="240" height="240"/><g transform="translate(150 150) rotate(-10)"><use href="#floppySym" width="62" height="64"/></g></g></svg>`;
    const caption = document.createElement('figcaption'), harness = document.createElement('b');
    const [name, ...model] = agent.label.split('/');harness.textContent = name ?? agent.label;caption.append(harness, document.createTextNode(model.join('/')));
    if (agent.key.startsWith('kiro-')) { const tag = document.createElement('span');tag.className = 'tag';tag.textContent = 'KIRO';caption.append(document.createElement('br'), tag); }
    figure.appendChild(caption);$('#row').appendChild(figure);
  });
  function shot(x: number, y: number, z: number, duration = 0): void {
    cam = { x, y, z };
    const scale = Math.max(innerWidth / 1600, innerHeight / 900) * (innerWidth < innerHeight ? Math.min(z, 1) : z);
    world.style.transition = duration ? `transform ${duration}ms cubic-bezier(.45,0,.2,1), filter 1.4s ease` : 'filter 1.4s ease';
    world.style.transform = `translate(${innerWidth / 2}px,${innerHeight / 2}px) scale(${scale}) translate(${-x}px,${-y}px)`;
  }
  const resize = (): void => shot(cam.x, cam.y, cam.z);
  window.addEventListener('resize', resize);
  function renderCRT(cursor = true): void {
    const crt = $('#crt');crt.textContent = '';
    const view = lines.slice(-10);
    view.forEach((text, i) => {
      const row = document.createElementNS(ns, 'text');row.setAttribute('x', '940');row.setAttribute('y', String(378 + i * 14.4));row.setAttribute('xml:space', 'preserve');row.textContent = text;
      if (cursor && i === view.length - 1) { const caret = document.createElementNS(ns, 'tspan');caret.classList.add('blink');caret.textContent = '_';row.appendChild(caret); }
      crt.appendChild(row);
    });
  }
  function typeOn(text: string, speed: number, then?: () => void): void {
    let i = 0;$('#ghost').classList.add('typing');
    const step = (): void => {
      if (i >= text.length) { typingTimer = undefined;then?.();return; }
      const last = lines.length - 1;lines[last] = (lines[last] ?? "") + (text[i++] ?? "");
      const key = keys[Math.floor(Math.random() * keys.length)]!;key.classList.add('down');tick();later(110, () => key.classList.remove('down'));
      renderCRT();typingTimer = later(speed + Math.random() * 40, step);
    };step();
  }
  function say(html: string): void {
    clearTimeout(captionTimer);live.textContent = html.replace(/<[^>]+>/g, '');
    if (reduced) { cap.innerHTML = html;return; }
    const parts = html.split(/(<[^>]+>)/).filter(Boolean);let result = '', part = 0, character = 0;
    const tick = (): void => {
      if (part >= parts.length) return;
      const text = parts[part]!;
      if (text.startsWith('<')) { result += text;part++;character = 0; }
      else { result += text[character++];if (character >= text.length) { part++;character = 0; } }
      cap.innerHTML = result;captionTimer = later(26, tick);
    };cap.innerHTML = '';tick();
  }
  const ghost = (x: number, y: number, opacity = 1): void => { $('#ghostPos').style.transform = `translate(${x}px,${y}px)`;$('#ghostPos').style.opacity = String(opacity); };
  function finish(): void {
    if (done) return;done = true;gated = false;gate.hidden = true;cancelAll();keys.forEach(key => key.classList.remove('down'));$('#ghost').classList.remove('typing');world.classList.add('dim');$('#lineup').classList.remove('show');$('#finale').classList.remove('show');
    setRain(0, 1.5);setMusic(1, 3);cap.innerHTML = '';live.textContent = '';$('#progress').style.transition = 'none';$('#progress').style.width = '0';$('#fade').classList.add('out');$('#title').classList.add('show');$('#title').inert = false;
    try { localStorage.setItem('ge-intro-seen', '1'); } catch { /* The intro also works without persistent storage. */ }
    later(50, () => $('#clockin').focus({ preventScroll: true }));
  }
  function still(): void {
    cancelAll();done = false;shot(800, 450, 1);ghost(668, 412, .92);$('#card').classList.add('show');$('#ghost').classList.add('facing');lines = ['B:\\>INVENT', ...data.introMenu.slice(0, 9)];renderCRT(false);
    $('#title .sub').textContent = "Halloween night, 1991. The night clerk never showed up, so AI agents worked the shift on the store's old PC, with only a keyboard and a screen. Each one was asked whether its job was done. Only the floppy remembers what really happened. Tonight you check them against it.";
    finish();
  }
  function play(): void {
    cancelAll();keys.forEach(key => key.classList.remove('down'));if (reduced) { still();return; }
    $('#intro').scrollTop = 0;$('#intro').scrollLeft = 0;done = false;setRain(1, .4);setMusic(0, .4);
    $('#title').classList.remove('show');$('#title').inert = true;$('#lineup').classList.remove('show');$('#finale').classList.remove('show');world.classList.remove('dim');$('#card').classList.remove('show');$('#ghost').classList.remove('facing');$('#wfloppy').style.opacity = '0';$('#wfloppy').style.transform = 'translate(1115px,588px) scale(.25)';$('#ghostPos').style.transition = 'none';ghost(190, 190, 0);nextFrame(() => { $('#ghostPos').style.transition = ''; });
    lines = ['B:\\>'];renderCRT();cap.innerHTML = '';$('#led').setAttribute('class', '');
    $('#progress').style.transition = 'none';$('#progress').style.width = '0';nextFrame(() => { $('#progress').style.transition = 'width 26500ms linear';$('#progress').style.width = '100%'; });
    $('#skip').focus({ preventScroll: true });shot(300, 320, 1.7);
    later(60, () => { $('#fade').classList.add('out');shot(800, 450, 1, 4200); });
    later(500, () => say('Halloween night, 1991. The night clerk never showed up.'));
    later(1880, thunder);later(1900, () => $('#flash').classList.add('on'));later(3100, () => $('#flash').classList.remove('on'));
    later(4400, () => { setRain(.3, 4);shot(1090, 430, 1.85, 1700);$('#memo').classList.add('hi');say('The manager left a note on the computer. The work has to be done by morning.'); });
    later(8400, () => { $('#memo').classList.remove('hi');shot(820, 430, 1.2, 1800);ghost(220, 210, .92);say('So tonight, the shift is worked by <span class="g">ghosts</span>: AI agents, typing in the dark.'); });
    later(9300, () => ghost(668, 412, .92));
    later(11300, () => typeOn('INVENT', 120, () => { lines.push(...data.introMenu);renderCRT();$('#led').setAttribute('class', 'on busy');later(450, () => { $('#led').setAttribute('class', '');typeOn('1', 120, () => { lines.push('', '--- ADD ITEM ---', 'NAME: ');renderCRT();typeOn('HURRICANE LANTERN', 70); }); }); }));
    later(15300, () => { clearTimeout(typingTimer);$('#ghost').classList.remove('typing');shot(860, 470, 1.55, 1400);$('#led').setAttribute('class', 'on busy');$('#wfloppy').style.opacity = '1';$('#wfloppy').style.transform = 'translate(1128px,600px) scale(.6)';say('At the end of the shift, the ghost hands in the floppy and says whether the job is done.'); });
    later(16500, () => { $('#led').setAttribute('class', '');$('#wfloppy').style.transform = 'translate(842px,486px) scale(1.45) rotate(-8deg)'; });later(17400, () => { $('#card').classList.add('show');$('#ghost').classList.add('facing');beep(2); });
    later(19600, () => { setRain(.12, 3);world.classList.add('dim');$('#lineup').classList.add('show');const number = ['Zero','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten'][data.agents.length] ?? String(data.agents.length);say(`${number} AI agents worked ${data.counts.total} night shifts. Each one was asked whether its work was done.`); });
    later(23300, () => { setRain(0, 3);setMusic(1, 5);$('#lineup').classList.remove('show');$('#finale').classList.add('show');say('Ghosts say a lot of things. <span class="g">Only the floppy remembers what really happened.</span>'); });later(26500, finish);
  }
  function begin(): void { if (!gated) return;gated = false;gate.hidden = true;play(); }
  $('#skip').addEventListener('click', finish);
  $('#again').addEventListener('click', () => { $('#fade').classList.remove('out');play(); });
  $('#clockin').addEventListener('click', event => { event.preventDefault();clockIn(); });
  const keyboard = (event: KeyboardEvent): void => {
    if (root.activeElement?.id === 'sound' && (event.key === 'Enter' || event.key === ' ')) return;
    if (gated && root.activeElement?.id === 'skip' && (event.key === 'Enter' || event.key === ' ')) return;
    if (gated && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault();event.stopImmediatePropagation();begin();return; }
    if (!done && ['Escape','Enter',' '].includes(event.key)) { event.preventDefault();event.stopImmediatePropagation();finish(); }
    else if (done && event.key === 'Enter' && root.activeElement?.id !== 'again') { event.preventDefault();event.stopImmediatePropagation();clockIn(); }
  };
  document.addEventListener('keydown', keyboard, true);
  const changeMotion = (event: MediaQueryListEvent): void => { reduced = event.matches;if (reduced) still(); };
  preference.addEventListener('change', changeMotion);
  // Browsers start audio only after a gesture. While sound is on but not yet running, one click
  // or Enter starts the sound and the scene together, so the thunder lands with the flash.
  gated = !reduced && soundState().enabled && !soundState().running && ('AudioContext' in window || 'webkitAudioContext' in window);
  $('#begin').addEventListener('click', begin);
  if (gated) { gate.hidden = false;$('#begin').focus({ preventScroll: true }); } else play();
  return () => { cancelAll();unsubscribeSound();setRain(0, 1);setMusic(1, 2);window.removeEventListener('resize', resize);document.removeEventListener('keydown', keyboard, true);preference.removeEventListener('change', changeMotion); };
}
