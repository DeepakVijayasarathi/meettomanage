import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { MAX_TICKET_IMAGES, MAX_TICKET_IMAGE_BYTES, TICKET_IMAGE_TYPES } from "@/api/itTickets";

/** Optional screenshot picker. Each pick adds to the list, so images from several folders can be combined. */
export function TicketImagePicker({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const [problem, setProblem] = useState("");

  function add(picked: File[]) {
    const usable = picked.filter((f) => TICKET_IMAGE_TYPES.includes(f.type) && f.size <= MAX_TICKET_IMAGE_BYTES);
    const next = [...files, ...usable].slice(0, MAX_TICKET_IMAGES);
    setProblem(next.length < files.length + picked.length ? `Attach up to ${MAX_TICKET_IMAGES} PNG, JPG, GIF or WebP images of 5 MB or less.` : "");
    onChange(next);
  }

  return (
    <div className="grid gap-1.5 text-sm">
      <label className="grid gap-1.5">
        <span className="font-medium">Images (optional)</span>
        <input type="file" multiple accept={TICKET_IMAGE_TYPES.join(",")} className="text-sm"
          onChange={(e) => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      </label>
      {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
      {files.length > 0 && (
        <ul className="grid gap-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-xs">
              <span className="truncate">{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} className="text-muted-foreground hover:text-destructive"
                onClick={() => onChange(files.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A ticket's attached images. They need the signed-in session, so each is fetched and shown from a blob URL. */
export function TicketImageGallery({ count, load }: { count: number; load: (index: number) => Promise<Blob> }) {
  if (!count) return null;
  return (
    <div className="flex flex-wrap gap-3" onClick={(e) => e.stopPropagation()}>
      {Array.from({ length: count }, (_, i) => <TicketImage key={i} index={i} load={load} />)}
    </div>
  );
}

function TicketImage({ index, load }: { index: number; load: (index: number) => Promise<Blob> }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true, created = "";
    load(index).then(
      (blob) => { if (live) setUrl(created = URL.createObjectURL(blob)); },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; if (created) URL.revokeObjectURL(created); };
    // `load` is a new function on every render of the parent; the image only depends on its position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (failed) return <p className="text-xs text-destructive">Image {index + 1} could not be loaded.</p>;
  if (!url) return <div className="h-24 w-24 animate-pulse rounded-lg bg-muted" />;
  return (
    <a href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={`Attachment ${index + 1}`} className="h-24 w-24 rounded-lg border object-cover" />
    </a>
  );
}
