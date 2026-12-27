// Shared helpers for the E2E scripts.

/**
 * Confirmations are in-app sheets (askConfirm), not browser dialogs. Like `page.on('dialog', accept)`
 * did for window.confirm, this auto-taps the sheet's confirm button whenever one opens.
 * Must be awaited before the page navigates.
 */
async function autoConfirm(page) {
  await page.addInitScript(() => {
    const tap = () => {
      const ok = document.querySelector('.confirm-sheet .confirm-ok');
      if (ok && !ok.dataset.autoTapped) {
        ok.dataset.autoTapped = '1';
        setTimeout(() => ok.click(), 60);
      }
    };
    // Observe the document itself: init scripts can run before <html> exists
    new MutationObserver(tap).observe(document, { childList: true, subtree: true });
  });
}

/** Selector for a "Paid by" chip. Accepts the old dropdown label too ("Alice (you)"). */
function payerChip(label) {
  return `.payer-chip[data-name="${String(label).replace(/ \(you\)$/, '')}"]`;
}

/** Go to a tab by name. On phones the bottom bar folds after scrolling down: open it first, like a person would. */
async function openTab(page, name) {
  const mini = page.locator('.bottom-bar.folded .tab-mini');
  if (await mini.count()) await mini.click();
  await page.click(`.tabs button:has-text("${name}")`);
}

module.exports = { autoConfirm, payerChip, openTab };
