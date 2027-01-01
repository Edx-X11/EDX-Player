/* Says when there's a new version. Asks GitHub at most once a day, and only says it once for each. (MIT) */
'use strict';
const Newer = (() => {
  const HOME = 'https://github.com/Edx-X11/EDX-Player/releases', nums = v => /^v?\d+\.\d+\.\d+$/.test(v || '') ? v.replace('v', '').split('.').map(Number) : null;
  const is = (old, v) => { const a = nums(old), b = nums(v); if (!a || !b) return false; for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return b[i] > a[i]; return false; };
  const open = url => Phone.on ? window.open(url, '_blank', 'noopener') : Host.call('open', { url });
  const mine = (v, l) => { const I = Host.info, n = `EDX-Player-${v}-${I.platform === 'darwin' ? 'mac' : I.platform}-${I.arch}.`, a = !Phone.on && l.find(a => a.name.startsWith(n)); return a && a.browser_download_url.startsWith(HOME + '/download/') ? a.browser_download_url : HOME + '/latest'; };
  let out = null; /** Looks now. Gives the new version, or nothing if this is the newest. */
  async function look() {
    const a = await fetch('https://api.github.com/repos/Edx-X11/EDX-Player/releases/latest', { headers: { Accept: 'application/vnd.github+json' } }); if (!a.ok) throw new Error('GitHub answered ' + a.status); const r = await a.json(), v = String(r.tag_name || '').replace(/^v/, '');
    out = is(Host.info.version, v) ? { v, url: mine(v, r.assets || []) } : null; tellAll('newer'); return out;
  }
  async function daily() {
    if (!Host.on || !Settings.v.updates || !nums(Host.info.version)) return; const k = await Store.load('newer', {}); if (Date.now() - (k.at || 0) < 864e5 && Date.now() > k.at) return;
    try { await look(); } catch (e) { return console.warn('No news of versions:', e.message); } const said = k.said === out?.v; Store.save('newer', { at: Date.now(), said: out?.v || k.said }); if (out && !said && await toast(`EDX Player ${out.v} is out.`, 'Download', 20000)) open(out.url).catch?.(oops);
  }
  /** Its part of Settings. */
  function panel() {
    const s = h('section', {}), draw = () => fill(s, h('h3', {}, 'New versions'), check('Say when there\'s a new one', Settings.v.updates, v => Settings.set('updates', v), 'Asks GitHub once a day'), h('div', { class: 'inline' }, out ? [h('button', { type: 'button', class: 'main', onclick: busy(() => open(out.url)) }, 'Download ' + out.v), h('button', { type: 'button', onclick: busy(() => open(HOME + '/tag/v' + out.v)) }, 'What\'s new')] : h('button', { type: 'button', onclick: busy(async () => { if (!await look()) toast('This is the newest one.'); else draw(); }) }, 'Look now'))); draw(); return s;
  }
  return { is, look, daily, panel, get out() { return out; } };
})();
