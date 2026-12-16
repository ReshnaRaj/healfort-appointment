import { BadRequestException, Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { randomBytes } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { Permissions } from '../common/decorators';

export const UPLOAD_DIR = join(process.cwd(), 'uploads');
const MAX_BYTES = 2 * 1024 * 1024;

/** Detect the real image type from magic bytes – the client-supplied mimetype/extension is never trusted. */
function sniff(buf: Buffer): { ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png' };
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return { ext: 'webp' };
  return null;
}

@ApiTags('Uploads')
@ApiCookieAuth()
@Controller('admin/uploads')
export class UploadsController {
  @Post('image')
  @Permissions('doctors:write') // admin-level staff only (clinic admins / super admins)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } }))
  async image(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file uploaded');
    const kind = sniff(file.buffer);
    if (!kind) throw new BadRequestException('Only JPEG, PNG or WebP images are allowed');
    await mkdir(UPLOAD_DIR, { recursive: true });
    const name = `${randomBytes(16).toString('hex')}.${kind.ext}`;
    await writeFile(join(UPLOAD_DIR, name), file.buffer);
    return { url: `/api/uploads/${name}` };
  }
}
