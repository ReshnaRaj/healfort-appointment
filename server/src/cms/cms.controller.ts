import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { CmsService } from './cms.service';
import { CmsListQuery, CreateBlogDto, CreateGalleryDto, CreateTestimonialDto, SavePageDto, UpdateBlogDto, UpdateGalleryDto, UpdateTestimonialDto } from './dto/cms.dto';

@ApiTags('CMS')
@ApiCookieAuth()
@Controller('admin/cms')
export class CmsController {
  constructor(private svc: CmsService, private logs: ActivityLogsService) {}
  private log(u: AuthUser, c: string, m: ClientMetaData, action: string, id: string, summary: string) {
    return this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action, module: 'cms', entityId: id, summary, ip: m.ip });
  }

  // Pages
  @Permissions('cms:read') @Get('pages') pages(@ClinicId() c: string) { return this.svc.listPages(c); }
  @Permissions('cms:read') @Get('pages/:key') page(@ClinicId() c: string, @Param('key') key: string) { return this.svc.getPage(c, key); }
  /** Draft preview – identical payload shape to the public endpoint but includes unpublished changes. */
  @Permissions('cms:read') @Get('pages/:key/preview') async preview(@ClinicId() c: string, @Param('key') key: string) { const p = await this.svc.getPage(c, key); return { key: p.key, title: p.title, content: p.draft, seoTitle: p.seoTitle, seoDescription: p.seoDescription, preview: true }; }
  @Permissions('cms:write') @Put('pages/:key')
  async save(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('key') key: string, @Body() dto: SavePageDto, @ClientMeta() m: ClientMetaData) {
    const p = await this.svc.saveDraft(c, key, dto); await this.log(u, c, m, 'cms.draft_saved', key, `Draft of page "${key}" saved`); return p;
  }
  @Permissions('cms:write') @Post('pages/:key/publish') @HttpCode(200)
  async publish(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('key') key: string, @ClientMeta() m: ClientMetaData) {
    const p = await this.svc.publish(c, key); await this.log(u, c, m, 'cms.published', key, `Page "${key}" published`); return p;
  }
  @Permissions('cms:write') @Post('pages/:key/unpublish') @HttpCode(200)
  async unpublish(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('key') key: string, @ClientMeta() m: ClientMetaData) {
    const p = await this.svc.unpublish(c, key); await this.log(u, c, m, 'cms.unpublished', key, `Page "${key}" unpublished`); return p;
  }
  @Permissions('cms:write') @Delete('pages/:key') @HttpCode(200)
  async removePage(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('key') key: string, @ClientMeta() m: ClientMetaData) {
    await this.svc.removePage(c, key); await this.log(u, c, m, 'cms.page_deleted', key, `Page "${key}" deleted`); return { deleted: true };
  }

  // Testimonials
  @Permissions('cms:read') @Get('testimonials') testimonials(@ClinicId() c: string, @Query() q: CmsListQuery) { return this.svc.listTestimonials(c, q); }
  @Permissions('cms:write') @Post('testimonials')
  async createT(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Body() dto: CreateTestimonialDto, @ClientMeta() m: ClientMetaData) { const t = await this.svc.createTestimonial(c, dto); await this.log(u, c, m, 'testimonial.created', t.id, 'Testimonial added'); return t; }
  @Permissions('cms:write') @Patch('testimonials/:id')
  async updateT(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateTestimonialDto, @ClientMeta() m: ClientMetaData) { const t = await this.svc.updateTestimonial(c, id, dto); await this.log(u, c, m, 'testimonial.updated', id, 'Testimonial updated'); return t; }
  @Permissions('cms:write') @Delete('testimonials/:id') @HttpCode(200)
  async removeT(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @ClientMeta() m: ClientMetaData) { await this.svc.removeTestimonial(c, id); await this.log(u, c, m, 'testimonial.deleted', id, 'Testimonial deleted'); return { deleted: true }; }

  // Gallery
  @Permissions('cms:read') @Get('gallery') gallery(@ClinicId() c: string, @Query() q: CmsListQuery) { return this.svc.listGallery(c, q); }
  @Permissions('cms:write') @Post('gallery')
  async createG(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Body() dto: CreateGalleryDto, @ClientMeta() m: ClientMetaData) { const g = await this.svc.createGallery(c, dto); await this.log(u, c, m, 'gallery.created', g.id, 'Gallery image added'); return g; }
  @Permissions('cms:write') @Patch('gallery/:id')
  async updateG(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateGalleryDto, @ClientMeta() m: ClientMetaData) { const g = await this.svc.updateGallery(c, id, dto); await this.log(u, c, m, 'gallery.updated', id, 'Gallery image updated'); return g; }
  @Permissions('cms:write') @Delete('gallery/:id') @HttpCode(200)
  async removeG(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @ClientMeta() m: ClientMetaData) { await this.svc.removeGallery(c, id); await this.log(u, c, m, 'gallery.deleted', id, 'Gallery image deleted'); return { deleted: true }; }

  // Blog
  @Permissions('cms:read') @Get('blog') blog(@ClinicId() c: string, @Query() q: CmsListQuery) { return this.svc.listBlog(c, q); }
  @Permissions('cms:read') @Get('blog/:id') blogOne(@ClinicId() c: string, @Param('id') id: string) { return this.svc.getBlog(c, id); }
  @Permissions('cms:write') @Post('blog')
  async createB(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Body() dto: CreateBlogDto, @ClientMeta() m: ClientMetaData) { const b = await this.svc.createBlog(c, dto); await this.log(u, c, m, 'blog.created', b.id, `Post "${b.title}" created`); return b; }
  @Permissions('cms:write') @Patch('blog/:id')
  async updateB(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateBlogDto, @ClientMeta() m: ClientMetaData) { const b = await this.svc.updateBlog(c, id, dto); await this.log(u, c, m, dto.status === 'PUBLISHED' ? 'blog.published' : 'blog.updated', id, `Post "${b.title}" ${dto.status === 'PUBLISHED' ? 'published' : 'updated'}`); return b; }
  @Permissions('cms:write') @Delete('blog/:id') @HttpCode(200)
  async removeB(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @ClientMeta() m: ClientMetaData) { await this.svc.removeBlog(c, id); await this.log(u, c, m, 'blog.deleted', id, 'Post deleted'); return { deleted: true }; }
}
