'use client';

import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api/client';

const MAX = 2 * 1024 * 1024;

export function ImageUploader({ value, onChange, label = 'Upload image' }: { value?: string | null; onChange: (url: string | undefined) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file?: File) {
    if (!file) return;
    setError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setError('Use a JPEG, PNG or WebP image');
    if (file.size > MAX) return setError('Image must be 2 MB or smaller');
    setBusy(true);
    try {
      const fd = new FormData(); fd.append('file', file);
      const res = await fetch('/api/admin/uploads/image', { method: 'POST', body: fd, credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new ApiError(res.status, Array.isArray(json?.message) ? json.message[0] : json?.message ?? 'Upload failed');
      onChange(json.data.url);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Upload failed'); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        {value ? (
          <div className="relative h-20 w-20 overflow-hidden rounded-lg border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={value} alt="" className="h-full w-full object-cover" />
            <button type="button" onClick={() => onChange(undefined)} className="absolute right-0.5 top-0.5 rounded-full bg-background/90 p-0.5" aria-label="Remove image"><X className="h-3.5 w-3.5" /></button>
          </div>
        ) : <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed text-muted-foreground"><ImagePlus className="h-6 w-6" /></div>}
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{value ? 'Replace' : label}</Button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
