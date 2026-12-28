export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface ListNode {
  type: "ul" | "ol";
  indent: number;
  start?: number;
  items: { html: string; children: ListNode[] }[];
}

const LIST_INDENT = "  ";
const ALIAS_SPLIT_REGEX = /[,|，\r\n]+/;

function leadingIndent(line: string): number {
  const match = /^[ \t]*/.exec(line);
  return match ? match[0].replace(/\t/g, "    ").length : 0;
}

function formatInlineMarkdownToHtml(raw: string): string {
  const codeSpans: string[] = [];
  let out = raw.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    codeSpans.push(code);
    return `\u0000${codeSpans.length - 1}\u0000`;
  });
  out = escapeHtml(out);
  out = out.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)/g,
    (_m, alt: string, url: string) => `<img src="${url}" alt="${alt || "image"}" />`,
  );
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_m, label: string, url: string) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`,
  );
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/~~([^~]+)~~/g, "<s>$1</s>");
  out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  // eslint-disable-next-line no-control-regex
  return out.replace(/\u0000(\d+)\u0000/g, (_m, idx: string) => `<code>${escapeHtml(codeSpans[Number(idx)] ?? "")}</code>`);
}

function renderList(list: ListNode): string {
  const items = list.items
    .map((it) => `<li><p>${it.html}</p>${it.children.map(renderList).join("")}</li>`)
    .join("");
  const startAttr = list.type === "ol" && list.start && list.start > 1 ? ` start="${list.start}"` : "";
  return `<${list.type}${startAttr}>${items}</${list.type}>`;
}

/**
 * Converts stored Markdown into safe Rich-Document HTML so users read and edit formatted text
 * instead of raw Markdown symbols (#, **, -, ...).
 */
export function markdownToRichHtml(md: string): string {
  const trimmed = (md || "").trim();
  if (!trimmed) return "";

  const lines = trimmed.split(/\r?\n/);
  const blocks: string[] = [];
  let root: ListNode | null = null;
  let stack: ListNode[] = [];
  let codeLines: string[] | null = null;
  let quoteLines: string[] | null = null;

  const flushList = () => {
    if (root) blocks.push(renderList(root));
    root = null;
    stack = [];
  };

  const flushQuote = () => {
    if (quoteLines && quoteLines.length > 0) {
      const inner = quoteLines.map((l) => `<p>${formatInlineMarkdownToHtml(l)}</p>`).join("");
      blocks.push(`<blockquote>${inner}</blockquote>`);
    }
    quoteLines = null;
  };

  for (const line of lines) {
    const t = line.trim();

    if (codeLines) {
      if (t.startsWith("```")) {
        blocks.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        codeLines = null;
      } else {
        codeLines.push(line);
      }
      continue;
    }

    if (t.startsWith("```")) {
      flushList();
      flushQuote();
      codeLines = [];
      continue;
    }

    if (!t) {
      flushList();
      flushQuote();
      if (blocks.length > 0 && blocks[blocks.length - 1] !== "<p></p>") {
        blocks.push("<p></p>");
      }
      continue;
    }

    if (/^---+$/.test(t) || /^\*\*\*+$/.test(t)) {
      flushList();
      flushQuote();
      blocks.push("<hr />");
      continue;
    }

    const quoteMatch = /^>\s?(.*)$/.exec(t);
    if (quoteMatch) {
      flushList();
      if (!quoteLines) quoteLines = [];
      quoteLines.push(quoteMatch[1] ?? "");
      continue;
    }
    flushQuote();

    const listMatch = /^([-*•]|\d+[.)])\s+(.+)$/.exec(t);
    if (listMatch) {
      const indent = leadingIndent(line);
      const tokenStr = listMatch[1] ?? "";
      const isOrdered = /^\d/.test(tokenStr);
      const type: ListNode["type"] = isOrdered ? "ol" : "ul";
      const startNum = isOrdered ? Number.parseInt(tokenStr, 10) || 1 : undefined;
      const html = formatInlineMarkdownToHtml(listMatch[2] ?? "");
      if (!root) {
        root = { type, indent, start: startNum, items: [] };
        stack = [root];
      }
      while (stack.length > 1 && stack[stack.length - 1]!.indent > indent) {
        stack.pop();
      }
      let top = stack[stack.length - 1]!;
      const lastItem = top.items[top.items.length - 1];
      if (indent > top.indent && lastItem) {
        const child: ListNode = { type, indent, start: startNum, items: [] };
        lastItem.children.push(child);
        stack.push(child);
        top = child;
      } else if (stack.length === 1 && top.type !== type) {
        flushList();
        root = { type, indent, start: startNum, items: [] };
        stack = [root];
        top = root;
      }
      top.items.push({ html, children: [] });
      continue;
    }

    flushList();
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(t);
    if (headingMatch && leadingIndent(line) === 0) {
      const level = headingMatch[1]!.length;
      blocks.push(`<h${level}>${formatInlineMarkdownToHtml(headingMatch[2] ?? "")}</h${level}>`);
      continue;
    }

    blocks.push(`<p>${formatInlineMarkdownToHtml(t)}</p>`);
  }

  if (codeLines) {
    blocks.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  flushQuote();
  flushList();

  while (blocks.length > 0 && blocks[blocks.length - 1] === "<p></p>") {
    blocks.pop();
  }
  return blocks.join("");
}

