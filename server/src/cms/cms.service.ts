import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { assertJsonSize, sanitizeJson, slugify, uniqueSlug } from '../common/utils/content';
import { pageMeta, skip } from '../common/utils/pagination';
import { CmsListQuery, CreateBlogDto, CreateGalleryDto, CreateTestimonialDto, SavePageDto, UpdateBlogDto, UpdateGalleryDto, UpdateTestimonialDto } from './dto/cms.dto';

const KEY_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

@Injectable()
export class CmsService {
  constructor(private prisma: PrismaService) {}

  // ───── Pages (draft → publish) ─────
  private assertKey(key: string) { if (!KEY_RE.test(key) || key.length > 60) throw new BadRequestException('Invalid page key'); }
  private view(p: { key: string; title: string; draft: unknown; published: unknown; status: string; seoTitle: string | null; seoDescription: string | null; publishedAt: Date | null; updatedAt: Date; createdAt: Date; id: string }) {
    return { ...p, hasUnpublishedChanges: p.status === 'PUBLISHED' ? !same(p.draft, p.published) : true };
  }
  async listPages(clinicId: string) {
    const rows = await this.prisma.cmsContent.findMany({ where: { clinicId }, orderBy: { key: 'asc' } });
    return rows.map((r) => { const { draft, published, ...rest } = this.view(r); return rest; });
  }
  async getPage(clinicId: string, key: string) {
    this.assertKey(key);
    const p = await this.prisma.cmsContent.findUnique({ where: { clinicId_key: { clinicId, key } } });
    if (!p) throw new NotFoundException('Page not found');
    return this.view(p);
  }
  /** Saves to the DRAFT only – the live (published) copy never changes until publish(). */
  async saveDraft(clinicId: string, key: string, dto: SavePageDto) {
    this.assertKey(key);
    const content = sanitizeJson(dto.content) as Prisma.InputJsonObject; assertJsonSize(content);
    const data = { title: dto.title, draft: content, seoTitle: dto.seoTitle ?? null, seoDescription: dto.seoDescription ?? null };
    const p = await this.prisma.cmsContent.upsert({ where: { clinicId_key: { clinicId, key } }, create: { clinicId, key, ...data, status: 'DRAFT' }, update: data });
    return this.view(p);
  }
  async publish(clinicId: string, key: string) {
    const p = await this.getPage(clinicId, key);
    const r = await this.prisma.cmsContent.update({ where: { id: p.id }, data: { published: p.draft as Prisma.InputJsonObject, status: 'PUBLISHED', publishedAt: new Date() } });
    return this.view(r);
  }
  async unpublish(clinicId: string, key: string) {
    const p = await this.getPage(clinicId, key);
    return this.view(await this.prisma.cmsContent.update({ where: { id: p.id }, data: { status: 'DRAFT', published: Prisma.DbNull, publishedAt: null } }));
  }
  async removePage(clinicId: string, key: string) {
    const p = await this.getPage(clinicId, key);
    await this.prisma.cmsContent.delete({ where: { id: p.id } });
  }

