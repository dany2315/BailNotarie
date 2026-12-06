"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, Loader2, AtSign } from "lucide-react";
import { createComment, getMentionableTeam } from "@/lib/actions/comments";
import { CommentTarget } from "@prisma/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface CommentFormProps {
  target: CommentTarget;
  targetId: string;
  onCommentAdded?: () => void;
}

type Mate = { id: string; name: string };

/** « @texte » juste avant le curseur, en début de note ou après un espace : la mention en cours de saisie. */
function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.length > 30 || /\n/.test(query)) return null;
  return { start: at, query };
}

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function CommentForm({ target, targetId, onCommentAdded }: CommentFormProps) {
  const [body, setBody] = useState("");
  const [isPending, startTransition] = useTransition();
  const [team, setTeam] = useState<Mate[] | null>(null);
  const [mentions, setMentions] = useState<Mate[]>([]);
  const [query, setQuery] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const textarea = useRef<HTMLTextAreaElement>(null);

  // La liste des collègues n'est chargée qu'une fois, au premier « @ ».
  useEffect(() => {
    if (!query || team) return;
    getMentionableTeam()
      .then(setTeam)
      .catch(() => setTeam([]));
  }, [query, team]);

  const choices = useMemo(() => {
    if (!query || !team) return [];
    const q = fold(query.query.trim());
    return team.filter((m) => !q || fold(m.name).split(/\s+/).some((part) => part.startsWith(q)) || fold(m.name).startsWith(q)).slice(0, 6);
  }, [query, team]);
  const listOpen = Boolean(query) && choices.length > 0;

  const onChange = (value: string, caret: number) => {
    setBody(value);
    setQuery(mentionQuery(value, caret));
    setActive(0);
  };

  const pick = (mate: Mate) => {
    if (!query) return;
    const caret = query.start + 1 + query.query.length;
    const inserted = `@${mate.name} `;
    const next = body.slice(0, query.start) + inserted + body.slice(caret);
    setBody(next);
    setMentions((prev) => (prev.some((m) => m.id === mate.id) ? prev : [...prev, mate]));
    setQuery(null);
    const position = query.start + inserted.length;
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(position, position);
    });
  };

  // Mentions encore présentes dans le texte (un « @Nom » effacé ne prévient plus personne).
  const kept = mentions.filter((m) => body.includes(`@${m.name}`));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!body.trim()) {
      toast.error("Le commentaire ne peut pas être vide");
      return;
    }

    startTransition(async () => {
      try {
        await createComment({
          target,
          targetId,
          body: body.trim(),
          mentionIds: kept.map((m) => m.id),
        });

        setBody("");
        setMentions([]);
        toast.success(kept.length ? `Note ajoutée, ${kept.map((m) => m.name).join(" et ")} ${kept.length > 1 ? "sont prévenus" : "est prévenu"}` : "Commentaire ajouté");
        onCommentAdded?.();
      } catch (error) {
        console.error("Error creating comment:", error);
        toast.error(error instanceof Error ? error.message : "Erreur lors de l'ajout du commentaire");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 border-t pt-4">
      <div className="relative space-y-2">
        <Textarea
          ref={textarea}
          placeholder="Ajouter un commentaire… (@ pour prévenir un collègue)"
          value={body}
          onChange={(e) => onChange(e.target.value, e.target.selectionStart ?? e.target.value.length)}
          onBlur={() => setTimeout(() => setQuery(null), 150)}
          rows={3}
          className="resize-none"
          disabled={isPending}
          aria-expanded={listOpen}
          aria-controls="mention-list"
          onKeyDown={(e) => {
            if (listOpen) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => (i + (e.key === "ArrowDown" ? 1 : choices.length - 1)) % choices.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                pick(choices[active] ?? choices[0]);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setQuery(null);
                return;
              }
            }
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              handleSubmit(e);
            }
          }}
        />
        {listOpen && (
          <ul
            id="mention-list"
            role="listbox"
            aria-label="Collègues à prévenir"
            className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-md border bg-popover p-1 shadow-md sm:right-auto sm:min-w-64"
          >
            {choices.map((mate, i) => (
              <li key={mate.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  // mousedown : choisir avant que le champ ne perde le focus.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(mate);
                  }}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-2 rounded-sm px-2 text-left text-sm sm:min-h-9",
                    i === active ? "bg-accent text-accent-foreground" : "hover:bg-muted",
                  )}
                >
                  <AtSign className="size-4 shrink-0 text-muted-foreground" />
                  {mate.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        {kept.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Sera prévenu{kept.length > 1 ? "s" : ""} : <span className="font-medium text-foreground">{kept.map((m) => m.name).join(", ")}</span>
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Tapez @ pour prévenir un collègue · Ctrl + Entrée pour envoyer
          </p>
          <Button type="submit" size="sm" disabled={!body.trim() || isPending}>
            {isPending ? (
              <>
                <Loader2 className="size-4 mr-2 animate-spin" />
                Envoi...
              </>
            ) : (
              <>
                <Send className="size-4 mr-2" />
                Envoyer
              </>
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}
