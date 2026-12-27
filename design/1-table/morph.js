// Turns the page into new HTML while the parts that stay keep their focus, their scroll and a click that is under way.
const same = (a, b) => a.nodeName === b.nodeName && a.dataset?.key === b.dataset?.key;

function sync(a, b) {
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  const from = [...a.childNodes];
  const to = [...b.childNodes];
  to.forEach((n, i) => {
    const old = from[i];
    if (!old) a.append(n);
    else if (!same(old, n)) old.replaceWith(n);
    else if (n.nodeType === 1) sync(old, n);
    else if (old.data !== n.data) old.data = n.data;
  });
  from.slice(to.length).forEach((n) => n.remove());
}

export function morph(node, html) {
  const next = node.cloneNode(false);
  next.innerHTML = html;
  sync(node, next);
}
