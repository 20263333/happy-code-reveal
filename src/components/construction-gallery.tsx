import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fixStorageUrl } from '@/lib/storage-url';
import { formatDate } from '@/lib/constants';
import { useT } from '@/lib/i18n';

type Photo = { id: string; photo_path: string; note: string | null; taken_at: string; url: string | null };

/** Read-only photo report of one block, from the photos already attached to its stages and site. */
export function ConstructionGallery({ block, onClose }: { block: { id: string; name: string } | null; onClose: () => void }) {
  const { tr } = useT();
  const photos = useQuery({ queryKey: ['construction-gallery', block?.id], enabled: !!block, queryFn: async (): Promise<Photo[]> => {
    if (!block) return [];
    const { data, error } = await supabase.from('construction_photos').select('id, photo_path, note, taken_at').eq('project_id', block.id).order('taken_at', { ascending: false }).limit(120);
    if (error) throw error;
    const rows = data ?? [];
    if (!rows.length) return [];
    const signed = await supabase.storage.from('construction-photos').createSignedUrls(rows.map(row => row.photo_path), 3600);
    return rows.map((row, i) => { const url = signed.data?.[i]?.signedUrl; return { ...row, url: url ? fixStorageUrl(url) : null }; });
  }});
  return <Dialog open={!!block} onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
      <DialogHeader><DialogTitle>{tr('Галерея')} · {block?.name}</DialogTitle></DialogHeader>
      {photos.isError ? <p role="alert" className="text-sm text-destructive">{tr('Хатогӣ ҳангоми боркунӣ')}</p>
        : photos.isLoading ? <p role="status" className="text-sm text-muted-foreground">{tr('Загрузка…')}</p>
        : !photos.data?.length ? <p className="text-sm text-muted-foreground">{tr('Фотографий пока нет')}</p>
        : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{photos.data.map(photo => <figure key={photo.id} className="min-w-0 overflow-hidden rounded-lg border border-border bg-muted/30">
          {photo.url ? <a href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt={photo.note ?? block?.name ?? ''} loading="lazy" className="aspect-4/3 w-full object-cover" /></a> : <div className="aspect-4/3 w-full" />}
          <figcaption className="px-2 py-1.5 text-xs text-muted-foreground"><span className="block">{formatDate(photo.taken_at)}</span>{photo.note ? <span className="block break-words text-foreground">{photo.note}</span> : null}</figcaption>
        </figure>)}</div>}
    </DialogContent>
  </Dialog>;
}
