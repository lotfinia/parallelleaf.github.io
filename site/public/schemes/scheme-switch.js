/* The color-scheme switch for the palette round. Preview and development builds only: Base.astro loads it, after
   schemes.css, when the "Needs Parallel Leaf" notes show. Adapted from the palette-trial skill's stand-alone switch
   for this site's security policy, which blocks inline styles: the panel's styles are in schemes.css, and the
   chips are colored through the style object, which the policy allows.

   - Each scheme's rules in schemes.css are scoped to html[data-scheme='<id>'] and override the site's tokens.
   - data-schemes: [{id, name, chip: [ground, accent], theme, mark, source}]. theme is the theme-color for the
     browser's toolbar; mark is the recolored leaf mark that replaces /assets/icon.png.
   - data-built: {chip, theme} for the "As built" button.
   - ?scheme=<id> in any address picks one, and the choice persists across pages (?scheme= goes back to as built).
   - The panel and the script tag carry data-todo, so `npm run check:notes` fails if either reaches a production
     build. */
(function () {
  var me = document.currentScript;
  var d = document.documentElement;
  var schemes = [];
  try { schemes = JSON.parse((me && me.dataset.schemes) || '[]'); } catch (e) {}
  var built = {};
  try { built = JSON.parse((me && me.dataset.built) || '{}'); } catch (e) {}
  var known = {};
  schemes.forEach(function (s) { known[s.id] = s; });
  var MARK = '/assets/icon.png';

  function store(key, value) { try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch (e) {} }
  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }

  // The toolbar color and the mark follow the scheme. Marks are found once the page is parsed.
  var marks = [];
  function dress() {
    var s = known[d.dataset.scheme || ''];
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', (s && s.theme) || built.theme || meta.getAttribute('content'));
    marks.forEach(function (img) { img.src = (s && s.mark) || MARK; });
  }
  function setScheme(id) {
    if (id && known[id]) d.dataset.scheme = id; else delete d.dataset.scheme;
    dress();
  }

  // Before first paint: the address wins, then the last choice.
  var q = new URLSearchParams(location.search);
  if (q.has('scheme')) store('pv-scheme', q.get('scheme'));
  setScheme(read('pv-scheme'));

  function button(label, value, colours, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.value = value;
    if (title) b.title = title;
    var i = document.createElement('span');
    i.className = 'pv-sw__chip';
    i.setAttribute('aria-hidden', 'true');
    i.style.background = 'linear-gradient(135deg, ' + (colours[0] || '#888') + ' 50%, ' + (colours[1] || '#ccc') + ' 50%)';
    b.append(i, document.createTextNode(label));
    return b;
  }

  function mount() {
    marks = Array.prototype.filter.call(document.images, function (img) { return img.getAttribute('src') === MARK; });
    dress();
    var root = document.createElement('aside');
    root.className = 'pv-sw';
    root.setAttribute('aria-label', 'Color scheme (preview only)');
    root.setAttribute('data-todo', '');
    var label = document.createElement('span');
    label.className = 'pv-sw__label';
    label.textContent = 'Scheme';
    root.append(label, button('As built', '', built.chip || [], 'The site as it ships'));
    schemes.forEach(function (s) { root.append(button(s.name, s.id, s.chip || [], s.source)); });
    function sync() {
      root.querySelectorAll('button').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.value === (d.dataset.scheme || '')));
      });
    }
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      setScheme(b.value);
      store('pv-scheme', b.value);
      sync();
    });
    sync();
    document.body.append(root);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
