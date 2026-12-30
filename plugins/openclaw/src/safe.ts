/**
 * What may leave this plugin as text. Mail content, provider messages and policy reasons can be
 * written by anyone, so chat and logs get identifiers and codes that match a fixed shape.
 */

const IDENTIFIER = /^[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_-]{1,80}$/;
const CODE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

export const isIdentifier = (value: unknown, prefix?: string): value is string =>
  typeof value === "string" &&
  IDENTIFIER.test(value) &&
  (prefix === undefined || value.startsWith(`${prefix}_`));

export const safeId = (value: unknown): string => (isIdentifier(value) ? value : "unknown");

export const safeCode = (value: unknown): string | undefined =>
  typeof value === "string" && CODE.test(value) ? value : undefined;

const field = (error: unknown, name: string): unknown =>
  typeof error === "object" && error !== null ? Reflect.get(error, name) : undefined;

export const statusOf = (error: unknown): number | undefined => {
  const status = field(error, "status");
  return typeof status === "number" ? status : undefined;
};

/** Name a failure by its tag and status. The message can quote the server, so it is left out. */
export const describeFailure = (error: unknown): string => {
  const tag = safeCode(field(error, "_tag")) ?? safeCode(field(error, "name")) ?? "Error";
  const status = statusOf(error);
  return status === undefined ? tag : `${tag}, HTTP ${status}`;
};
