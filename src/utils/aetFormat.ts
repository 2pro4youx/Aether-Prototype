// ============================================================================
// Aether Encrypted Archive Format (.aet) — Binary AES-256-GCM Container
// ============================================================================
// Layout:
//   [0..7]   8 bytes  Magic: "AETHER\x01\x00"
//   [8]      1 byte   Flags bitmask:
//                       0x01 = gzip-compressed JSON payload
//                       0x02 = user passphrase-locked (else Aether automatic seal)
//                       0x04 = standalone library asset (else full/scoped backup)
//   [9]      1 byte   Cipher suite (0x01 = AES-256-GCM + PBKDF2-HMAC-SHA256)
//   [10..11] 2 bytes  uint16 BE: public non-sensitive header metadata length
//   [12..27] 16 bytes Cryptographically random PBKDF2 salt
//   [28..39] 12 bytes Cryptographically random AES-GCM IV
//   [40..43] 4 bytes  uint32 BE: PBKDF2 iteration count
//   [44..44+metaLen-1]  UTF-8 public metadata JSON (app, scope, exportedAt)
//   [44+metaLen..end]   AES-256-GCM ciphertext + 16-byte tag (header authenticated via AAD)
// ============================================================================

export const AET_MAGIC = new Uint8Array([0x41, 0x45, 0x54, 0x48, 0x45, 0x52, 0x01, 0x00]); // "AETHER\x01\x00"
export const AET_CIPHER_AES_256_GCM = 0x01;
export const AET_HEADER_FIXED_BYTES = 44;

export const AET_FLAG_COMPRESSED = 0x01;
export const AET_FLAG_PASSPHRASE = 0x02;
export const AET_FLAG_ASSET_KIND = 0x04;

const DEFAULT_SEAL_ITERATIONS = 120_000;
const PASSPHRASE_ITERATIONS = 210_000;
const MAX_META_BYTES = 4096;

// Domain-separated internal sealing material for standard zero-prompt .aet exports.
// Never stored in plaintext inside the archive; mixed with each file's 16-byte random salt + AAD.
const AETHER_SEAL_FRAGMENTS = [
  'aether-study-os',
  'binary-aet-container-v1',
  'aes-256-gcm-envelope',
  'eclipse-obsidian-lattice',
] as const;

export interface AetPublicMetadata {
  app: string;
  scope?: string;
  kind?: 'backup' | 'asset';
  exportedAt?: string;
}

export type InspectAetResult =
  | {
      ok: true;
      cipherSuite: number;
      flags: number;
      compressed: boolean;
      requiresPassphrase: boolean;
      kind: 'backup' | 'asset';
      iterations: number;
      salt: Uint8Array;
      iv: Uint8Array;
      headerBytes: Uint8Array;
      ciphertext: Uint8Array;
      meta: AetPublicMetadata;
    }
  | { ok: false; error: string };

export type DecodeAetResult =
  | {
      ok: true;
      jsonText: string;
      kind: 'backup' | 'asset';
      compressed: boolean;
      requiresPassphrase: boolean;
      meta: AetPublicMetadata;
    }
  | {
      ok: false;
      needsPassphrase?: boolean;
      wrongPassphrase?: boolean;
      error: string;
    };

function getWebCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this browser context.');
  }
  return subtle;
}

function buildAutomaticSealSecret(salt: Uint8Array, metaBytes: Uint8Array): Uint8Array {
  const encoder = new TextEncoder();
  const base = encoder.encode(AETHER_SEAL_FRAGMENTS.join('::'));
  const combined = new Uint8Array(base.length + salt.length + Math.min(metaBytes.length, 64));
  combined.set(base, 0);
  combined.set(salt, base.length);
  combined.set(metaBytes.subarray(0, 64), base.length + salt.length);
  return combined;
}

