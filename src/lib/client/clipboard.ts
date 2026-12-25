/** Both helpers never throw: the clipboard may be missing, or the browser may refuse the write. */
async function write(text: string): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const copyText = (text: string) => write(text);
export const clearClipboard = () => write("");