function serializeInline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const inner = () => Array.from(el.childNodes).map(serializeInline).join("");

  switch (tag) {
    case "strong":
    case "b": {
      const text = inner().trim();
      return text ? `**${text}**` : "";
    }
    case "em":
    case "i": {
      const text = inner().trim();
      return text ? `*${text}*` : "";
    }
    case "s":
    case "del": {
      const text = inner().trim();
      return text ? `~~${text}~~` : "";
    }
    case "code": {
      const text = el.textContent || "";
      return text ? `\`${text}\`` : "";
    }
    case "a": {
      const href = (el.getAttribute("href") || "").trim();
      const text = inner().trim() || href;
      return href ? `[${text}](${href})` : text;
    }
    case "img": {
      const src = (el.getAttribute("src") || "").trim();
      const alt = (el.getAttribute("alt") || "image").trim() || "image";
      return src ? `![${alt}](${src})` : "";
    }
    case "br":
      return "\n";
    default:
      return inner();
  }
}

function serializeList(el: HTMLElement, depth: number): string {
  const ordered = el.tagName.toLowerCase() === "ol";
  const startOffset = ordered ? Math.max(1, Number.parseInt(el.getAttribute("start") || "1", 10) || 1) : 1;
  const indent = LIST_INDENT.repeat(depth);
  const lines: string[] = [];

  Array.from(el.children)
    .filter((c) => c.tagName.toLowerCase() === "li")
    .forEach((li, idx) => {
      const marker = ordered ? `${startOffset + idx}.` : "-";
      const textParts: string[] = [];
      const nested: string[] = [];
      Array.from(li.childNodes).forEach((child) => {
        const childTag =
          child.nodeType === Node.ELEMENT_NODE ? (child as HTMLElement).tagName.toLowerCase() : "";
        if (childTag === "ul" || childTag === "ol") {
          nested.push(serializeList(child as HTMLElement, depth + 1));
        } else {
          const text = serializeInline(child).replace(/\s*\n\s*/g, " ").trim();
          if (text) textParts.push(text);
        }
      });
      lines.push(`${indent}${marker} ${textParts.join(" ")}`);
      lines.push(...nested);
    });
  return lines.join("\n");
}

function serializeBlock(node: Node): string | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent || "").trim();
    return text || null;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  const heading = /^h([1-6])$/.exec(tag);
  if (heading) {
    const level = Math.min(Number(heading[1]), 4);
    return `${"#".repeat(level)} ${serializeInline(el).trim()}`;
  }

  switch (tag) {
    case "ul":
    case "ol":
      return serializeList(el, 0);
    case "pre":
      return `\`\`\`\n${(el.textContent || "").replace(/\n$/, "")}\n\`\`\``;
    case "hr":
      return "---";
    case "img":
      return serializeInline(el);
    case "blockquote": {
      const innerLines = Array.from(el.childNodes)
        .map(serializeBlock)
        .filter((b): b is string => b !== null && b.length > 0)
        .join("\n")
        .split("\n");
      return innerLines.map((l) => `> ${l}`).join("\n");
    }
    case "div": {
      const hasBlocks = Array.from(el.children).some((c) =>
        /^(p|div|ul|ol|h[1-6]|pre|blockquote)$/i.test(c.tagName),
      );
      if (hasBlocks) {
        return Array.from(el.childNodes)
          .map(serializeBlock)
          .filter((b): b is string => b !== null)
          .join("\n");
      }
      return serializeInline(el).trim();
    }
    default:
      return serializeInline(el).trim();
  }
}

/**
 * Converts HTML from TipTap back into clean, compact Markdown for storage and .md sync.
 */
export function richHtmlToMarkdown(htmlOrText: string): string {
  const raw = (htmlOrText || "").trim();
  if (!raw) return "";
  if (!/<[a-z][\s\S]*>/i.test(raw)) {
    return raw;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(raw, "text/html");
  const md = Array.from(doc.body.childNodes)
    .map(serializeBlock)
    .filter((b): b is string => b !== null)
    .join("\n");

  return md
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Strips raw Markdown tokens for crisp, human-readable 2-line preview in the knowledge table.
 */
export function summarizeMarkdownText(markdown: string): string {
  return (markdown || "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,4}\s+/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\r?\n+/g, " • ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function dedupeAliases(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function appendAliasText(existing: readonly string[], incomingRaw: string): string[] {
  const parts = incomingRaw.split(ALIAS_SPLIT_REGEX);
  return dedupeAliases([...existing, ...parts]);
}

export function splitAliasDraft(draft: string): { committed: string[]; remainder: string } {
  if (!ALIAS_SPLIT_REGEX.test(draft)) {
    return { committed: [], remainder: draft };
  }
  const parts = draft.split(ALIAS_SPLIT_REGEX);
  const remainder = parts.pop() ?? "";
  const committed = parts.map((p) => p.trim()).filter(Boolean);
  return { committed, remainder };
}
