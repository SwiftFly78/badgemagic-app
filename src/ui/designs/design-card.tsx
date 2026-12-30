import { Copy, EllipsisVertical, Send, Share2, Trash2 } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import type { Encoded } from "~/core/encode";
import type { Badge } from "~/core/message";
import { timeAgo, useText } from "~/i18n";
import { addBadge, removeBadge } from "~/storage/library";
import { LedDisplay } from "../parts/led-display";
import { Menu } from "../parts/menu";
import { tell } from "../parts/toast";
import { previewsOf, titleOf } from "../preview";
import { pathOf } from "../route";

interface TileProps {
  title: string;
  messages: readonly Encoded[];
  /** Each part stays on one line. */
  details?: readonly string[];
  href?: string;
  onOpen?: () => void;
  children?: ReactNode;
}

/** A small badge that comes alive under the pointer. */
export function Tile({ title, messages, details, href, onOpen, children }: TileProps) {
  const t = useText();
  const [active, setActive] = useState(false);
  const content = (
    <>
      <span className="design__case case">
        <LedDisplay messages={messages} playing={active} label={t.preview.label} />
      </span>
      <span className="design__name">
        <span>{title}</span>
        {details && (
          <small>
            {details.map((detail, i) => (
              <span key={detail}>
                {detail}
                {i < details.length - 1 && " ·"}{" "}
              </span>
            ))}
          </small>
        )}
      </span>
    </>
  );
  const handlers = {
    className: "design__open",
    onPointerEnter: () => setActive(true),
    onPointerLeave: () => setActive(false),
    onFocus: () => setActive(true),
    onBlur: () => setActive(false),
  };
  return (
    <li className="design">
      {href ? (
        <a href={href} {...handlers}>
          {content}
        </a>
      ) : (
        <button type="button" onClick={onOpen} {...handlers}>
          {content}
        </button>
      )}
      {children}
    </li>
  );
}

interface Props {
  badge: Badge;
  onSend: () => void;
  onShare: () => void;
}

export function DesignCard({ badge, onSend, onShare }: Props) {
  const t = useText();
  const messages = useMemo(() => previewsOf(badge.messages), [badge.messages]);
  const title = titleOf(badge);
  const count = badge.messages.length;
  const time = timeAgo(badge.updatedAt);
  return (
    <Tile
      title={title}
      messages={messages}
      details={count > 1 ? [t.designs.messages(count), time] : [time]}
      href={pathOf({ page: "design", id: badge.id })}
    >
      <Menu
        icon={EllipsisVertical}
        label={`${t.more}: ${title}`}
        className="design__menu"
        items={[
          { label: t.send.title, icon: Send, onSelect: onSend, disabled: !messages.length },
          { label: t.share.title, icon: Share2, onSelect: onShare },
          {
            label: t.duplicate,
            icon: Copy,
            onSelect: () => addBadge({ name: t.designs.copyOf(title), messages: badge.messages }),
          },
          {
            label: t.delete,
            icon: Trash2,
            danger: true,
            apart: true,
            onSelect: () =>
              tell(t.designs.deleted(title), { label: t.undo, run: removeBadge(badge.id) }),
          },
        ]}
      />
    </Tile>
  );
}