async function deriveAesGcmKey(
  rawSecret: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const subtle = getWebCrypto();
  const secretCopy = new Uint8Array(rawSecret);
  const saltCopy = new Uint8Array(salt);
  const keyMaterial = await subtle.importKey('raw', secretCopy, 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

async function tryGzipCompress(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('gzip');
    const copy = new Uint8Array(bytes);
    const stream = new Blob([copy]).stream().pipeThrough(cs);
    const compressedBuf = await new Response(stream).arrayBuffer();
    const out = new Uint8Array(compressedBuf);
    return out.length < bytes.length ? out : null;
  } catch {
    return null;
  }
}

async function gzipDecompress(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot decompress gzip-packed .aet archives.');
  }
  const ds = new DecompressionStream('gzip');
  const copy = new Uint8Array(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(ds);
  const decompressedBuf = await new Response(stream).arrayBuffer();
  return new Uint8Array(decompressedBuf);
}

export function isAetBinaryBuffer(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < AET_HEADER_FIXED_BYTES) return false;
  for (let i = 0; i < AET_MAGIC.length; i += 1) {
    if (bytes[i] !== AET_MAGIC[i]) return false;
  }
  return true;
}

export function inspectAetBuffer(bytes: Uint8Array): InspectAetResult {
  if (!isAetBinaryBuffer(bytes)) {
    return { ok: false, error: 'Not a valid .aet encrypted archive header.' };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = bytes[8];
  const cipherSuite = bytes[9];
  if (cipherSuite !== AET_CIPHER_AES_256_GCM) {
    return {
      ok: false,
      error: `Unsupported .aet cipher suite (${cipherSuite}). Please update Aether.`,
    };
  }

  const metaLen = view.getUint16(10, false);
  if (metaLen > MAX_META_BYTES || AET_HEADER_FIXED_BYTES + metaLen >= bytes.length) {
    return { ok: false, error: 'Corrupted .aet archive header metadata.' };
  }

  const salt = bytes.slice(12, 28);
  const iv = bytes.slice(28, 40);
  const iterations = view.getUint32(40, false);
  if (iterations < 10_000 || iterations > 5_000_000) {
    return { ok: false, error: 'Invalid .aet key-derivation parameters.' };
  }

  const metaEnd = AET_HEADER_FIXED_BYTES + metaLen;
  const metaBytes = bytes.slice(AET_HEADER_FIXED_BYTES, metaEnd);
  let meta: AetPublicMetadata = { app: 'Aether Study OS' };
  if (metaLen > 0) {
    try {
      const decodedMeta = new TextDecoder().decode(metaBytes);
      const parsed = JSON.parse(decodedMeta) as Partial<AetPublicMetadata>;
      if (parsed && typeof parsed === 'object') {
        meta = {
          app: typeof parsed.app === 'string' ? parsed.app : 'Aether Study OS',
          ...(typeof parsed.scope === 'string' ? { scope: parsed.scope } : {}),
          ...(parsed.kind === 'asset' || parsed.kind === 'backup' ? { kind: parsed.kind } : {}),
          ...(typeof parsed.exportedAt === 'string' ? { exportedAt: parsed.exportedAt } : {}),
        };
      }
    } catch {
      return { ok: false, error: 'Corrupted .aet envelope metadata.' };
    }
  }

  const ciphertext = bytes.slice(metaEnd);
  if (ciphertext.length < 16) {
    return { ok: false, error: 'Truncated .aet encrypted payload.' };
  }

  return {
    ok: true,
    cipherSuite,
    flags,
    compressed: Boolean(flags & AET_FLAG_COMPRESSED),
    requiresPassphrase: Boolean(flags & AET_FLAG_PASSPHRASE),
    kind: flags & AET_FLAG_ASSET_KIND ? 'asset' : 'backup',
    iterations,
    salt,
    iv,
    headerBytes: bytes.slice(0, metaEnd),
    ciphertext,
    meta,
  };
}

export async function encodeAetPackage(
  payload: unknown,
  options?: {
    passphrase?: string;
    scope?: string;
    kind?: 'backup' | 'asset';
    exportedAt?: string;
  }
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const jsonBytes = encoder.encode(JSON.stringify(payload));
  const gzipped = await tryGzipCompress(jsonBytes);
  const plaintext = gzipped ?? jsonBytes;

  const trimmedPass = options?.passphrase?.trim() || '';
  const hasPassphrase = trimmedPass.length > 0;
  const kind = options?.kind === 'asset' ? 'asset' : 'backup';

  let flags = 0;
  if (gzipped) flags |= AET_FLAG_COMPRESSED;
  if (hasPassphrase) flags |= AET_FLAG_PASSPHRASE;
  if (kind === 'asset') flags |= AET_FLAG_ASSET_KIND;

  const metaObj: AetPublicMetadata = {
    app: 'Aether Study OS',
    ...(options?.scope ? { scope: options.scope } : {}),
    kind,
    exportedAt: options?.exportedAt || new Date().toISOString(),
  };
  const metaBytes = encoder.encode(JSON.stringify(metaObj)).subarray(0, MAX_META_BYTES);

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const iterations = hasPassphrase ? PASSPHRASE_ITERATIONS : DEFAULT_SEAL_ITERATIONS;

  const headerBytes = new Uint8Array(AET_HEADER_FIXED_BYTES + metaBytes.length);
  headerBytes.set(AET_MAGIC, 0);
  headerBytes[8] = flags;
  headerBytes[9] = AET_CIPHER_AES_256_GCM;

  const view = new DataView(headerBytes.buffer);
  view.setUint16(10, metaBytes.length, false);
  headerBytes.set(salt, 12);
  headerBytes.set(iv, 28);
  view.setUint32(40, iterations, false);
  headerBytes.set(metaBytes, AET_HEADER_FIXED_BYTES);

  const secretBytes = hasPassphrase
    ? encoder.encode(trimmedPass)
    : buildAutomaticSealSecret(salt, metaBytes);

  const key = await deriveAesGcmKey(secretBytes, salt, iterations, 'encrypt');
  const subtle = getWebCrypto();
  const cipherBuffer = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: new Uint8Array(iv),
      additionalData: new Uint8Array(headerBytes),
    },
    key,
    new Uint8Array(plaintext)
  );

  const cipherBytes = new Uint8Array(cipherBuffer);
  const out = new Uint8Array(headerBytes.length + cipherBytes.length);
  out.set(headerBytes, 0);
  out.set(cipherBytes, headerBytes.length);
  return out;
}

