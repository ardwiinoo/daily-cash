import { generateVAPIDKeys } from "web-push";

// Prints a fresh VAPID key pair for the owner to copy into Infisical. Never run this in CI or paste the output anywhere else.
const k = generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${k.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${k.privateKey}`);
console.log("VAPID_SUBJECT=mailto:<alamat kontak yang kamu pilih>");
