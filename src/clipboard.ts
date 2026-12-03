/** Writes `text` to the clipboard.
 *
 *  The webview can expose the async API without granting it, in which case the
 *  promise may never settle. Callers show feedback optimistically; this helper
 *  races the write against a short timer and falls back to a hidden textarea so
 *  a copy never silently does nothing. */
export function writeClipboard(text: string) {
  const fallback = () => {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
    } catch {
      /* nothing else to try */
    }
    area.remove();
  };

  if (!navigator.clipboard) {
    fallback();
    return;
  }

  const write = navigator.clipboard.writeText(text).then(() => true);
  Promise.race([
    write,
    new Promise<boolean>((resolve) =>
      window.setTimeout(() => resolve(false), 300),
    ),
  ])
    .then((wrote) => {
      if (!wrote) fallback();
    })
    .catch(fallback);
}
