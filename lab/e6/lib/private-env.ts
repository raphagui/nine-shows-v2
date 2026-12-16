import 'server-only';

export function privateEnvironmentReady() {
  return Boolean(process.env.LAB_PRIVATE_MARKER);
}