  // ───── Testimonials ─────
  async listTestimonials(clinicId: string, q: CmsListQuery) {
    const where: Prisma.TestimonialWhereInput = { clinicId, deletedAt: null, ...(q.status ? { status: q.status } : {}), ...(q.search ? { OR: [{ authorName: { contains: q.search } }, { quote: { contains: q.search } }] } : {}) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.testimonial.findMany({ where, orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }], skip: skip(q.page, q.limit), take: q.limit }),
      this.prisma.testimonial.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }
  createTestimonial(clinicId: string, dto: CreateTestimonialDto) { return this.prisma.testimonial.create({ data: { ...dto, clinicId } }); }
  async updateTestimonial(clinicId: string, id: string, dto: UpdateTestimonialDto) {
    await this.own('testimonial', clinicId, id);
    return this.prisma.testimonial.update({ where: { id }, data: dto });
  }
  async removeTestimonial(clinicId: string, id: string) { await this.own('testimonial', clinicId, id); await this.prisma.testimonial.update({ where: { id }, data: { deletedAt: new Date(), status: 'DRAFT' } }); }

  // ───── Gallery ─────
  async listGallery(clinicId: string, q: CmsListQuery) {
    const where: Prisma.GalleryImageWhereInput = { clinicId, deletedAt: null, ...(q.status ? { status: q.status } : {}) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.galleryImage.findMany({ where, orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }], skip: skip(q.page, q.limit), take: q.limit }),
      this.prisma.galleryImage.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }
  createGallery(clinicId: string, dto: CreateGalleryDto) { return this.prisma.galleryImage.create({ data: { ...dto, clinicId, status: dto.status ?? 'DRAFT' } }); }
  async updateGallery(clinicId: string, id: string, dto: UpdateGalleryDto) { await this.own('galleryImage', clinicId, id); return this.prisma.galleryImage.update({ where: { id }, data: dto }); }
  async removeGallery(clinicId: string, id: string) { await this.own('galleryImage', clinicId, id); await this.prisma.galleryImage.update({ where: { id }, data: { deletedAt: new Date(), status: 'DRAFT' } }); }

  // ───── Blog ─────
  async listBlog(clinicId: string, q: CmsListQuery) {
    const where: Prisma.BlogPostWhereInput = { clinicId, deletedAt: null, ...(q.status ? { status: q.status } : {}), ...(q.search ? { OR: [{ title: { contains: q.search } }, { slug: { contains: q.search } }] } : {}) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.blogPost.findMany({ where, orderBy: { createdAt: 'desc' }, skip: skip(q.page, q.limit), take: q.limit, select: { id: true, slug: true, title: true, excerpt: true, coverImageUrl: true, authorName: true, status: true, publishedAt: true, createdAt: true, updatedAt: true } }),
      this.prisma.blogPost.count({ where }),
    ]);
    return { items, meta: pageMeta(total, q.page, q.limit) };
  }
  async getBlog(clinicId: string, id: string) { const b = await this.prisma.blogPost.findFirst({ where: { id, clinicId, deletedAt: null } }); if (!b) throw new NotFoundException('Post not found'); return b; }
  private blogSlugFree = (clinicId: string, ignoreId?: string) => async (slug: string) => !!(await this.prisma.blogPost.findFirst({ where: { clinicId, slug, ...(ignoreId ? { id: { not: ignoreId } } : {}) }, select: { id: true } }));
  async createBlog(clinicId: string, dto: CreateBlogDto) {
    const slug = await uniqueSlug(this.blogSlugFree(clinicId), dto.slug ?? slugify(dto.title, 'post'), !!dto.slug);
    const { slug: _s, ...data } = dto;
    return this.prisma.blogPost.create({ data: { ...data, clinicId, slug, publishedAt: dto.status === 'PUBLISHED' ? new Date() : null } });
  }
  async updateBlog(clinicId: string, id: string, dto: UpdateBlogDto) {
    const cur = await this.getBlog(clinicId, id);
    const { slug, ...data } = dto;
    if (slug) await uniqueSlug(this.blogSlugFree(clinicId, id), slug, true);
    const publishedAt = dto.status === 'PUBLISHED' ? (cur.publishedAt ?? new Date()) : dto.status === 'DRAFT' ? null : undefined;
    return this.prisma.blogPost.update({ where: { id }, data: { ...data, ...(slug ? { slug } : {}), ...(publishedAt !== undefined ? { publishedAt } : {}) } });
  }
  async removeBlog(clinicId: string, id: string) { await this.getBlog(clinicId, id); await this.prisma.blogPost.update({ where: { id }, data: { deletedAt: new Date(), status: 'DRAFT', publishedAt: null } }); }

  private async own(model: 'testimonial' | 'galleryImage', clinicId: string, id: string) {
    const row = await (this.prisma[model] as any).findFirst({ where: { id, clinicId, deletedAt: null }, select: { id: true } });
    if (!row) throw new NotFoundException('Not found');
  }
}
