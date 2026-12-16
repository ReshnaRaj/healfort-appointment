'use client';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PagesTab } from '@/components/admin/content/pages-tab';
import { BlogTab, GalleryTab, TestimonialsTab } from '@/components/admin/content/list-tabs';

export default function CmsPage() {
  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-semibold">Website content</h1><p className="text-sm text-muted-foreground">Edit as a draft, preview, then publish. Until published, the public website keeps showing the live version (or its built-in content).</p></div>
      <Tabs defaultValue="pages">
        <TabsList><TabsTrigger value="pages">Pages</TabsTrigger><TabsTrigger value="testimonials">Testimonials</TabsTrigger><TabsTrigger value="gallery">Gallery</TabsTrigger><TabsTrigger value="blog">Blog</TabsTrigger></TabsList>
        <TabsContent value="pages"><PagesTab /></TabsContent>
        <TabsContent value="testimonials"><TestimonialsTab /></TabsContent>
        <TabsContent value="gallery"><GalleryTab /></TabsContent>
        <TabsContent value="blog"><BlogTab /></TabsContent>
      </Tabs>
    </div>
  );
}
