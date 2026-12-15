export function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}

export default { randomUUID };
