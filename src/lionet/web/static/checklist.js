// While the check runs, the table follows the status route; the page keeps its scroll and the focused row keeps the focus.
const block = () => document.querySelector(".lionet-list[data-status]");

async function swap() {
  const response = await fetch(block().dataset.rows).catch(() => null);
  const fresh = response?.ok && new DOMParser().parseFromString(await response.text(), "text/html").querySelector(".lionet-list");
  if (!fresh) return;
  const wrap = () => block().querySelector(".lionet-table-wrap");
  const [left, y, row] = [wrap().scrollLeft, window.scrollY, document.activeElement?.closest("tr[id]")?.id];
  block().replaceWith(fresh);
  wrap().scrollLeft = left;
  window.scrollTo(window.scrollX, y);
  if (row) document.getElementById(row)?.querySelector("button, a")?.focus({preventScroll: true});
}

async function poll() {
  const response = await fetch(block().dataset.status).catch(() => null);
  const now = response?.ok ? await response.json() : null;
  if (now && now.progress !== block().dataset.progress) await swap();
  if (!now || now.running || now.progress !== block().dataset.progress) setTimeout(poll, 2000);
}

if (block()?.dataset.progress.endsWith("running")) setTimeout(poll, 2000);
