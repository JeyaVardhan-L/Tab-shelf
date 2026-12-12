// Demo pages shared by the README pictures (shots.mjs) and the store pictures (tools/store-shots.mjs).
export const demo = [
  ['https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API', 'IndexedDB API - Web APIs', 'A low-level API for storing large amounts of structured data in the browser.', 'Learning', 0, true],
  ['https://react.dev/reference/react/useEffect', 'useEffect – React', 'A React Hook that lets you synchronize a component with an external system.', 'Learning', 0],
  ['https://github.com/JeyaVardhan-L/Tab-shelf', 'Tab Shelf: store tabs by date, carry windows between computers', 'Chrome extension. Plain JavaScript, no build step.', 'Projects', 0],
  ['https://news.ycombinator.com/item?id=1', 'Show HN: I keep 40 tabs open across 3 windows', 'Discussion about tab hoarding and browser memory.', 'Reading', 1],
  ['https://www.figma.com/community/file/1', 'Midnight UI kit – dark interface components', 'Cards, menus and segmented controls in a carbon palette.', 'Design', 1],
  ['https://arxiv.org/abs/1706.03762', 'Attention Is All You Need', 'The Transformer: a model architecture based solely on attention.', 'Reading', 1, true],
  ['https://docs.github.com/en/actions', 'GitHub Actions documentation', 'Automate, customize and run your software workflows.', 'Projects', 2],
  ['https://web.dev/articles/bfcache', 'Back/forward cache', 'Make pages load instantly when users go back and forward.', 'Learning', 2],
  ['https://www.youtube.com/watch?v=1', 'Designing calm interfaces – talk', 'Why quiet interfaces feel faster.', 'Design', 2]
];

// Puts the demo pages on the Shelf of an open extension page.
export const seed = (page) => page.evaluate(async (rows) => {
    const { change } = await import('./lib/db.js');
    const { pageKey, hostOf } = await import('./lib/url.js');
    const day = 864e5, now = Date.now();
    const recs = rows.map(([url, title, about, category, ago, fav], i) => {
      const t = now - ago * day - i * 7 * 60000;
      return { key: pageKey(url), url, host: hostOf(url), title, about, snippet: '', note: '', category, aiSummary: '', fav: !!fav, firstSaved: t, lastSaved: t, lastOpened: 0, buried: 0, saveCount: 1, batch: String(ago), win: 1, wins: 1, order: i };
    });
    await change('shelf', recs.map((r) => r.key), (_, k) => recs.find((r) => r.key === k));
  }, demo);
