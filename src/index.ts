export interface DecodeResult<V> {
  value: V;
  offset: number;
}

const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const MAX_U64 = 0xffffffffffffffffn;
const MAX_BYTES_SAFE = 8;
const MAX_BYTES_U64 = 10;

const N1 = 0x80; // 2^7
const N2 = 0x4000; // 2^14
const N3 = 0x200000; // 2^21
const N4 = 0x10000000; // 2^28
const N5 = 0x800000000; // 2^35
const N6 = 0x40000000000; // 2^42
const N7 = 0x2000000000000; // 2^49

const assertOffset = (offset: number): void => {
  if (!Number.isInteger(offset) || offset < 0) {
    throw new Error("varint: offset must be a non-negative integer");
  }
};

const assertSafe = (value: number): void => {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error("varint: value must be a non-negative integer");
  }
  if (value > MAX_SAFE) {
    throw new Error("varint: value exceeds safe integer range");
  }
};

const assertU64 = (value: bigint): void => {
  if (value < 0n) {
    throw new Error("varint: value must be non-negative");
  }
  if (value > MAX_U64) {
    throw new Error("varint: value exceeds 64-bit range");
  }
};

export function encodingLength(value: number): number {
  assertSafe(value);
  if (value < N1) return 1;
  if (value < N2) return 2;
  if (value < N3) return 3;
  if (value < N4) return 4;
  if (value < N5) return 5;
  if (value < N6) return 6;
  if (value < N7) return 7;
  return 8;
}

export function encodingLengthBig(value: bigint): number {
  assertU64(value);
  let n = 1;
  let v = value;
  while (v >= 0x80n) {
    v >>= 7n;
    n++;
  }
  return n;
}

export function encode(value: number): Uint8Array {
  const out = new Uint8Array(encodingLength(value));
  writeUnchecked(value, out, 0);
  return out;
}

export function encodeBig(value: bigint): Uint8Array {
  const out = new Uint8Array(encodingLengthBig(value));
  writeBigUnchecked(value, out, 0);
  return out;
}

export function write(value: number, target: Uint8Array, offset = 0): number {
  assertOffset(offset);
  const len = encodingLength(value);
  if (offset + len > target.length) {
    throw new Error("varint: target overflow");
  }
  return writeUnchecked(value, target, offset);
}

export function writeBig(value: bigint, target: Uint8Array, offset = 0): number {
  assertOffset(offset);
  const len = encodingLengthBig(value);
  if (offset + len > target.length) {
    throw new Error("varint: target overflow");
  }
  return writeBigUnchecked(value, target, offset);
}

function writeUnchecked(value: number, target: Uint8Array, offset: number): number {
  let i = offset;
  let v = value;
  while (v > 0x7fffffff) {
    target[i++] = (v & 0x7f) | 0x80;
    v = Math.floor(v / 128);
  }
  while (v >= 0x80) {
    target[i++] = (v & 0x7f) | 0x80;
    v >>>= 7;
  }
  target[i] = v;
  return i + 1;
}

function writeBigUnchecked(value: bigint, target: Uint8Array, offset: number): number {
  let i = offset;
  let v = value;
  while (v >= 0x80n) {
    target[i++] = Number(v & 0x7fn) | 0x80;
    v >>= 7n;
  }
  target[i] = Number(v);
  return i + 1;
}

export function decode(bytes: Uint8Array, offset = 0): DecodeResult<number> {
  assertOffset(offset);
  const len = bytes.length;
  if (offset >= len) {
    throw new Error("varint: truncated input");
  }

  let b = bytes[offset]!;
  if (b < 0x80) {
    return { value: b, offset: offset + 1 };
  }

  let value = b & 0x7f;
  let i = offset + 1;
  let scale = 128;

  for (;;) {
    if (i >= len) {
      throw new Error("varint: truncated input");
    }
    b = bytes[i++]!;
    value += (b & 0x7f) * scale;
    if (b < 0x80) {
      if (value > MAX_SAFE) {
        throw new Error("varint: value exceeds safe integer range");
      }
      return { value, offset: i };
    }
    if (i - offset >= MAX_BYTES_SAFE) {
      throw new Error("varint: value exceeds safe integer range");
    }
    scale *= 128;
  }
}

export function decodeBig(bytes: Uint8Array, offset = 0): DecodeResult<bigint> {
  assertOffset(offset);
  const len = bytes.length;
  if (offset >= len) {
    throw new Error("varint: truncated input");
  }

  let b = bytes[offset]!;
  if (b < 0x80) {
    return { value: BigInt(b), offset: offset + 1 };
  }

  let value = BigInt(b & 0x7f);
  let shift = 7n;
  let i = offset + 1;

  for (;;) {
    if (i >= len) {
      throw new Error("varint: truncated input");
    }
    b = bytes[i++]!;
    value |= BigInt(b & 0x7f) << shift;
    if (b < 0x80) {
      if (value > MAX_U64) {
        throw new Error("varint: value exceeds 64-bit range");
      }
      return { value, offset: i };
    }
    if (i - offset >= MAX_BYTES_U64) {
      throw new Error("varint: value exceeds 64-bit range");
    }
    shift += 7n;
  }
}

export function zigzag32(value: number): number {
  if (!Number.isInteger(value) || value < -0x80000000 || value > 0x7fffffff) {
    throw new Error("varint: zigzag32 expects a 32-bit integer");
  }
  return ((value << 1) ^ (value >> 31)) >>> 0;
}

export function unzigzag32(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
    throw new Error("varint: unzigzag32 expects an unsigned 32-bit integer");
  }
  return (value >>> 1) ^ -(value & 1);
}

export function zigzag64(value: bigint): bigint {
  if (value < -0x8000000000000000n || value > 0x7fffffffffffffffn) {
    throw new Error("varint: zigzag64 expects a 64-bit integer");
  }
  return (value << 1n) ^ (value >> 63n);
}

export function unzigzag64(value: bigint): bigint {
  if (value < 0n || value > 0xffffffffffffffffn) {
    throw new Error("varint: unzigzag64 expects an unsigned 64-bit integer");
  }
  return (value >> 1n) ^ -(value & 1n);
}
