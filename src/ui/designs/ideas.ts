import { animationPresets } from "~/core/animations";
import type { NewBadge, NewMessage } from "~/core/exchange";
import type { Messages } from "~/i18n";

const text = (value: string, more: Partial<NewMessage> = {}): NewMessage => ({
  content: { kind: "text", text: value, inlays: [], font: "bold", twoLines: false },
  mode: "left",
  speed: 6,
  flash: false,
  marquee: false,
  invert: false,
  ...more,
});

function preset(name: string): NewMessage {
  const { frames, speed } = animationPresets().find(({ id }) => id === name)!;
  return {
    content: { kind: "frames", frames },
    mode: "animation",
    speed,
    flash: false,
    marquee: false,
    invert: false,
  };
}

/** Examples that show what a badge can do. */
export function ideas({ ideas: t }: Messages): NewBadge[] {
  return [
    {
      name: t.name.title,
      messages: [
        text(t.name.first, { mode: "up" }),
        text(t.name.second, { mode: "laser", speed: 7 }),
      ],
    },
    { name: t.hearts.title, messages: [preset("beating-hearts")] },
    { name: t.birthday.title, messages: [text(t.birthday.text)] },
    { name: t.open.title, messages: [text(t.open.text, { mode: "fixed", marquee: true })] },
    { name: t.pause.title, messages: [text(t.pause.text)] },
    { name: t.muncher.title, messages: [preset("muncher")] },
    {
      name: t.follow.title,
      messages: [text(t.follow.text, { mode: "right" }), preset("chevrons")],
    },
    { name: t.party.title, messages: [text(t.party.text, { flash: true }), preset("equalizer")] },
  ];
}