export async function decodeAetPackage(
  bytes: Uint8Array,
  passphrase?: string
): Promise<DecodeAetResult> {
  const inspected = inspectAetBuffer(bytes);
  if (!inspected.ok) {
    return { ok: false, error: inspected.error };
  }

  const trimmedPass = passphrase?.trim() || '';
  if (inspected.requiresPassphrase && !trimmedPass) {
    return {
      ok: false,
      needsPassphrase: true,
      error: 'This .aet archive is protected with a passphrase. Enter it below to decrypt.',
    };
  }

  const encoder = new TextEncoder();
  const metaBytes = inspected.headerBytes.slice(AET_HEADER_FIXED_BYTES);
  const secretBytes = inspected.requiresPassphrase
    ? encoder.encode(trimmedPass)
    : buildAutomaticSealSecret(inspected.salt, metaBytes);

  let decryptedBytes: Uint8Array;
  try {
    const key = await deriveAesGcmKey(secretBytes, inspected.salt, inspected.iterations, 'decrypt');
    const subtle = getWebCrypto();
    const plainBuf = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: new Uint8Array(inspected.iv),
        additionalData: new Uint8Array(inspected.headerBytes),
      },
      key,
      new Uint8Array(inspected.ciphertext)
    );
    decryptedBytes = new Uint8Array(plainBuf);
  } catch {
    return {
      ok: false,
      needsPassphrase: inspected.requiresPassphrase,
      wrongPassphrase: inspected.requiresPassphrase,
      error: inspected.requiresPassphrase
        ? 'Incorrect passphrase or corrupted .aet file.'
        : 'Unable to decrypt this .aet file — it may be corrupted or modified.',
    };
  }

  try {
    const finalBytes = inspected.compressed
      ? await gzipDecompress(decryptedBytes)
      : decryptedBytes;
    const jsonText = new TextDecoder().decode(finalBytes);
    return {
      ok: true,
      jsonText,
      kind: inspected.kind,
      compressed: inspected.compressed,
      requiresPassphrase: inspected.requiresPassphrase,
      meta: inspected.meta,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to unpack decrypted .aet payload.',
    };
  }
}
