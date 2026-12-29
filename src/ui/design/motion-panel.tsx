import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Contrast,
  Film,
  Lightbulb,
  type LucideIcon,
  Snowflake,
  Square,
  SquareDashed,
  UnfoldHorizontal,
  Zap,
} from "lucide-react";
import { type Message, MODES, type Mode, SPEEDS, type Speed } from "~/core/message";
import { useText } from "~/i18n";
import { Slider } from "../parts/controls";

const ICONS: Record<Mode, LucideIcon> = {
  left: ArrowLeft,
  right: ArrowRight,
  up: ArrowUp,
  down: ArrowDown,
  fixed: Square,
  animation: Film,
  snowflake: Snowflake,
  picture: UnfoldHorizontal,
  laser: Zap,
};

const EFFECTS = [
  { id: "flash", icon: Lightbulb },
  { id: "marquee", icon: SquareDashed },
  { id: "invert", icon: Contrast },
] as const;

interface Props {
  message: Message;
  onChange: (change: Partial<Message>, topic?: string) => void;
}

export function MotionPanel({ message, onChange }: Props) {
  const t = useText();
  return (
    <>
      <section className="section">
        <h2>{t.motion.title}</h2>
        <fieldset className="modes" aria-label={t.motion.title}>
          {MODES.map((mode) => {
            const Icon = ICONS[mode];
            return (
              <label key={mode}>
                <input
                  type="radio"
                  name="mode"
                  checked={mode === message.mode}
                  onChange={() => onChange({ mode })}
                />
                <Icon />
                {t.motion.modes[mode]}
              </label>
            );
          })}
        </fieldset>
        <div className="speed">
          <span className="label">{t.motion.speed}</span>
          <Slider
            label={t.motion.speed}
            value={message.speed}
            min={SPEEDS[0]}
            max={SPEEDS.at(-1)!}
            text={t.motion.speedValue(message.speed)}
            onChange={(speed) => onChange({ speed: speed as Speed }, "speed")}
          />
          <output className="numbers">{message.speed}</output>
        </div>
      </section>
      <section className="section">
        <h2>{t.motion.effects}</h2>
        <div className="effects">
          {EFFECTS.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className="button"
              aria-pressed={message[id]}
              onClick={() => onChange({ [id]: !message[id] })}
            >
              <Icon />
              {t.motion[id]}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
