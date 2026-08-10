import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { RefObject } from "react";

interface MarkdownViewProps {
  content: string;
  onOpenNote: (id: string) => void;
  rootRef?: RefObject<HTMLDivElement | null>;
  sourcePath?: string;
}

function relativeVaultPath(url: string, sourcePath = "") {
  if (!sourcePath || /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(url)) return null;
  const suffixIndex = url.search(/[?#]/);
  const rawPath = suffixIndex >= 0 ? url.slice(0, suffixIndex) : url;
  const suffix = suffixIndex >= 0 ? url.slice(suffixIndex) : "";
  let decodedPath = rawPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    // Keep malformed percent sequences literal; the API will reject missing files.
  }
  const parts = sourcePath.replace(/\\/g, "/").split("/").slice(0, -1);
  for (const part of decodedPath.replace(/^\.\//, "").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop(); else parts.push(part);
  }
  return { path: parts.join("/"), suffix };
}

function relativeAssetUrl(url: string, sourcePath = "") {
  const resolved = relativeVaultPath(url, sourcePath);
  return resolved ? `/api/asset?path=${encodeURIComponent(resolved.path)}${resolved.suffix}` : null;
}

function relativeNoteUrl(url: string, sourcePath = "") {
  const resolved = relativeVaultPath(url, sourcePath);
  if (!resolved || !/\.md$/i.test(resolved.path)) return null;
  return `vault-note:${encodeURIComponent(resolved.path.replace(/\.md$/i, ""))}`;
}

function wikiNoteTarget(target: string, sourcePath = "") {
  const normalized = target.split("#")[0].trim().replace(/\\/g, "/");
  if (/^\.\.?\//.test(normalized)) {
    const resolved = relativeVaultPath(normalized, sourcePath);
    return (resolved?.path || normalized).replace(/\.md$/i, "");
  }
  return normalized.replace(/\.md$/i, "");
}

function convertWikiLinks(content: string, sourcePath = "") {
  return content.replace(/!??\[\[([^\]]+)\]\]/g, (whole, inner: string) => {
    if (whole.startsWith("!")) return whole;
    const [targetPart, alias] = inner.split("|");
    const target = wikiNoteTarget(targetPart, sourcePath);
    return `[${alias?.trim() || target}](vault-note:${encodeURIComponent(target)})`;
  });
}

export function MarkdownView({ content, onOpenNote, rootRef, sourcePath }: MarkdownViewProps) {
  return (
    <div className="markdown-body" ref={rootRef}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url, key) => {
          if (url.startsWith("vault-note:")) return url;
          if (key === "src") return relativeAssetUrl(url, sourcePath) || defaultUrlTransform(url);
          if (key === "href") return relativeNoteUrl(url, sourcePath) || relativeAssetUrl(url, sourcePath) || defaultUrlTransform(url);
          return defaultUrlTransform(url);
        }}
        components={{
          a: ({ href = "", children, ...props }) => {
            if (href.startsWith("vault-note:")) {
              return <button className="wiki-link" onClick={() => onOpenNote(decodeURIComponent(href.slice(11)))}>{children}</button>;
            }
            if (href.startsWith("#")) return <a href={href} {...props}>{children}</a>;
            return <a href={href} target="_blank" rel="noreferrer" {...props}>{children}</a>;
          },
        }}
      >
        {convertWikiLinks(content, sourcePath)}
      </ReactMarkdown>
    </div>
  );
}
