document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const menu = event.target.closest(".public-menu a")?.closest("details");
  if (menu) menu.open = false;
});
