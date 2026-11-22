import { describe, expect, it } from "vite-plus/test";
import {
  decode,
  decodeBig,
  encode,
  encodeBig,
  encodingLength,
  encodingLengthBig,
  unzigzag32,
  unzigzag64,
  write,
  writeBig,
  zigzag32,
  zigzag64,
} from "./index.ts";

describe("encodingLength", () => {
  it("computes byte length across all 7-bit boundaries up to MAX_SAFE_INTEGER", () => {
    expect(encodingLength(0)).toBe(1);
    expect(encodingLength(1)).toBe(1);
    expect(encodingLength(0x7f)).toBe(1);
    expect(encodingLength(0x80)).toBe(2);
    expect(encodingLength(0x3fff)).toBe(2);
    expect(encodingLength(0x4000)).toBe(3);
    expect(encodingLength(0x1fffff)).toBe(3);
    expect(encodingLength(0x200000)).toBe(4);
    expect(encodingLength(0xfffffff)).toBe(4);
    expect(encodingLength(0x10000000)).toBe(5);
    expect(encodingLength(0x7ffffffff)).toBe(5);
    expect(encodingLength(0x800000000)).toBe(6);
    expect(encodingLength(0x3ffffffffff)).toBe(6);
    expect(encodingLength(0x40000000000)).toBe(7);
    expect(encodingLength(0x1ffffffffffff)).toBe(7);
    expect(encodingLength(0x2000000000000)).toBe(8);
    expect(encodingLength(Number.MAX_SAFE_INTEGER)).toBe(8);
  });

  it("rejects negative, non-integer, and unsafe numbers", () => {
    expect(() => encodingLength(-1)).toThrow("varint: value must be a non-negative integer");
    expect(() => encodingLength(1.5)).toThrow("varint: value must be a non-negative integer");
    expect(() => encodingLength(Number.NaN)).toThrow(
      "varint: value must be a non-negative integer",
    );
    expect(() => encodingLength(Number.POSITIVE_INFINITY)).toThrow(
      "varint: value must be a non-negative integer",
    );
    expect(() => encodingLength(Number.MAX_SAFE_INTEGER + 1)).toThrow(
      "varint: value exceeds safe integer range",
    );
  });
});

describe("encodingLengthBig", () => {
  it("computes byte length across 7-bit boundaries up to MAX_U64", () => {
    expect(encodingLengthBig(0n)).toBe(1);
    expect(encodingLengthBig(0x7fn)).toBe(1);
    expect(encodingLengthBig(0x80n)).toBe(2);
    expect(encodingLengthBig(0x3fffn)).toBe(2);
    expect(encodingLengthBig(0x4000n)).toBe(3);
    expect(encodingLengthBig(0x7fffffffffffffffn)).toBe(9);
    expect(encodingLengthBig(0x8000000000000000n)).toBe(10);
    expect(encodingLengthBig(0xffffffffffffffffn)).toBe(10);
  });

  it("rejects negative and >64-bit bigints", () => {
    expect(() => encodingLengthBig(-1n)).toThrow("varint: value must be non-negative");
    expect(() => encodingLengthBig(0x10000000000000000n)).toThrow(
      "varint: value exceeds 64-bit range",
    );
  });
});

