/** Closes the sheet around an element the way its X does, but without a question: for a button that says so. */
export const dismiss = (e: { currentTarget: Element }) => void e.currentTarget.closest("dialog")?.dispatchEvent(new Event("dismiss"));
