/*
 * 组件行为 · 无依赖
 * - data-fd-reveal="目标 ID"：开关控制条件区。目标带 .fd-reveal 时做高度过渡并切换 inert，否则切换 hidden。
 * - data-fd-dialog-open="dialog ID"：打开原生对话框，关闭后焦点回到触发按钮（或 data-fd-return-focus 指定的后备元素）。
 * - data-fd-navbar="大标题 ID"：大标题滚到导航栏下方时给导航栏加 data-scrolled。
 * 框架项目可保留 HTML 语义和 CSS，把这些事件接到组件生命周期里。
 */
(() => {
  for (const control of document.querySelectorAll('input[type="checkbox"][data-fd-reveal]')) {
    const panel = document.getElementById(control.dataset.fdReveal);
    if (!panel) continue;
    const animated = panel.classList.contains("fd-reveal");

    function syncPanel() {
      const open = control.checked;
      if (!open && panel.contains(document.activeElement)) control.focus();
      if (animated) {
        panel.toggleAttribute("data-open", open);
        panel.inert = !open;
      } else {
        panel.hidden = !open;
      }
    }

    control.addEventListener("change", syncPanel);
    syncPanel();
  }

  const dialogTriggers = new WeakMap();

  for (const dialog of document.querySelectorAll("dialog[data-fd-dialog]")) {
    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      const trigger = dialogTriggers.get(dialog);
      if (!trigger) return;
      dialogTriggers.delete(dialog);
      trigger.focus();
      if (document.activeElement !== trigger && dialog.dataset.fdReturnFocus) {
        document.getElementById(dialog.dataset.fdReturnFocus)?.focus();
      }
    });
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const trigger = event.target.closest("button[data-fd-dialog-open]");
    if (!trigger) return;

    const dialog = document.getElementById(trigger.dataset.fdDialogOpen);
    if (!(dialog instanceof HTMLDialogElement) || !dialog.hasAttribute("data-fd-dialog") || dialog.open) return;

    dialogTriggers.set(dialog, trigger);
    dialog.returnValue = "";
    dialog.showModal();
  });

  for (const bar of document.querySelectorAll("[data-fd-navbar]")) {
    const title = document.getElementById(bar.dataset.fdNavbar);
    if (!title || !("IntersectionObserver" in window)) continue;

    const observer = new IntersectionObserver(
      ([entry]) => {
        const barBottom = bar.getBoundingClientRect().bottom;
        bar.toggleAttribute("data-scrolled", entry.boundingClientRect.bottom <= barBottom + 1);
      },
      { rootMargin: `-${Math.round(bar.offsetHeight)}px 0px 0px 0px`, threshold: [0, 1] },
    );
    observer.observe(title);
  }
})();
