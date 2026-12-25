/** Full page loads on purpose: they drop everything the signed-in app still holds in memory. */
export const KEY_MISSING = "kunci";

export const toSignIn = (noKey = false) => window.location.replace(noKey ? `/masuk?alasan=${KEY_MISSING}` : "/masuk");
export const toSignUp = () => window.location.replace("/daftar");
