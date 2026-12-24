const SECRET_REF_PATTERN = /^env:\/\/([A-Z][A-Z0-9_]*)$/;

export function parseSecretRef(secretRef: string): string {
  const match = SECRET_REF_PATTERN.exec(secretRef);
  if (!match) {
    throw new Error("unsupported_secret_ref");
  }
  return match[1];
}

export function resolveSecret(secretRef: string): string {
  const name = parseSecretRef(secretRef);
  const value = process.env[name];
  if (!value) {
    throw new Error("secret_not_configured");
  }
  return value;
}

export function isSecretConfigured(secretRef: string): boolean {
  try {
    const name = parseSecretRef(secretRef);
    return Boolean(process.env[name]);
  } catch {
    return false;
  }
}

export function maskSecretRef(secretRef: string): string {
  return secretRef;
}
