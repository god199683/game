/**
 * Pure TypeScript ROM patcher for GBA fan-translation patches (.ips, .bps, .ups).
 * Runs 100% locally in the browser without uploading ROM or patch files anywhere.
 */

export function isSupportedPatchFile(fileName: string): boolean {
  return /\.(ips|bps|ups)$/i.test(fileName);
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && start + i < bytes.length; i++) {
    out += String.fromCharCode(bytes[start + i]);
  }
  return out;
}

function applyIps(source: Uint8Array, patch: Uint8Array): Uint8Array {
  if (patch.length < 8 || readAscii(patch, 0, 5) !== 'PATCH') {
    throw new Error('유효한 IPS 패치 파일이 아닙니다 (PATCH 헤더 누락).');
  }

  let pos = 5;
  let maxLen = source.length;

  // First pass: calculate output size & validate
  const records: Array<
    | { type: 'copy'; offset: number; data: Uint8Array }
    | { type: 'rle'; offset: number; count: number; value: number }
  > = [];
  let truncateSize: number | null = null;

  while (pos + 3 <= patch.length) {
    if (patch[pos] === 0x45 && patch[pos + 1] === 0x4f && patch[pos + 2] === 0x46) {
      pos += 3;
      if (pos + 3 <= patch.length) {
        truncateSize = (patch[pos] << 16) | (patch[pos + 1] << 8) | patch[pos + 2];
      }
      break;
    }

    const offset = (patch[pos] << 16) | (patch[pos + 1] << 8) | patch[pos + 2];
    pos += 3;
    if (pos + 2 > patch.length) {
      throw new Error('IPS 패치 파일이 손상되었습니다.');
    }
    const size = (patch[pos] << 8) | patch[pos + 1];
    pos += 2;

    if (size === 0) {
      if (pos + 3 > patch.length) {
        throw new Error('IPS RLE 데이터가 손상되었습니다.');
      }
      const rleCount = (patch[pos] << 8) | patch[pos + 1];
      const rleVal = patch[pos + 2];
      pos += 3;
      records.push({ type: 'rle', offset, count: rleCount, value: rleVal });
      if (offset + rleCount > maxLen) maxLen = offset + rleCount;
    } else {
      if (pos + size > patch.length) {
        throw new Error('IPS 패치 데이터가 파일 끝을 초과했습니다.');
      }
      const slice = patch.subarray(pos, pos + size);
      pos += size;
      records.push({ type: 'copy', offset, data: slice });
      if (offset + size > maxLen) maxLen = offset + size;
    }
  }

  const outLen = truncateSize !== null ? truncateSize : maxLen;
  const target = new Uint8Array(outLen);
  target.set(source.subarray(0, Math.min(source.length, outLen)));

  for (const rec of records) {
    if (rec.type === 'copy') {
      const end = Math.min(rec.offset + rec.data.length, outLen);
      if (rec.offset < outLen) {
        target.set(rec.data.subarray(0, end - rec.offset), rec.offset);
      }
    } else {
      const end = Math.min(rec.offset + rec.count, outLen);
      if (rec.offset < outLen) {
        target.fill(rec.value, rec.offset, end);
      }
    }
  }

  return target;
}

function readVlq(bytes: Uint8Array, state: { pos: number }): number {
  let data = 0;
  let shift = 1;
  while (state.pos < bytes.length) {
    const x = bytes[state.pos++];
    data += (x & 0x7f) * shift;
    if (x & 0x80) break;
    shift *= 128;
    data += shift;
  }
  return data;
}

