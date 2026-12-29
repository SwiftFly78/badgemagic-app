import { KeyRound } from "lucide-react";
import { useState } from "react";
import { useText } from "~/i18n";
import { Button } from "../parts/button";
import { Note } from "../parts/controls";

interface Props {
  again: boolean;
  onAnswer: (pin: string) => void;
  onCancel: () => void;
}

export function PinForm({ again, onAnswer, onCancel }: Props) {
  const t = useText();
  const [pin, setPin] = useState("");
  return (
    <form
      className="section"
      onSubmit={(event) => {
        event.preventDefault();
        onAnswer(pin);
      }}
    >
      <Note icon={KeyRound} tone={again ? "danger" : undefined}>
        <p>{again ? t.pin.again : t.pin.ask}</p>
      </Note>
      <input
        className="input pin"
        aria-label={t.pin.label}
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        pattern="\d{4}"
        // biome-ignore lint/a11y/noAutofocus: the badge waits for these digits
        autoFocus
        value={pin}
        onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
      />
      <div className="dialog__actions">
        <Button onClick={onCancel}>{t.cancel}</Button>
        <Button type="submit" look="primary" disabled={pin.length < 4}>
          {t.pin.done}
        </Button>
      </div>
    </form>
  );
}
