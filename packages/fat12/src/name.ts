// DOS 8.3 short-name handling and validation.
//
// Ghost Exam stores files under uppercase, slash-separated, relative DOS paths.
// Every path component must be a valid 8.3 name. This module parses a path into
// components, validates each one, and converts to and from the 11-byte on-disk
// field (8 bytes name, 3 bytes extension, space-padded).

/** Characters that are illegal anywhere in a DOS 8.3 name. */
// Control chars (0x00-0x1F) plus the reserved set below are rejected.
const ILLEGAL_CHARS = new Set(
  [..."\"*+,/:;<=>?[\\]|", ..." "].map((c) => c.charCodeAt(0)),
);
// Note: "." is handled as the name/extension separator, not an illegal char.

export interface ParsedName {
  /** Up to 8 characters, uppercase, no padding. */
  readonly base: string;
  /** Up to 3 characters, uppercase, no padding (empty if none). */
  readonly ext: string;
}

export class InvalidNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidNameError";
  }
}

/** Validate and parse one 8.3 component (no slashes). Throws InvalidNameError. */
export function parseComponent(component: string): ParsedName {
  if (component.length === 0) {
    throw new InvalidNameError("Empty path component.");
  }
  if (component === "." || component === "..") {
    throw new InvalidNameError(`Reserved component "${component}" is not allowed in a path.`);
  }
  // A leading 0xE5 byte marks a deleted entry on disk; forbid it as a real name.
  if (component.charCodeAt(0) === 0xe5) {
    throw new InvalidNameError(`Component "${component}" starts with a reserved byte (0xE5).`);
  }

  const dot = component.indexOf(".");
  let base: string;
  let ext: string;
  if (dot === -1) {
    base = component;
    ext = "";
  } else {
    if (component.indexOf(".", dot + 1) !== -1) {
      throw new InvalidNameError(`"${component}" has more than one dot; 8.3 names allow one.`);
    }
    base = component.slice(0, dot);
    ext = component.slice(dot + 1);
  }

  if (base.length === 0) {
    throw new InvalidNameError(`"${component}" has an empty name before the dot.`);
  }
  if (base.length > 8) {
    throw new InvalidNameError(`"${component}" name part is longer than 8 characters.`);
  }
  if (ext.length > 3) {
    throw new InvalidNameError(`"${component}" extension is longer than 3 characters.`);
  }

  checkChars(base, component);
  checkChars(ext, component);

  if (base !== base.toUpperCase() || ext !== ext.toUpperCase()) {
    throw new InvalidNameError(`"${component}" must be upper case.`);
  }

  return { base, ext };
}

function checkChars(part: string, component: string): void {
  for (let i = 0; i < part.length; i++) {
    const code = part.charCodeAt(i);
    if (code < 0x20) {
      throw new InvalidNameError(`"${component}" contains a control character.`);
    }
    if (code > 0x7e) {
      throw new InvalidNameError(`"${component}" contains a non-ASCII character.`);
    }
    if (ILLEGAL_CHARS.has(code)) {
      throw new InvalidNameError(
        `"${component}" contains the illegal character "${part[i]}".`,
      );
    }
  }
}

/**
 * Parse a full relative DOS path into validated components.
 * Rejects absolute paths, empty paths and empty components.
 */
export function parsePath(path: string): ParsedName[] {
  if (typeof path !== "string" || path.length === 0) {
    throw new InvalidNameError("Path must be a non-empty string.");
  }
  if (path.startsWith("/") || path.startsWith("\\")) {
    throw new InvalidNameError(`Path "${path}" must be relative (no leading slash).`);
  }
  // Only forward slashes separate components in the public API.
  if (path.includes("\\")) {
    throw new InvalidNameError(`Path "${path}" must use "/" as the separator, not "\\".`);
  }
  const parts = path.split("/");
  if (parts.some((p) => p.length === 0)) {
    throw new InvalidNameError(`Path "${path}" has an empty component.`);
  }
  return parts.map(parseComponent);
}

/** True if the path is a valid relative 8.3 path. */
export function isValidPath(path: string): boolean {
  try {
    parsePath(path);
    return true;
  } catch {
    return false;
  }
}

/** Render a ParsedName as its canonical "BASE.EXT" (or "BASE") string. */
export function nameToString(name: ParsedName): string {
  return name.ext.length > 0 ? `${name.base}.${name.ext}` : name.base;
}

/** Encode a ParsedName into the 11-byte directory field (space padded). */
export function encode83(name: ParsedName): Uint8Array {
  const out = new Uint8Array(11);
  out.fill(0x20);
  for (let i = 0; i < name.base.length; i++) out[i] = name.base.charCodeAt(i);
  for (let i = 0; i < name.ext.length; i++) out[8 + i] = name.ext.charCodeAt(i);
  return out;
}

/** Decode an 11-byte directory field into a ParsedName. */
export function decode83(field: Uint8Array): ParsedName {
  let base = "";
  for (let i = 0; i < 8; i++) {
    const c = field[i] ?? 0x20;
    if (c === 0x20) break;
    base += String.fromCharCode(c);
  }
  let ext = "";
  for (let i = 8; i < 11; i++) {
    const c = field[i] ?? 0x20;
    if (c === 0x20) break;
    ext += String.fromCharCode(c);
  }
  return { base, ext };
}
