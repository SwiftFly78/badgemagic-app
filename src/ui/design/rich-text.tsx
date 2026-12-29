import {
  type ClipboardEvent,
  type DragEvent,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import { type Bitmap, fromHex, sameBitmap, toBadgeHeight, toHex } from "~/core/bitmap";
import { INLAY } from "~/core/text";
import { readTransfer } from "~/platform/clipboard";
import { forBadge, pictureUrl } from "~/platform/pictures";

export interface RichValue {
  text: string;
  inlays: readonly Bitmap[];
}

export interface RichTextHandle {
  insertPicture: (picture: Bitmap) => void;
}

interface Props extends RichValue {
  label: string;
  placeholder: string;
  ref?: Ref<RichTextHandle>;
  onChange: (value: RichValue) => void;
  onImage: (file: Blob) => void;
}

const OWN_TYPE = "application/x-badgemagic";
const MAX_LENGTH = 4000;

function imageFor(picture: Bitmap): HTMLImageElement {
  const image = new Image();
  const badge = toBadgeHeight(picture);
  image.src = pictureUrl(picture.height === badge.height ? picture : badge);
  image.dataset.picture = toHex(badge);
  image.alt = "▦";
  image.draggable = false;
  return image;
}

/** Text, line breaks and pictures of a part of the page. */
function read(root: Node): { text: string; inlays: Bitmap[] } {
  let text = "";
  const inlays: Bitmap[] = [];
  const visit = (node: Node) => {
    if (node instanceof Text) text += node.data;
    else if (node instanceof HTMLImageElement) {
      if (!node.dataset.picture) return;
      text += INLAY;
      inlays.push(fromHex(node.dataset.picture));
    } else if (node instanceof HTMLBRElement) text += "\n";
    else for (const child of node.childNodes) visit(child);
  };
  visit(root);
  // Browsers keep a line break at the end, so the last line can be reached.
  if (root.lastChild instanceof HTMLBRElement) text = text.slice(0, -1);
  return { text: text.replaceAll("\u00a0", " "), inlays };
}

function build({ text, inlays }: RichValue): DocumentFragment {
  const fragment = document.createDocumentFragment();
  text.split(INLAY).forEach((part, i) => {
    const picture = i ? inlays[i - 1] : undefined;
    if (picture) fragment.append(imageFor(picture));
    if (part) fragment.append(part);
  });
  return fragment;
}

function sameValue(a: RichValue, b: RichValue): boolean {
  return (
    a.text === b.text &&
    a.inlays.length === b.inlays.length &&
    a.inlays.every((picture, i) => sameBitmap(picture, b.inlays[i]!))
  );
}

/** Without something behind it the last line break would not show. */
function closeLastLine(element: HTMLElement) {
  const { lastChild } = element;
  if (lastChild instanceof Text && lastChild.data.endsWith("\n"))
    element.append(document.createElement("br"));
}

/** A text field that can hold pictures between the letters. */
export function RichText({ text, inlays, label, placeholder, ref, onChange, onImage }: Props) {
  const field = useRef<HTMLDivElement>(null);
  const shown = useRef<RichValue>({ text: "", inlays: [] });
  const caret = useRef<Range | null>(null);

  useLayoutEffect(() => {
    if (sameValue(shown.current, { text, inlays })) return;
    const element = field.current!;
    const focused = document.activeElement === element;
    element.replaceChildren(build({ text, inlays }));
    closeLastLine(element);
    shown.current = { text, inlays };
    caret.current = null;
    if (focused) getSelection()?.selectAllChildren(element);
    if (focused) getSelection()?.collapseToEnd();
  }, [text, inlays]);

  useEffect(() => {
    const remember = () => {
      const selection = getSelection();
      if (!selection?.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (field.current?.contains(range.commonAncestorContainer))
        caret.current = range.cloneRange();
    };
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, []);

  function report() {
    const value = read(field.current!);
    if (sameValue(value, shown.current)) return;
    shown.current = value;
    onChange(value);
  }

  function insert(value: RichValue) {
    const element = field.current!;
    const free = MAX_LENGTH - shown.current.text.length;
    const content = build({ text: value.text.slice(0, free), inlays: value.inlays });
    const end = content.lastChild;
    if (!end) return;
    let range = caret.current;
    if (!range || !element.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(element);
      if (element.lastChild instanceof HTMLBRElement) range.setEndBefore(element.lastChild);
      range.collapse(false);
    }
    range.deleteContents();
    range.insertNode(content);
    closeLastLine(element);
    range.setStartAfter(end);
    range.collapse(true);
    element.focus();
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    report();
  }

  useImperativeHandle(ref, () => ({
    insertPicture: (picture) => insert({ text: INLAY, inlays: [picture] }),
  }));

  function take(data: DataTransfer | null) {
    const own = data?.getData(OWN_TYPE);
    if (own) {
      const { text: ownText, inlays: pictures } = JSON.parse(own);
      insert({ text: ownText, inlays: pictures.map((hex: string) => fromHex(hex)) });
      return;
    }
    const clip = readTransfer(data);
    if (clip?.kind === "picture") insert({ text: INLAY, inlays: [forBadge(clip.picture)] });
    else if (clip?.kind === "image") onImage(clip.file);
    else if (clip?.kind === "text")
      insert({ text: clip.text.replace(/\r\n?/g, "\n").replaceAll("\t", " "), inlays: [] });
  }

  function copy(event: ClipboardEvent) {
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const value = read(selection.getRangeAt(0).cloneContents());
    event.preventDefault();
    event.clipboardData.setData("text/plain", value.text.replaceAll(INLAY, ""));
    event.clipboardData.setData(
      OWN_TYPE,
      JSON.stringify({ text: value.text, inlays: value.inlays.map(toHex) }),
    );
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a textarea cannot hold pictures
    <div
      ref={field}
      className="rich-text"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      tabIndex={0}
      aria-multiline="true"
      aria-label={label}
      data-placeholder={text ? undefined : placeholder}
      spellCheck={false}
      onBeforeInput={(event) => {
        const { inputType } = event.nativeEvent as InputEvent;
        if (/^(format|history)/.test(inputType)) event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        insert({ text: "\n", inlays: [] });
      }}
      onInput={() => {
        const element = field.current!;
        // An empty field has to be really empty, some browsers leave a line break.
        if (element.childNodes.length === 1 && element.firstChild instanceof HTMLBRElement)
          element.replaceChildren();
        report();
      }}
      onCopy={copy}
      onCut={(event) => {
        copy(event);
        if (!event.defaultPrevented) return;
        getSelection()?.getRangeAt(0).deleteContents();
        report();
      }}
      onPaste={(event) => {
        event.preventDefault();
        event.stopPropagation();
        take(event.clipboardData);
      }}
      onDrop={(event: DragEvent) => {
        event.preventDefault();
        event.stopPropagation();
        take(event.dataTransfer);
      }}
    />
  );
}
