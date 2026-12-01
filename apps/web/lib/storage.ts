import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { DomainError, type StoredFile } from '@atalaya/core';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const ZIP_TYPES: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

/**
 * Tipo detectado por contenido (firma de bytes), no por la extensión ni el
 * Content-Type del navegador. Solo se aceptan formatos documentales.
 */
export function detectMimeType(bytes: Uint8Array, fileName: string): string | null {
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  if (starts([0x89, 0x50, 0x4e, 0x47])) return 'image/png';
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts([0x50, 0x4b, 0x03, 0x04])) {
    const ext = fileName.toLowerCase().split('.').pop() ?? '';
    return ZIP_TYPES[ext] ?? null; // OOXML es un zip; la extensión solo distingue entre ellos
  }
  return null;
}

/**
 * `STORAGE_DRIVER=fs` guarda en disco (`STORAGE_FS_DIR`): solo para desarrollo y
 * E2E, cuando no hay un servicio S3. En producción se usa S3.
 */
const isFsDriver = () => process.env.STORAGE_DRIVER === 'fs';

function fsPath(storageKey: string) {
  const root = resolve(process.env.STORAGE_FS_DIR ?? '.storage');
  const full = resolve(root, storageKey);
  if (!full.startsWith(root + sep)) throw new DomainError('validation', 'invalid_storage_key');
  return full;
}

let client: S3Client | null = null;
let bucketReady: Promise<void> | null = null;

function s3() {
  client ??= new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? 'us-east-1',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY ?? '',
      secretAccessKey: process.env.S3_SECRET_KEY ?? '',
    },
  });
  return client;
}

const bucket = () => process.env.S3_BUCKET ?? 'atalaya';

async function ensureBucket() {
  bucketReady ??= (async () => {
    try {
      await s3().send(new HeadBucketCommand({ Bucket: bucket() }));
    } catch {
      await s3().send(new CreateBucketCommand({ Bucket: bucket() }));
    }
  })().catch((e) => {
    bucketReady = null;
    throw e;
  });
  return bucketReady;
}

/** Valida y guarda un archivo subido bajo el prefijo de la organización. */
export async function storeUpload(organizationId: string, file: File): Promise<StoredFile> {
  if (file.size === 0) throw new DomainError('validation', 'empty_file');
  if (file.size > MAX_UPLOAD_BYTES) throw new DomainError('validation', 'file_too_large');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const fileName =
    Array.from(file.name, (ch) => (ch < ' ' || ch === '/' || ch === '\\' ? '_' : ch))
      .join('')
      .slice(0, 255) || 'archivo';
  const mimeType = detectMimeType(bytes, fileName);
  if (!mimeType) throw new DomainError('validation', 'unsupported_file_type');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const storageKey = `org/${organizationId}/documents/${randomUUID()}`;
  if (isFsDriver()) {
    const path = fsPath(storageKey);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return { storageKey, fileName, mimeType, sizeBytes: bytes.byteLength, sha256 };
  }
  await ensureBucket();
  await s3().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: storageKey,
      Body: bytes,
      ContentType: mimeType,
      Metadata: { sha256 },
    }),
  );
  return { storageKey, fileName, mimeType, sizeBytes: bytes.byteLength, sha256 };
}

export async function readStoredFile(storageKey: string): Promise<ReadableStream> {
  if (isFsDriver()) return Readable.toWeb(createReadStream(fsPath(storageKey))) as ReadableStream;
  const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: storageKey }));
  if (!res.Body) throw new DomainError('not_found');
  return res.Body.transformToWebStream();
}

export async function readUploadForm(req: Request): Promise<File> {
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) throw new DomainError('validation', 'file_required');
  return file;
}

/** Guarda bytes generados por el servidor (p. ej. certificados PDF). */
export async function storeGenerated(
  organizationId: string,
  folder: string,
  data: Uint8Array,
  contentType: string,
) {
  const sha256 = createHash('sha256').update(data).digest('hex');
  const storageKey = `org/${organizationId}/${folder}/${randomUUID()}`;
  if (isFsDriver()) {
    const path = fsPath(storageKey);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  } else {
    await ensureBucket();
    await s3().send(
      new PutObjectCommand({
        Bucket: bucket(),
        Key: storageKey,
        Body: data,
        ContentType: contentType,
      }),
    );
  }
  return { storageKey, sizeBytes: data.byteLength, sha256 };
}
