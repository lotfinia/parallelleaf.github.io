# Color schemes

The site's colors are **Mist Band** in light mode and **Canopy** in dark mode, both chosen in palette rounds on November 29, 2026. The site follows the visitor's system setting. They're Parallel Leaf's decision and aren't up for change in passing: a new look starts with a new round. These files aren't published.

- `archive/2026-11-29.css`: every scheme from the first round, and the palette it replaced, rewritten against Mist Band as built, so any one can come back. Its header says how. Those schemes are light-or-dark looks of their own, so each one sets every token, in both modes.
- `archive/2026-11-29-dark.css`: the dark mode round's three schemes, rewritten against the site as built. Each sets the dark-mode tokens only.
- `archive/marks/`: the leaf mark recolored for each scheme of the first round, at 256px with transparent corners. The dark schemes all keep the site's own mist mark.
- Each round's preview, with its switch, is on a tag: `schemes/2026-11-29-sky-sunset-cream-mist` for the first round and `schemes/2026-11-29-canopy-charcoal-dusk` for dark mode. Check out the tag and run `npm run dev` in `site/` to see it, or push the tag to a branch for a preview link.
- The switch itself stays on preview links between rounds, with only its Light, Dark, and Auto buttons (README, Colors). A new round lists its schemes in `site/src/data/schemes.json` and their colors in `site/public/schemes/schemes.css`.

## Archive

| Scheme | Round | Outcome | From |
|---|---|---|---|
| Canopy | 2026-11-29, dark mode | **Chosen**, built in as dark mode | The band's deep green (`#10261F`) as the page, lighter green cards, the band's mint as the accent, and the band a step darker (`#05110D`) |
| Charcoal | 2026-11-29, dark mode | Not chosen | Mist Band's layout at night: a near-black page (`#111312`) with the green band (`#0E3B29`) kept |
| Dusk | 2026-11-29, dark mode | Not chosen | A dim mode: a gray-green page (`#283730`), cards set into it, and the band unchanged |
| Mist Band | 2026-11-29 | **Chosen**, built in as light mode | Mist White with a deep-green band (`#10261F`) from the contact section through the footer |
| Forest | before 2026-11-29 | As built until Mist Band | The original deep green (`#0F4A32`) with a lime accent (`#B8E86B`) |
| Mist White | 2026-11-29 | Runner-up | Mist with the page and cards swapped: a near-white page, mist cards |
| Mist | 2026-11-29 | Not chosen | The mist icon: its mist as the page, its two greens as ink and accent |
| Sky | 2026-11-29 | Not chosen | The navy icon: its sky as the page, navy text, a lighter sky for buttons |
| Sunset | 2026-11-29 | Not chosen | The sunset icon: a plum page, its amber as the accent |
| Cream | 2026-11-29 | Not chosen | The cream icon: its cream as the page, cobalt as the accent, coral in the mark |
| Navy | 2026-11-29 | Dropped during the round | The navy icon with white text and an orange accent: too close to Forest |
| Fern | 2026-11-29 | Dropped during the round | Mist White with a more vivid green: indistinguishable from it on screen |
