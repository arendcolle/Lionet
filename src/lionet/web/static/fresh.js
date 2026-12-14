// A page the browser restores from its back/forward cache shows the state from before an add or a skip, so it loads again.
addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