function applyBps(source: Uint8Array, patch: Uint8Array): Uint8Array {
  if (patch.length < 16 || readAscii(patch, 0, 4) !== 'BPS1') {
    throw new Error('유효한 BPS 패치 파일이 아닙니다 (BPS1 헤더 누락).');
  }

  const state = { pos: 4 };
  const sourceSize = readVlq(patch, state);
  const targetSize = readVlq(patch, state);
  const metadataSize = readVlq(patch, state);
  state.pos += metadataSize;

  if (source.length !== sourceSize) {
    // Allow minor padding mismatch only if close; otherwise warn clearly
    if (Math.abs(source.length - sourceSize) > 1024) {
      throw new Error(
        `원본 롬 크기가 패치 요구 크기(${(sourceSize / (1024 * 1024)).toFixed(1)} MB)와 다릅니다. 패치 대상 버전(일판/북미판 등)을 확인해 주세요.`,
      );
    }
  }

  const target = new Uint8Array(targetSize);
  const endPos = patch.length - 12; // last 12 bytes are source/target/patch CRC32
  let outputOffset = 0;
  let sourceRelativeOffset = 0;
  let targetRelativeOffset = 0;

  while (state.pos < endPos) {
    const data = readVlq(patch, state);
    const command = data & 3;
    let length = (data >> 2) + 1;

    if (command === 0) {
      // SourceRead
      while (length-- > 0 && outputOffset < targetSize) {
        target[outputOffset] = outputOffset < source.length ? source[outputOffset] : 0;
        outputOffset++;
      }
    } else if (command === 1) {
      // TargetRead
      while (length-- > 0 && outputOffset < targetSize) {
        target[outputOffset++] = patch[state.pos++];
      }
    } else if (command === 2) {
      // SourceCopy
      const rel = readVlq(patch, state);
      sourceRelativeOffset += (rel & 1 ? -1 : 1) * (rel >> 1);
      while (length-- > 0 && outputOffset < targetSize) {
        target[outputOffset++] =
          sourceRelativeOffset >= 0 && sourceRelativeOffset < source.length
            ? source[sourceRelativeOffset]
            : 0;
        sourceRelativeOffset++;
      }
    } else {
      // TargetCopy
      const rel = readVlq(patch, state);
      targetRelativeOffset += (rel & 1 ? -1 : 1) * (rel >> 1);
      while (length-- > 0 && outputOffset < targetSize) {
        target[outputOffset++] =
          targetRelativeOffset >= 0 && targetRelativeOffset < targetSize
            ? target[targetRelativeOffset]
            : 0;
        targetRelativeOffset++;
      }
    }
  }

  return target;
}

function applyUps(source: Uint8Array, patch: Uint8Array): Uint8Array {
  if (patch.length < 16 || readAscii(patch, 0, 4) !== 'UPS1') {
    throw new Error('유효한 UPS 패치 파일이 아닙니다 (UPS1 헤더 누락).');
  }

  const state = { pos: 4 };
  const inputSize = readVlq(patch, state);
  const outputSize = readVlq(patch, state);

  if (source.length !== inputSize && Math.abs(source.length - inputSize) > 1024) {
    throw new Error(
      `원본 롬 크기가 UPS 패치 요구 크기(${(inputSize / (1024 * 1024)).toFixed(1)} MB)와 다릅니다. 패치 대상 롬 버전을 확인해 주세요.`,
    );
  }

  const target = new Uint8Array(outputSize);
  target.set(source.subarray(0, Math.min(source.length, outputSize)));

  const endPos = patch.length - 12;
  let offset = 0;

  while (state.pos < endPos) {
    const relative = readVlq(patch, state);
    offset += relative;
    while (state.pos < endPos) {
      const xorByte = patch[state.pos++];
      if (xorByte === 0) {
        offset++;
        break;
      }
      if (offset < outputSize) {
        const orig = offset < source.length ? source[offset] : 0;
        target[offset] = orig ^ xorByte;
      }
      offset++;
    }
  }

  return target;
}

export function applyRomPatch(
  romBuffer: ArrayBuffer,
  patchBuffer: ArrayBuffer,
  patchFileName: string,
): ArrayBuffer {
  const source = new Uint8Array(romBuffer);
  const patch = new Uint8Array(patchBuffer);
  const header4 = readAscii(patch, 0, 4);
  const header5 = readAscii(patch, 0, 5);

  let result: Uint8Array;
  if (header5 === 'PATCH' || /\.ips$/i.test(patchFileName)) {
    result = applyIps(source, patch);
  } else if (header4 === 'BPS1' || /\.bps$/i.test(patchFileName)) {
    result = applyBps(source, patch);
  } else if (header4 === 'UPS1' || /\.ups$/i.test(patchFileName)) {
    result = applyUps(source, patch);
  } else {
    throw new Error('지원하지 않는 패치 형식입니다. .ips, .bps, .ups 파일만 적용할 수 있습니다.');
  }

  return result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength) as ArrayBuffer;
}
