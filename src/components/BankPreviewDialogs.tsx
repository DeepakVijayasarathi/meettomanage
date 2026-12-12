import { CheckCircle2, Circle, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ApiQuizQuestion } from "@/api/quizQuestions";
import type { ApiWhiteboardActivity, WhiteboardActivityMode } from "@/api/whiteboardActivities";

const MODE_LABEL: Record<WhiteboardActivityMode, string> = {
  DragDrop: "Drag & Drop",
  TagMatch: "Tag & Match",
  Hotspot: "Hotspot",
};

const MODE_HELP: Record<WhiteboardActivityMode, string> = {
  DragDrop: "Students drag each piece onto its matching label.",
  TagMatch: "Students tap a piece, then tap its matching label.",
  Hotspot: "Students click every piece marked as a target.",
};

function ScopeBadge({ courseName, departmentName }: { courseName: string | null; departmentName: string }) {
  return courseName ? <Badge variant="secondary">{courseName}</Badge> : <Badge variant="outline">{departmentName} (all courses)</Badge>;
}

/** Read-only look at one Activity Bank entry — what a teacher sees when they launch it in class. */
export function ActivityPreviewDialog({ activity, onClose }: { activity: ApiWhiteboardActivity | null; onClose: () => void }) {
  const items = activity ? [...activity.items].sort((a, b) => a.displayOrder - b.displayOrder) : [];
  const isHotspot = activity?.mode === "Hotspot";
  return (
    <Dialog open={!!activity} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        {activity && (
          <>
            <DialogHeader>
              <DialogTitle>{activity.prompt}</DialogTitle>
              <DialogDescription>{MODE_HELP[activity.mode]}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{MODE_LABEL[activity.mode] ?? activity.mode}</Badge>
              <ScopeBadge courseName={activity.courseName} departmentName={activity.departmentName} />
              <span className="text-xs text-muted-foreground">{items.length} items</span>
            </div>
            <ul className="grid max-h-[50vh] gap-2 overflow-y-auto pr-1 sm:grid-cols-2" aria-label="Activity items">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2">
                  <span className="text-2xl leading-none" aria-hidden="true">{item.emoji}</span>
                  {isHotspot ? (
                    item.isTarget ? (
                      <span className="flex items-center gap-1.5 text-sm font-medium text-primary"><Target className="h-4 w-4" />Target</span>
                    ) : (
                      <span className="text-sm text-muted-foreground">Distractor</span>
                    )
                  ) : (
                    <span className="min-w-0 truncate text-sm font-medium text-foreground">{item.label || "—"}</span>
                  )}
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Close</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Read-only look at one Quiz Bank question, with the correct answer marked. */
export function QuizQuestionPreviewDialog({ question, onClose }: { question: ApiQuizQuestion | null; onClose: () => void }) {
  const options = question ? [...question.options].sort((a, b) => a.displayOrder - b.displayOrder) : [];
  return (
    <Dialog open={!!question} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        {question && (
          <>
            <DialogHeader>
              <DialogTitle>{question.prompt}</DialogTitle>
              <DialogDescription>The live quiz shows these options to students; the correct one is marked here only.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <ScopeBadge courseName={question.courseName} departmentName={question.departmentName} />
              <span className="text-xs text-muted-foreground">{options.length} options</span>
            </div>
            <ul className="grid gap-2" aria-label="Answer options">
              {options.map((option) => (
                <li
                  key={option.id}
                  className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm ${option.isCorrect ? "border-success/40 bg-success/10 font-medium text-foreground" : "bg-muted/30 text-foreground"}`}
                >
                  {option.isCorrect ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" /> : <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">{option.text}</span>
                  {option.isCorrect && <Badge variant="outline">Correct</Badge>}
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Close</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
