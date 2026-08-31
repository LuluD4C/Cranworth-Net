// Two-click confirm for destructive buttons - doesn't rely on window.confirm(),
// since native dialogs are disabled in some embedded browser contexts (they
// silently return false there, making the action look broken).
function confirmClick(btn, confirmLabel, onConfirm) {
  if (btn.dataset.confirming === 'true') {
    delete btn.dataset.confirming;
    onConfirm();
    return;
  }

  const original = btn.textContent;
  btn.dataset.confirming = 'true';
  btn.textContent = confirmLabel || 'Click again to confirm';

  setTimeout(() => {
    if (btn.dataset.confirming === 'true') {
      delete btn.dataset.confirming;
      btn.textContent = original;
    }
  }, 4000);
}
