import { useState } from "react";
import { LifeBuoy, Loader2, MessageSquarePlus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { TicketImageGallery, TicketImagePicker } from "@/components/TicketImages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApiData } from "@/api/hooks";
import {
  IT_TICKET_PRIORITIES, IT_TICKET_TYPES, attachTicketImages, itTicketStatusLabel, itTicketTypeLabel, tenantItTickets,
  type ItTicket, type ItTicketPriority, type ItTicketType,
} from "@/api/itTickets";
import { toast } from "@/hooks/use-toast";
import { userMessage } from "@/lib/api";

/**
 * Tenant admin "Raise Ticket to IT": report a bug, request a service or send feedback to the
 * platform team. Saved to the master it_ticket table; the team works it from Todo Tickets and
 * their reply shows up here.
 */
export default function RaiseItTicket() {
  const { data: tickets, loading, error, reload } = useApiData(() => tenantItTickets.list(), [] as ItTicket[]);
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState<ItTicketType>("Bug");
  const [priority, setPriority] = useState<ItTicketPriority>("Medium");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  async function submit() {
    setSubmitting(true);
    try {
      const created = await tenantItTickets.create({ type, priority, title: title.trim(), description: description.trim() });
      const failed = await attachTicketImages(images, (file) => tenantItTickets.addImage(created.id, file));
      toast(failed
        ? { title: `Ticket ${created.reference} sent, but ${failed} image(s) did not upload`, description: "The IT team has your ticket.", variant: "error" }
        : { title: `Ticket ${created.reference} sent to IT`, description: "You can follow its status here." });
      setCreating(false); setImages([]); setTitle(""); setDescription(""); setType("Bug"); setPriority("Medium");
      reload();
    } catch (err) {
      toast({ title: "Could not raise the ticket", description: userMessage(err), variant: "error" });
    } finally { setSubmitting(false); }
  }

  return (
    <div>
      <PageHeader title="Raise Ticket to IT" description="Report a bug, request a service or share feedback with the platform IT team. They reply right here."
        actions={<Button onClick={() => setCreating(true)}><MessageSquarePlus className="h-4 w-4" /> Raise ticket</Button>} />
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
      {loading && tickets.length === 0 ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> :
        tickets.length === 0 ? (
          <EmptyState icon={LifeBuoy} title="No tickets yet" description="Something broken, or something you need? Raise a ticket and the IT team will pick it up."
            action={<Button onClick={() => setCreating(true)}><MessageSquarePlus className="h-4 w-4" /> Raise ticket</Button>} />
        ) : (
          <div className="grid gap-3">
            {tickets.map((t) => (
              <Card key={t.id} className="cursor-pointer p-4" onClick={() => setOpenId(openId === t.id ? null : t.id)}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{t.reference}</span>
                  <span className="font-medium">{t.title}</span>
                  <Badge variant="outline">{itTicketTypeLabel(t.type)}</Badge>
                  <Badge variant={t.status === "Done" || t.status === "Closed" ? "secondary" : "default"}>{itTicketStatusLabel(t.status)}</Badge>
                  <span className="ml-auto text-xs text-muted-foreground">{new Date(t.createdAtUtc).toLocaleString()}</span>
                </div>
                {openId === t.id && (
                  <div className="mt-3 space-y-3 border-t pt-3 text-sm">
                    <p className="whitespace-pre-wrap">{t.description}</p>
                    <TicketImageGallery count={t.imageCount ?? 0} load={(i) => tenantItTickets.image(t.id, i)} />
                    {t.resolution
                      ? <div className="rounded-lg bg-muted p-3"><p className="mb-1 text-xs font-semibold text-muted-foreground">Reply from IT</p><p className="whitespace-pre-wrap">{t.resolution}</p></div>
                      : <p className="text-xs text-muted-foreground">No reply yet.</p>}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

      <Dialog open={creating} onOpenChange={(o) => !o && !submitting && setCreating(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Raise Ticket to IT</DialogTitle>
            <DialogDescription>For a bug, include the page and what you expected to happen.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="it-type">Type</Label>
                <Select value={type} onValueChange={(v) => setType(v as ItTicketType)}>
                  <SelectTrigger id="it-type"><SelectValue /></SelectTrigger>
                  <SelectContent>{IT_TICKET_TYPES.map((x) => <SelectItem key={x.value} value={x.value}>{x.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="it-priority">Priority</Label>
                <Select value={priority} onValueChange={(v) => setPriority(v as ItTicketPriority)}>
                  <SelectTrigger id="it-priority"><SelectValue /></SelectTrigger>
                  <SelectContent>{IT_TICKET_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="it-title">Title</Label>
              <Input id="it-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Recordings page shows an error" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="it-desc">Details</Label>
              <Textarea id="it-desc" rows={5} value={description} maxLength={4000} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the problem or request…" />
            </div>
            <TicketImagePicker files={images} onChange={setImages} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)} disabled={submitting}>Cancel</Button>
            <Button onClick={() => void submit()} disabled={submitting || !title.trim() || !description.trim()}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Submit ticket
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
