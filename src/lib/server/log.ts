/**
 * One line per event. The signature has no place for a body, id, IP, token, hash, or phrase on
 * purpose: only a short event name, the status, and the duration.
 */
const EVENT = /^[a-z][a-z0-9_.]{0,40}$/;

export function logEvent(event: string, status: number, ms: number, sink: (line: string) => void = console.log): void {
  if (!EVENT.test(event)) return;
  sink(JSON.stringify({ ev: event, status, ms: Math.round(ms) }));
}
