import { Fragment, type ReactNode } from "react";

type MarkdownBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; start: number; items: string[] }
  | { type: "blockquote"; lines: string[] }
  | { type: "hr" }
  | { type: "paragraph"; lines: string[] };

const INLINE_TOKEN_SOURCE =
  '(!\\[[^\\]]*\\]\\(https?:\\/\\/[^)\\s]+\\)|\\[[^\\]]+\\]\\(https?:\\/\\/[^)\\s]+\\)|`[^`\\n]+`|\\*\\*[^*\\n]+\\*\\*|~~[^~\\n]+~~|\\*[^*\\n]+\\*|https?:\\/\\/[^\\s<>"\')]+)';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string, depth = 0): ReactNode[] {
  if (!text || depth > 4) {
    return text ? [text] : [];
  }
  const nodes: ReactNode[] = [];
  const regex = new RegExp(INLINE_TOKEN_SOURCE, "g");
  let lastIndex = 0;
  let tokenIdx = 0;

  let match = regex.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith("![")) {
      const imgMatch = /^!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (imgMatch && isSafeHttpUrl(imgMatch[2]!)) {
        nodes.push(
          <a key={key} href={imgMatch[2]} target="_blank" rel="noopener noreferrer" className="chat-md__img-link">
            <img src={imgMatch[2]} alt={imgMatch[1] || "Ảnh"} loading="lazy" className="chat-md__img" />
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (linkMatch && isSafeHttpUrl(linkMatch[2]!)) {
        nodes.push(
          <a key={key} href={linkMatch[2]} target="_blank" rel="noopener noreferrer" className="chat-md__link">
            {renderInline(linkMatch[1]!, `${key}-lbl`, depth + 1)}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={key} className="chat-md__code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(<strong key={key}>{renderInline(token.slice(2, -2), `${key}-b`, depth + 1)}</strong>);
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      nodes.push(<del key={key}>{renderInline(token.slice(2, -2), `${key}-s`, depth + 1)}</del>);
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      nodes.push(<em key={key}>{renderInline(token.slice(1, -1), `${key}-i`, depth + 1)}</em>);
    } else if (isSafeHttpUrl(token)) {
      const cleanUrl = token.replace(/[.,;:!?]+$/, "");
      const trailing = token.slice(cleanUrl.length);
      nodes.push(
        <Fragment key={key}>
          <a href={cleanUrl} target="_blank" rel="noopener noreferrer" className="chat-md__link">
            {cleanUrl}
          </a>
          {trailing}
        </Fragment>,
      );
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
    if (regex.lastIndex === match.index) {
      regex.lastIndex += 1;
    }
    match = regex.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function parseBlocks(raw: string): MarkdownBlock[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: "paragraph", lines: paragraph });
      paragraph = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      continue;
    }
    if (/^(?:---+|\*\*\*+)$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ type: "hr" });
      continue;
    }
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      flushParagraph();
      blocks.push({ type: "heading", level: headingMatch[1]!.length, text: headingMatch[2]! });
      continue;
    }
    const quoteMatch = /^>\s?(.*)$/.exec(trimmed);
    if (quoteMatch) {
      flushParagraph();
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === "blockquote") {
        prev.lines.push(quoteMatch[1]!);
      } else {
        blocks.push({ type: "blockquote", lines: [quoteMatch[1]!] });
      }
      continue;
    }
    const ulMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (ulMatch) {
      flushParagraph();
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === "ul") {
        prev.items.push(ulMatch[1]!);
      } else {
        blocks.push({ type: "ul", items: [ulMatch[1]!] });
      }
      continue;
    }
    const olMatch = /^(\d+)[.)]\s+(.+)$/.exec(trimmed);
    if (olMatch) {
      flushParagraph();
      const num = Number.parseInt(olMatch[1]!, 10) || 1;
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === "ol") {
        prev.items.push(olMatch[2]!);
      } else {
        blocks.push({ type: "ol", start: num, items: [olMatch[2]!] });
      }
      continue;
    }
    paragraph.push(line);
  }

  flushParagraph();
  return blocks;
}

export function ChatMarkdownText(props: { text: string }) {
  const blocks = parseBlocks(props.text);
  if (blocks.length === 0) {
    return null;
  }
  return (
    <div className="chat-md">
      {blocks.map((block, idx) => {
        const key = `md-${idx}`;
        if (block.type === "hr") {
          return <hr key={key} className="chat-md__hr" />;
        }
        if (block.type === "heading") {
          return (
            <p key={key} className={`chat-md__heading chat-md__heading--${Math.min(block.level, 3)}`}>
              {renderInline(block.text, key)}
            </p>
          );
        }
        if (block.type === "blockquote") {
          return (
            <blockquote key={key} className="chat-md__quote">
              {block.lines.map((line, lIdx) => (
                <p key={`${key}-q-${lIdx}`}>{renderInline(line, `${key}-q-${lIdx}`)}</p>
              ))}
            </blockquote>
          );
        }
        if (block.type === "ul") {
          return (
            <ul key={key} className="chat-md__list">
              {block.items.map((item, iIdx) => (
                <li key={`${key}-li-${iIdx}`}>{renderInline(item, `${key}-li-${iIdx}`)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === "ol") {
          return (
            <ol key={key} start={block.start} className="chat-md__list chat-md__list--ol">
              {block.items.map((item, iIdx) => (
                <li key={`${key}-oli-${iIdx}`}>{renderInline(item, `${key}-oli-${iIdx}`)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={key}>
            {block.lines.map((line, lIdx) => (
              <Fragment key={`${key}-p-${lIdx}`}>
                {lIdx > 0 ? <br /> : null}
                {renderInline(line, `${key}-p-${lIdx}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
