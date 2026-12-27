import { BadRequestException, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MAX_DOCUMENT_BYTES } from '@finance/shared';

export interface UploadedDocument {
  name: string;
  content: Buffer;
}

export type RawUpload = { originalname: string; buffer: Buffer } | undefined;

/** Accepts one file in the "file" field. */
export const AcceptDocument = () =>
  UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } }));

export function toUploadedDocument(file: RawUpload): UploadedDocument {
  if (!file) throw new BadRequestException('Choose a file to upload');
  // Browsers send the name as UTF-8, but the parser reads it as Latin-1.
  const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
  return { name, content: file.buffer };
}

export function cleanFileName(name: string): string {
  return (
    name
      .replace(/[\p{Cc}/\\]/gu, '')
      .trim()
      .slice(-150) || 'document'
  );
}
