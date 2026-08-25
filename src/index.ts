export interface DecodeResult<V> {
  value: V;
  offset: number;
}

const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const MAX_U64 = 0xffffffffffffffffn;
const MAX_BYTES_SAFE = 8;
const MAX_BYTES_U64 = 10;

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
  let n = 1;
  let v = value;
  while (v >= 0x80) {
    v = Math.floor(v / 128);
    n++;
  }
  return n;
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
  write(value, out, 0);
  return out;
}

export function encodeBig(value: bigint): Uint8Array {
  const out = new Uint8Array(encodingLengthBig(value));
  writeBig(value, out, 0);
  return out;
}

export function write(value: number, target: Uint8Array, offset = 0): number {
  assertOffset(offset);
  const len = encodingLength(value);
  if (offset + len > target.length) {
    throw new Error("varint: target overflow");
  }
  let i = offset;
  let v = value;
  while (v >= 0x80) {
    target[i] = (v % 128) + 0x80;
    v = Math.floor(v / 128);
    i++;
  }
  target[i] = v;
  return i + 1;
}

export function writeBig(value: bigint, target: Uint8Array, offset = 0): number {
  assertOffset(offset);
  const len = encodingLengthBig(value);
  if (offset + len > target.length) {
    throw new Error("varint: target overflow");
  }
  let i = offset;
  let v = value;
  while (v >= 0x80n) {
    target[i] = Number(v & 0x7fn) + 0x80;
    v >>= 7n;
    i++;
  }
  target[i] = Number(v);
  return i + 1;
}

export function decode(bytes: Uint8Array, offset = 0): DecodeResult<number> {
  assertOffset(offset);
  let value = 0;
  let scale = 1;
  let i = offset;
  for (;;) {
    if (i >= bytes.length) {
      throw new Error("varint: truncated input");
    }
    const b = bytes[i];
    value += (b & 0x7f) * scale;
    i++;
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
  let value = 0n;
  let shift = 0n;
  let i = offset;
  for (;;) {
    if (i >= bytes.length) {
      throw new Error("varint: truncated input");
    }
    const b = bytes[i];
    value |= BigInt(b & 0x7f) << shift;
    i++;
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