describe("encode, write, and decode (number)", () => {
  it("encodes and decodes standard LEB128 vectors", () => {
    expect(encode(0)).toEqual(new Uint8Array([0x00]));
    expect(encode(1)).toEqual(new Uint8Array([0x01]));
    expect(encode(127)).toEqual(new Uint8Array([0x7f]));
    expect(encode(128)).toEqual(new Uint8Array([0x80, 0x01]));
    expect(encode(300)).toEqual(new Uint8Array([0xac, 0x02]));
    expect(encode(16384)).toEqual(new Uint8Array([0x80, 0x80, 0x01]));
    expect(encode(Number.MAX_SAFE_INTEGER)).toEqual(
      new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x0f]),
    );
  });

  it("round-trips safe integers across all byte lengths and 32-bit boundaries", () => {
    const samples = [
      0,
      1,
      127,
      128,
      255,
      300,
      16383,
      16384,
      2097151,
      2097152,
      268435455,
      268435456,
      0x7fffffff,
      0x80000000,
      0xffffffff,
      34359738367,
      34359738368,
      4398046511103,
      4398046511104,
      562949953421311,
      562949953421312,
      Number.MAX_SAFE_INTEGER,
    ];
    for (const sample of samples) {
      const encoded = encode(sample);
      const decoded = decode(encoded);
      expect(decoded).toEqual({ value: sample, offset: encoded.length });
    }
  });

  it("writes and decodes multiple values sequentially in a shared buffer", () => {
    const values = [0, 300, 65535, Number.MAX_SAFE_INTEGER];
    const totalLength = values.reduce((sum, v) => sum + encodingLength(v), 0);
    const buffer = new Uint8Array(totalLength);

    let writeOffset = 0;
    for (const value of values) {
      writeOffset = write(value, buffer, writeOffset);
    }
    expect(writeOffset).toBe(totalLength);

    let readOffset = 0;
    for (const expected of values) {
      const result = decode(buffer, readOffset);
      expect(result.value).toBe(expected);
      readOffset = result.offset;
    }
    expect(readOffset).toBe(totalLength);
  });

  it("defaults offset to 0 in write", () => {
    const buffer = new Uint8Array(2);
    const nextOffset = write(300, buffer);
    expect(nextOffset).toBe(2);
    expect(buffer).toEqual(new Uint8Array([0xac, 0x02]));
  });

  it("throws on invalid offsets and target buffer overflow without mutating target", () => {
    const buffer = new Uint8Array([0xaa, 0xbb]);
    expect(() => write(1, buffer, -1)).toThrow("varint: offset must be a non-negative integer");
    expect(() => write(1, buffer, 1.5)).toThrow("varint: offset must be a non-negative integer");
    expect(() => write(300, buffer, 1)).toThrow("varint: target overflow");
    expect(buffer).toEqual(new Uint8Array([0xaa, 0xbb]));
  });

  it("throws on invalid offsets, truncated input, and safe integer overflow in decode", () => {
    expect(() => decode(new Uint8Array([0x00]), -1)).toThrow(
      "varint: offset must be a non-negative integer",
    );
    expect(() => decode(new Uint8Array([]))).toThrow("varint: truncated input");
    expect(() => decode(new Uint8Array([0x01]), 1)).toThrow("varint: truncated input");
    expect(() => decode(new Uint8Array([0x80]))).toThrow("varint: truncated input");
    expect(() => decode(new Uint8Array([0x80, 0x80]), 1)).toThrow("varint: truncated input");

    const unsafeAtEighthByte = new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x10]);
    expect(() => decode(unsafeAtEighthByte)).toThrow("varint: value exceeds safe integer range");

    const continuationPastEighthByte = new Uint8Array([
      0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01,
    ]);
    expect(() => decode(continuationPastEighthByte)).toThrow(
      "varint: value exceeds safe integer range",
    );
  });
});

