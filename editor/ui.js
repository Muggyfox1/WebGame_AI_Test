const tabs = document.querySelectorAll(".tab");
const contents = document.querySelectorAll(".tab-content");

function showTab(name) {
  contents.forEach((c) => {
    if (c.id === name) {
      c.classList.remove("hidden");
    } else {
      c.classList.add("hidden");
    }
  });
  tabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
}

tabs.forEach((t) => {
  t.addEventListener("click", () => showTab(t.dataset.tab));
});

export { showTab };
