# tiny-varint

Unsigned LEB128 varints over `Uint8Array`.

## About

`tiny-varint` encodes and decodes protobuf-style varints with zero dependencies. The default path (`encode`, `decode`, `write`, `encodingLength`) covers `number` from `0` to `2^53 - 1`; the `Big` variants (`encodeBig`, `decodeBig`, `writeBig`, `encodingLengthBig`) cover the full unsigned 64-bit range through `bigint`.

`decode` reads at an offset and returns the offset past the varint, so consecutive fields parse without slicing. `write` places a varint into an existing buffer and returns the end offset; it checks capacity before touching a byte, so a failed write never leaves a partial encoding behind. `encodingLength` sizes buffers up front. Signed values compose through the zigzag transforms instead of a separate signed API—`zigzag32`/`unzigzag32` and `zigzag64`/`unzigzag64` round-trip `int32` and `int64`.

Out-of-range values, negative inputs, non-integer numbers, truncated encodings, and undersized targets throw `RangeError` instead of wrapping or coercing.

## Usage

```ts
import { encode, decode, write, encodingLength, zigzag32, unzigzag32 } from "tiny-varint";

encode(300); // Uint8Array [0xac, 0x02]
decode(new Uint8Array([0xac, 0x02])); // { value: 300, offset: 2 }

// Sequential fields via offset-in/out
const out = new Uint8Array(encodingLength(300) + encodingLength(7));
let offset = write(300, out, 0);
offset = write(7, out, offset);

// Signed values via zigzag
const wire = encode(zigzag32(-2)); // Uint8Array [0x03]
unzigzag32(decode(wire).value); // -2

// Full 64-bit range
import { encodeBig, decodeBig, zigzag64, unzigzag64 } from "tiny-varint";

decodeBig(encodeBig(0xffffffffffffffffn)); // { value: 18446744073709551615n, offset: 10 }
unzigzag64(decodeBig(encodeBig(zigzag64(-2n))).value); // -2n
```

## API

```ts
interface DecodeResult<V> {
  value: V;
  offset: number;
}

// Safe integers (0 .. Number.MAX_SAFE_INTEGER)
function encodingLength(value: number): number;
function encode(value: number): Uint8Array;
function write(value: number, target: Uint8Array, offset?: number): number;
function decode(input: Uint8Array, offset?: number): DecodeResult<number>;

// Unsigned 64-bit integers (0n .. 0xffffffffffffffffn)
function encodingLengthBig(value: bigint): number;
function encodeBig(value: bigint): Uint8Array;
function writeBig(value: bigint, target: Uint8Array, offset?: number): number;
function decodeBig(input: Uint8Array, offset?: number): DecodeResult<bigint>;

// Signed ZigZag transforms
function zigzag32(value: number): number;
function unzigzag32(value: number): number;
function zigzag64(value: bigint): bigint;
function unzigzag64(value: bigint): bigint;
```

## License

MIT