describe("encodeBig, writeBig, and decodeBig (bigint)", () => {
  it("encodes and decodes 64-bit unsigned boundaries", () => {
    expect(encodeBig(0n)).toEqual(new Uint8Array([0x00]));
    expect(encodeBig(300n)).toEqual(new Uint8Array([0xac, 0x02]));
    expect(encodeBig(0xffffffffffffffffn)).toEqual(
      new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01]),
    );
  });

  it("produces identical bytes to encode for safe integers", () => {
    const samples = [0, 127, 128, 300, 65536, Number.MAX_SAFE_INTEGER];
    for (const sample of samples) {
      const asNumber = encode(sample);
      const asBigInt = encodeBig(BigInt(sample));
      expect(asBigInt).toEqual(asNumber);
      expect(decodeBig(asBigInt)).toEqual({ value: BigInt(sample), offset: asBigInt.length });
    }
  });

  it("writes and decodes multiple bigints sequentially in a shared buffer", () => {
    const values = [0n, 300n, 0x100000000000000n, 0xffffffffffffffffn];
    const totalLength = values.reduce((sum, v) => sum + encodingLengthBig(v), 0);
    const buffer = new Uint8Array(totalLength);

    let writeOffset = 0;
    for (const value of values) {
      writeOffset = writeBig(value, buffer, writeOffset);
    }
    expect(writeOffset).toBe(totalLength);

    let readOffset = 0;
    for (const expected of values) {
      const result = decodeBig(buffer, readOffset);
      expect(result.value).toBe(expected);
      readOffset = result.offset;
    }
    expect(readOffset).toBe(totalLength);
  });

  it("defaults offset to 0 in writeBig and throws on overflow without mutating target", () => {
    const buffer = new Uint8Array(2);
    expect(writeBig(300n, buffer)).toBe(2);
    expect(buffer).toEqual(new Uint8Array([0xac, 0x02]));
    expect(() => writeBig(1n, buffer, -1)).toThrow("varint: offset must be a non-negative integer");
    expect(() => writeBig(300n, buffer, 1)).toThrow("varint: target overflow");
    expect(buffer).toEqual(new Uint8Array([0xac, 0x02]));
  });

  it("throws on invalid offsets, truncated input, and 64-bit overflow in decodeBig", () => {
    expect(() => decodeBig(new Uint8Array([0x00]), -1)).toThrow(
      "varint: offset must be a non-negative integer",
    );
    expect(() => decodeBig(new Uint8Array([]))).toThrow("varint: truncated input");
    expect(() => decodeBig(new Uint8Array([0x01]), 1)).toThrow("varint: truncated input");
    expect(() => decodeBig(new Uint8Array([0x80]))).toThrow("varint: truncated input");

    const overflowAtTenthByte = new Uint8Array([
      0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x02,
    ]);
    expect(() => decodeBig(overflowAtTenthByte)).toThrow("varint: value exceeds 64-bit range");

    const continuationPastTenthByte = new Uint8Array([
      0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01,
    ]);
    expect(() => decodeBig(continuationPastTenthByte)).toThrow(
      "varint: value exceeds 64-bit range",
    );
  });
});

describe("zigzag32 and unzigzag32", () => {
  it("maps signed 32-bit integers to unsigned 32-bit integers and back", () => {
    const pairs: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [-1, 1],
      [1, 2],
      [-2, 3],
      [2, 4],
      [0x7fffffff, 0xfffffffe],
      [-0x80000000, 0xffffffff],
    ];
    for (const [signed, unsigned] of pairs) {
      expect(zigzag32(signed)).toBe(unsigned);
      expect(unzigzag32(unsigned)).toBe(signed);
    }
  });

  it("rejects out-of-range and non-integer inputs", () => {
    expect(() => zigzag32(1.5)).toThrow("varint: zigzag32 expects a 32-bit integer");
    expect(() => zigzag32(-0x80000001)).toThrow("varint: zigzag32 expects a 32-bit integer");
    expect(() => zigzag32(0x80000000)).toThrow("varint: zigzag32 expects a 32-bit integer");
    expect(() => unzigzag32(1.5)).toThrow("varint: unzigzag32 expects an unsigned 32-bit integer");
    expect(() => unzigzag32(-1)).toThrow("varint: unzigzag32 expects an unsigned 32-bit integer");
    expect(() => unzigzag32(0x100000000)).toThrow(
      "varint: unzigzag32 expects an unsigned 32-bit integer",
    );
  });
});

describe("zigzag64 and unzigzag64", () => {
  it("maps signed 64-bit bigints to unsigned 64-bit bigints and back", () => {
    const pairs: ReadonlyArray<readonly [bigint, bigint]> = [
      [0n, 0n],
      [-1n, 1n],
      [1n, 2n],
      [-2n, 3n],
      [2n, 4n],
      [0x7fffffffffffffffn, 0xfffffffffffffffen],
      [-0x8000000000000000n, 0xffffffffffffffffn],
    ];
    for (const [signed, unsigned] of pairs) {
      expect(zigzag64(signed)).toBe(unsigned);
      expect(unzigzag64(unsigned)).toBe(signed);
    }
  });

  it("rejects out-of-range 64-bit bigints", () => {
    expect(() => zigzag64(-0x8000000000000001n)).toThrow(
      "varint: zigzag64 expects a 64-bit integer",
    );
    expect(() => zigzag64(0x8000000000000000n)).toThrow(
      "varint: zigzag64 expects a 64-bit integer",
    );
    expect(() => unzigzag64(-1n)).toThrow("varint: unzigzag64 expects an unsigned 64-bit integer");
    expect(() => unzigzag64(0x10000000000000000n)).toThrow(
      "varint: unzigzag64 expects an unsigned 64-bit integer",
    );
  });
});
