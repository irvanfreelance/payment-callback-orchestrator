const SECRET_REF_PATTERN = /^env:\/\/[A-Z][A-Z0-9_]*$/;

export function isValidSecretRef(secretRef: string): boolean {
  return SECRET_REF_PATTERN.test(secretRef);
}

export function envNameFromSecretRef(secretRef: string): string {
  if (!secretRef.startsWith("env://")) {
    throw new Error("unsupported_secret_ref");
  }
  return secretRef.slice("env://".length);
}

export function resolveSecret(secretRef: string): string {
  const name = envNameFromSecretRef(secretRef);
  const value = process.env[name];
  if (!value) {
    throw new Error("secret_not_configured");
  }
  return value;
}

export function secretStatus(secretRef: string | null | undefined): {
  configured: boolean;
  env_name: string | null;
} {
  if (!secretRef || !secretRef.startsWith("env://")) {
    return { configured: false, env_name: null };
  }
  const envName = secretRef.slice("env://".length);
  return {
    configured: Boolean(process.env[envName]),
    env_name: envName,
  };
}

export function tryResolveSecret(secretRef: string | null | undefined): string | null {
  if (!secretRef) return null;
  try {
    return resolveSecret(secretRef);
  } catch {
    return null;
  }
}
