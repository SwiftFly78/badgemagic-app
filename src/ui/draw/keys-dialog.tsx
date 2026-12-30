import { keysOf, useText } from "~/i18n";
import { Dialog } from "../parts/dialog";
import { TOOLS } from "./tools";
import "./keys-dialog.css";

export function KeysDialog({ animated, onClose }: { animated: boolean; onClose: () => void }) {
  const t = useText();
  const rows = [
    ...TOOLS.map(({ tool, key }) => [key, t.draw.toolNames[tool]]),
    ["C", t.text.insert],
    ["Ctrl+Z", t.undo],
    ["Ctrl+Y", t.redo],
    ["Ctrl+C", t.copy],
    ["Ctrl+X", t.cut],
    ["Ctrl+V", t.paste],
    ["Ctrl+D", t.duplicate],
    ["Ctrl+A", t.draw.selectAll],
    [t.draw.deleteKey, t.delete],
    ["I", t.draw.invert],
    ["[  ]", t.draw.brush],
    [t.draw.arrowKeys, t.draw.arrowKeysDo],
    [t.draw.shiftKey, t.draw.shiftKeyDoes],
    [t.draw.rightButton, t.draw.rightButtonDoes],
    ["+  -  0", t.draw.zoom],
    [t.draw.spaceKey, t.draw.pan],
    ...(animated ? [[",  .", t.draw.switchFrame]] : []),
  ];
  return (
    <Dialog title={t.draw.keys} onClose={onClose} textOnly>
      <dl className="keys">
        {rows.map(([key, text]) => (
          <div key={key}>
            <dt>{keysOf(key!)}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
