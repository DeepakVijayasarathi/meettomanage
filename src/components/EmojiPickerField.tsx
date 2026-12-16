import { useState } from "react";
import { SmilePlus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Curated, classroom-relevant set — not the full Unicode emoji table, which would make the
 *  picker an unscrollable wall of symbols with no relevance to what a matching/hotspot
 *  activity actually needs (fruit, animals, everyday objects a young child recognizes). */
const EMOJI_GROUPS: { label: string; emoji: string[] }[] = [
  { label: "Fruit & food", emoji: ["🍎", "🍌", "🍇", "🍊", "🍓", "🍉", "🍍", "🥝", "🥕", "🌽", "🍞", "🍕"] },
  { label: "Animals", emoji: ["🐶", "🐱", "🐭", "🐰", "🐻", "🦁", "🐯", "🐸", "🐷", "🐮", "🐔", "🐟", "🦋", "🐝", "🐢"] },
  { label: "Nature & weather", emoji: ["☀️", "🌙", "⭐", "☁️", "🌧️", "🌈", "🌳", "🌸", "🍂", "❄️"] },
  { label: "Everyday objects", emoji: ["👟", "🎈", "🚗", "🚢", "✈️", "🚲", "🏠", "📚", "✏️", "🎒", "⚽", "🎨", "🕐", "📱", "🔑"] },
  { label: "Faces & hands", emoji: ["😀", "😊", "😴", "😮", "👍", "👎", "👋", "🙌", "❤️", "🎉"] },
  { label: "Shapes & symbols", emoji: ["🔺", "🔵", "🟩", "⭐", "❤️", "➕", "➖", "✖️", "🔢", "🔤"] },
];

interface EmojiPickerFieldProps {
  value: string;
  onChange: (value: string) => void;
  "aria-label"?: string;
  className?: string;
}

/**
 * A button showing the chosen emoji; it opens a picker with a text box for typing or pasting any
 * other one. The popover is modal because this sits inside a Dialog, whose focus trap and scroll
 * lock otherwise stop the portalled picker being typed in or scrolled.
 */
export function EmojiPickerField({ value, onChange, className, ...aria }: EmojiPickerFieldProps) {
  const [open, setOpen] = useState(false);
  const label = aria["aria-label"] ?? "Emoji";

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger
        type="button"
        aria-label={value ? `${label}: ${value}` : `${label}: none chosen`}
        className={cn(
          "flex h-11 shrink-0 items-center justify-center rounded-lg border border-input bg-background text-lg transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className
        )}
      >
        {value || <SmilePlus className="h-5 w-5 text-muted-foreground" aria-hidden="true" />}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <Input
          aria-label={`${label}, type or paste`}
          placeholder="Type or paste any emoji"
          value={value}
          maxLength={16}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") setOpen(false);
          }}
          className="mb-3"
        />
        <div className="flex max-h-60 flex-col gap-3 overflow-y-auto pr-1">
          {EMOJI_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 text-2xs font-medium text-muted-foreground">{group.label}</p>
              <div className="grid grid-cols-8 gap-1">
                {group.emoji.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => {
                      onChange(e);
                      setOpen(false);
                    }}
                    aria-label={`Use ${e}`}
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-md text-lg leading-none transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      value === e && "bg-primary/10 ring-1 ring-primary"
                    )}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
