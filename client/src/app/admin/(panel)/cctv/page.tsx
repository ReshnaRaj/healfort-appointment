'use client';

import { useState } from 'react';
import { Eye, EyeOff, Lock, MapPin, ShieldCheck, Video } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { StatusBadge } from '@/components/admin/status-badge';
import { LogsTab } from '@/components/admin/cctv/logs-tab';
import { ManageTab } from '@/components/admin/cctv/manage-tab';
import { ViewerDialog } from '@/components/admin/cctv/viewer-dialog';
import type { Camera } from '@/components/admin/cctv/types';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';

function CameraCard({ c, onOpen }: { c: Camera; onOpen: () => void }) {
  const reason = !c.isEnabled ? 'Disabled' : !c.canView ? 'No access' : !c.isSimulated && c.status !== 'ONLINE' ? `Camera ${c.status.toLowerCase()}` : null;
  return (
    <Card className="overflow-hidden">
      <div className="relative flex aspect-video items-center justify-center bg-slate-900 text-slate-400">
        {c.isSimulated
          ? <div className="text-center"><Video className="mx-auto h-8 w-8" /><p className="mt-1 text-sm font-semibold tracking-wide text-amber-400">SIMULATED</p></div>
          : <Video className="h-8 w-8" />}
        {/* "LIVE" is only ever shown for a real, enabled, reachable camera. */}
        {c.live && <Badge className="absolute left-2 top-2 bg-red-600 hover:bg-red-600">● LIVE</Badge>}
        {c.isSimulated && <Badge className="absolute left-2 top-2 bg-amber-500 text-black hover:bg-amber-500">SIMULATED</Badge>}
        {c.restricted && <Lock className="absolute right-2 top-2 h-4 w-4" aria-label="Restricted access" />}
      </div>
      <CardContent className="space-y-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0"><p className="truncate font-medium">{c.cameraName}</p><p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{c.location}</p></div>
          {c.isSimulated ? <Badge variant="outline">Demo</Badge> : <StatusBadge status={c.status} />}
        </div>
        {c.lastError && !c.isSimulated && <p className="line-clamp-2 text-xs text-muted-foreground">{c.lastError}</p>}
        <Button className="w-full" size="sm" disabled={!!reason} onClick={onOpen}>
          {reason ? <><EyeOff className="mr-2 h-4 w-4" />{reason}</> : <><Eye className="mr-2 h-4 w-4" />{c.isSimulated ? 'View demo' : 'View live'}</>}
        </Button>
      </CardContent>
    </Card>
  );
}

export default function CctvPage() {
  const { can } = useAuth();
  const { data, loading, error, reload } = useApi<Camera[]>('/admin/cctv/cameras');
  const [viewing, setViewing] = useState<Camera | null>(null);
  const manage = can('cctv:manage');
  const logs = can('cctv:logs');

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">CCTV monitoring</h1>
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck className="h-4 w-4" />Every view is logged. Streams are proxied by the server with short-lived tokens; camera credentials never reach your browser.</p>
      </div>
      <Tabs defaultValue="cameras">
        <TabsList><TabsTrigger value="cameras">Cameras</TabsTrigger>{manage && <TabsTrigger value="manage">Manage</TabsTrigger>}{logs && <TabsTrigger value="logs">Access log</TabsTrigger>}</TabsList>
        <TabsContent value="cameras">
          {error ? <ErrorState message={error} onRetry={reload} />
            : loading && !data ? <LoadingSkeleton rows={3} />
            : !data?.length ? <EmptyState title="No cameras available" description={manage ? 'Add a camera in the Manage tab.' : 'You have not been given access to any camera.'} />
            : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.map((c) => <CameraCard key={c.id} c={c} onOpen={() => setViewing(c)} />)}</div>}
        </TabsContent>
        {manage && <TabsContent value="manage"><ManageTab cameras={data} loading={loading} error={error} reload={reload} /></TabsContent>}
        {logs && <TabsContent value="logs"><LogsTab cameras={data} /></TabsContent>}
      </Tabs>
      <ViewerDialog camera={viewing} onClose={() => { setViewing(null); reload(); }} />
    </div>
  );
}
