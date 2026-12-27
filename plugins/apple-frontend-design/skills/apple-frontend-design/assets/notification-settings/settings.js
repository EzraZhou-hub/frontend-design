// 页面状态只存在内存里，刷新恢复默认。开关的条件区与导航栏行为来自 ../starter/components.js。

const saveStatus = document.getElementById("save-status");
const bannerTitle = document.getElementById("banner-title");
const bannerText = document.getElementById("banner-text");

const previews = {
  full: { title: "林夏", text: "在「季度设计评审」中提及了你：导航的层级可以再收一点，你看看？" },
  sender: { title: "林夏", text: "提及了你" },
  hidden: { title: "协作空间", text: "1 条新提醒" },
};

function renderPreview(mode) {
  const preview = previews[mode] ?? previews.full;
  bannerTitle.textContent = preview.title;
  bannerText.textContent = preview.text;
}

// 每次更改都重新写入状态区，读屏会播报同一条结果
function announceSaved() {
  saveStatus.dataset.state = "success";
  saveStatus.textContent = "";
  requestAnimationFrame(() => { saveStatus.textContent = "已保存"; });
}

document.querySelector(".content").addEventListener("change", (event) => {
  if (event.target.name === "preview") renderPreview(event.target.value);
  announceSaved();
});

renderPreview(document.querySelector('input[name="preview"]:checked')?.value);

// 桌面侧栏：滚动时标出当前分组
const sections = [...document.querySelectorAll(".content > .fd-section[id]")];
const links = new Map(
  [...document.querySelectorAll('.sidebar a[href^="#"]')].map((link) => [link.hash.slice(1), link]),
);

function markCurrent(id) {
  for (const [sectionId, link] of links) {
    if (sectionId === id) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}

function updateCurrent() {
  const root = document.documentElement;
  const scrollable = root.scrollHeight > innerHeight + 2;
  const atBottom = innerHeight + scrollY >= root.scrollHeight - 2;
  let current = sections[0];
  for (const section of sections) {
    if (section.getBoundingClientRect().top <= innerHeight * 0.35) current = section;
  }
  if (scrollable && atBottom) current = sections.at(-1);
  if (current) markCurrent(current.id);
}

let frame = 0;
addEventListener("scroll", () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(updateCurrent);
}, { passive: true });
addEventListener("hashchange", () => markCurrent(location.hash.slice(1)));
updateCurrent();
