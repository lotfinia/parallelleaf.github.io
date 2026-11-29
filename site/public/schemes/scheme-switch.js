/* The color-scheme switch for the palette round. Preview and development builds only: Base.astro loads it, after
   schemes.css, when the "Needs Parallel Leaf" notes show. Adapted from the palette-trial skill's stand-alone switch
   for this site's security policy, which blocks inline styles: the panel's styles are in schemes.css, and the
   chips are colored through the style object, which the policy allows.

   - Each scheme's rules in schemes.css are scoped to html[data-scheme='<id>'] and override the site's tokens.
     This round's schemes are for dark mode, so they're also scoped to html[data-theme='dark'].
   - data-schemes: [{id, name, chip: [ground, accent], theme, mark, source}]. theme is the theme-color for the
     browser's toolbar in dark mode; mark (optional) is a recolored leaf mark that replaces /assets/icon.png.
   - data-built: {name, chip, theme, source} for the "As built" button. Its theme is the light toolbar color.
   - The mode: Light and Dark set data-theme on <html>. It starts from ?theme=light or ?theme=dark in the address,
     then the last choice, then the system setting, which it keeps following until one is clicked.
   - ?scheme=<id> in any address picks one, and both choices persist across pages. An empty value (?scheme= or
     ?theme=) goes back to as built, or to following the system.
   - "Scheme" collapses the panel to itself, with a summary of what's showing. Escape inside the panel does the
     same. The panel remembers whether it was open.
   - The panel and the script tag carry data-todo, so `npm run check:notes` fails if either reaches a production
     build. */
(function () {
  var me = document.currentScript;
  var d = document.documentElement;
  function parse(text, fallback) { try { return JSON.parse(text || ''); } catch (e) { return fallback; } }
  var schemes = parse(me && me.dataset.schemes, []);
  var built = parse(me && me.dataset.built, {});
  var known = {};
  schemes.forEach(function (s) { known[s.id] = s; });
  var MARK = '/assets/icon.png';
  var system = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function store(key, value) { try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch (e) {} }
  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function chosenMode() { var t = read('pv-theme'); return t === 'light' || t === 'dark' ? t : null; }

  // The toolbar color and the mark follow the scheme and the mode. Marks are found once the page is parsed.
  var marks = [];
  function dress() {
    var s = known[d.dataset.scheme || ''];
    var dark = d.dataset.theme === 'dark';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', (dark && s && s.theme) || built.theme || meta.getAttribute('content'));
    marks.forEach(function (img) { img.src = (dark && s && s.mark) || MARK; });
  }
  function apply() {
    var id = read('pv-scheme');
    if (id && known[id]) d.dataset.scheme = id; else delete d.dataset.scheme;
    d.dataset.theme = chosenMode() || (system && system.matches ? 'dark' : 'light');
    dress();
  }

  // Before first paint: the address wins, then the last choice.
  var q = new URLSearchParams(location.search);
  if (q.has('scheme')) store('pv-scheme', q.get('scheme'));
  if (q.has('theme')) store('pv-theme', q.get('theme'));
  apply();

  function button(label, value, colours, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.value = value;
    if (title) b.title = title;
    if (colours) {
      var i = document.createElement('span');
      i.className = 'pv-sw__chip';
      i.setAttribute('aria-hidden', 'true');
      i.style.background = 'linear-gradient(135deg, ' + (colours[0] || '#888') + ' 50%, ' + (colours[1] || '#ccc') + ' 50%)';
      b.append(i);
    }
    b.append(document.createTextNode(label));
    return b;
  }

  function mount() {
    marks = Array.prototype.filter.call(document.images, function (img) { return img.getAttribute('src') === MARK; });
    dress();
    var root = document.createElement('aside');
    root.className = 'pv-sw';
    root.setAttribute('aria-label', 'Color scheme (preview only)');
    root.setAttribute('data-todo', '');

    var label = document.createElement('button');
    label.type = 'button';
    label.className = 'pv-sw__label';
    label.setAttribute('aria-controls', 'pv-sw-options');
    var now = document.createElement('span');
    now.className = 'pv-sw__now';
    label.append(document.createTextNode('Scheme'), now);

    var options = document.createElement('div');
    options.className = 'pv-sw__options';
    options.id = 'pv-sw-options';
    options.append(button(built.name || 'As built', '', built.chip || [], built.source || 'The site as it ships'));
    schemes.forEach(function (s) { options.append(button(s.name, s.id, s.chip || [], s.source)); });
    var modes = document.createElement('div');
    modes.className = 'pv-sw__mode';
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', 'Mode');
    var light = button('Light', 'light', null, 'Light mode');
    var dark = button('Dark', 'dark', null, 'Dark mode');
    light.dataset.mode = dark.dataset.mode = '';
    modes.append(light, dark);
    options.append(modes);
    root.append(label, options);

    function setOpen(open) {
      options.hidden = !open;
      label.setAttribute('aria-expanded', String(open));
      root.dataset.open = String(open);
      store('pv-sw-collapsed', open ? '' : '1');
      sync();
    }
    function sync() {
      options.querySelectorAll('button').forEach(function (b) {
        var on = 'mode' in b.dataset ? b.value === d.dataset.theme : b.value === (d.dataset.scheme || '');
        b.setAttribute('aria-pressed', String(on));
      });
      var s = known[d.dataset.scheme || ''];
      now.textContent = options.hidden ? ' · ' + (s ? s.name : built.name || 'As built') + ', ' + (d.dataset.theme === 'dark' ? 'Dark' : 'Light') : '';
    }

    label.addEventListener('click', function () { setOpen(options.hidden); });
    options.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if ('mode' in b.dataset) store('pv-theme', b.value);
      else store('pv-scheme', b.value);
      apply();
      sync();
    });
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || options.hidden) return;
      setOpen(false);
      label.focus();
    });
    // Until a mode is chosen, follow the system setting as it changes.
    if (system && system.addEventListener) {
      system.addEventListener('change', function () { if (!chosenMode()) { apply(); sync(); } });
    }
    setOpen(read('pv-sw-collapsed') !== '1');
    document.body.append(root);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
