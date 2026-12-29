import { useEffect, useState } from "react";
import { type Bitmap, blank, COLS } from "~/core/bitmap";
import { isPaged } from "~/core/message";
import { useText } from "~/i18n";
import { changeClipart, changeMessage, newId, useLibrary } from "~/storage/library";
import { titleOf } from "../preview";
import { goBack, type Route } from "../route";
import { Studio } from "./studio";

/** Leaves when the thing to draw on does not exist. */
function useWayOut(missing: boolean, to: Route) {
  const status = useLibrary((library) => library.status);
  const gone = missing && status !== "loading";
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the disappearance counts
  useEffect(() => {
    if (gone) goBack(to);
  }, [gone]);
}

export function MessageStudio({ id, messageId }: { id: string; messageId: string }) {
  const badge = useLibrary((library) => library.badges.find((entry) => entry.id === id));
  const message = badge?.messages.find((entry) => entry.id === messageId);
  const [session] = useState(newId);
  const content = message?.content;
  const missing = !content || content.kind === "text";
  useWayOut(missing, { page: "design", id });
  if (missing || !message) return null;

  const animated = content.kind === "frames";
  const save = (frames: readonly Bitmap[]) =>
    changeMessage(
      id,
      messageId,
      {
        content: animated
          ? { kind: "frames", frames: [...frames] }
          : { kind: "drawing", picture: frames[0]! },
      },
      `draw.${session}`,
      true,
    );
  return (
    <Studio
      title={titleOf(badge!)}
      frames={
        animated ? content.frames : [content.picture.columns.length ? content.picture : blank(COLS)]
      }
      animated={animated}
      pages={isPaged(message.mode)}
      speed={message.speed}
      onChange={save}
      onClose={() => goBack({ page: "design", id })}
    />
  );
}

export function ClipartStudio({ id }: { id: string }) {
  const t = useText();
  const clipart = useLibrary((library) => library.cliparts.find((entry) => entry.id === id));
  useWayOut(!clipart, { page: "cliparts" });
  if (!clipart) return null;
  return (
    <Studio
      title={t.cliparts.edit}
      heading={
        <input
          className="designer__name"
          aria-label={t.cliparts.name}
          title={t.cliparts.name}
          placeholder={t.cliparts.name}
          value={clipart.name}
          maxLength={80}
          enterKeyHint="done"
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          onChange={(event) => changeClipart(id, { name: event.target.value })}
        />
      }
      frames={[clipart.picture]}
      animated={false}
      pages={false}
      speed={8}
      onChange={([picture]) => changeClipart(id, { picture: picture! })}
      onClose={() => goBack({ page: "cliparts" })}
    />
  );
}
