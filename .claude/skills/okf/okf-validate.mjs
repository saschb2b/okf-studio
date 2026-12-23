#!/usr/bin/env node
// okf-validate.mjs - check an Open Knowledge Format (OKF) bundle against
// version 0.3 of the format, and gate it before it is called done.
//
// Usage:  node okf-validate.mjs [bundle-dir] [--strict] [--drift]
//
// error  Breaks a conformance rule (section 11.1). Always exits non-zero.
//          - a frontmatter block is a YAML mapping without duplicate keys
//          - an index.md below the root, and every log.md, has no frontmatter
//          - a log.md groups its entries under YYYY-MM-DD headings
// gate   A producer has to act on it. Exits non-zero with --strict, and is a
//        warning without it, because a reader accepts the bundle anyway.
//          - a link, or an entry of an index, that leads to nothing
//          - an orphan: a concept without a link, which no reader comes across
//          - a Markdown file that is not a concept, because its `type` is missing.
//            A name in capitals, such as README.md, is meant to be that.
//          - a provenance, trust, lifecycle, or computation field that readers
//            cannot use, if the bundle declares the version that has the rule
// warn   Worth a look. Never exits non-zero.
// info   True and not a mistake, such as a concept that is past its review date.
//
// --drift also compares each index entry with the description of its concept. It
// is an option because an entry may paraphrase. Run it after editing descriptions.
//
// The file has no dependencies and writes nothing, so it can be copied into a
// repository and run in CI.

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, join, sep } from "node:path";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const drift = args.includes("--drift");
const root = args.find((arg) => !arg.startsWith("--")) ?? ".";
if (!existsSync(root) || !statSync(root).isDirectory()) {
  console.error(`Not a directory: ${root}`);
  process.exit(2);
}

// --- YAML ---------------------------------------------------------------------
// The part of YAML 1.2 that frontmatter uses. It is strict about what YAML
// rejects, because one such mistake hides a whole page from every reader. A line
// break inside a value reads as white space: no check needs more.

class YamlError extends Error {
  constructor(message, line) {
    super(message);
    this.line = line;
  }
}

/** A plain value that YAML reads as a number or a boolean, as the author wrote it. */
class Unquoted {
  constructor(raw) {
    this.raw = raw;
  }
}

const NULL = /^(?:~|null|Null|NULL)?$/;
const TYPED =
  /^(?:true|True|TRUE|false|False|FALSE|[-+]?\d+|0o[0-7]+|0x[\da-fA-F]+|[-+]?(?:\.\d+|\d+(?:\.\d*)?)(?:[eE][-+]?\d+)?|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
const resolvePlain = (raw) => (NULL.test(raw) ? null : TYPED.test(raw) ? new Unquoted(raw) : raw);

const ESCAPES = {
  0: "\0", a: "\x07", b: "\b", t: "\t", "\t": "\t", n: "\n", v: "\v", f: "\f", r: "\r", e: "\x1b",
  " ": " ", '"': '"', "/": "/", "\\": "\\", N: "\x85", _: "\xa0", L: "\u2028", P: "\u2029",
};
const KEY =
  /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|((?![-?:](?:\s|$))[^\s"'[\]{},#&*!|>%@`](?:(?!\s#|:(?:\s|$)).)*?))\s*:(?=\s|$)/;
// In brackets, a plain value ends at a comma, a bracket, or a colon before a space.
const PLAIN_IN_BRACKETS =
  /(?:[^\s,[\]{}:#]|:(?![\s,[\]{}]|$)|(?<=\S)#|\s+(?=[^\s,[\]{}:#]|:(?![\s,[\]{}]|$)))+/y;

function parseYaml(source) {
  const lines = source.split("\n");
  const duplicates = [];
  const cut = []; // Lines on which "#word" starts a comment and ends the value.
  const anchors = new Map();
  let at = 0;

  const fail = (message, line = at) => {
    throw new YamlError(message, line);
  };
  const isEmpty = (text) => /^\s*(?:#.*)?$/.test(text);
  const isItem = (text) => /^-(?:\s|$)/.test(text);
  const indentOf = (line) => line.search(/[^ ]|$/);
  /** Go to the next line with content and return its indentation, or -1 at the end. */
  const next = () => {
    while (at < lines.length && isEmpty(lines[at])) at++;
    if (at === lines.length) return -1;
    const indent = indentOf(lines[at]);
    if (lines[at][indent] === "\t") fail("a tab cannot indent a line");
    return indent;
  };
  const put = (mapping, key, value, line) => {
    if (key in mapping) duplicates.push({ key, line });
    else mapping[key] = value;
  };

  /** A node on lines of its own, indented further than `parent`. */
  function block(parent) {
    const indent = next();
    if (indent <= parent) return null;
    const text = lines[at].slice(indent);
    if (isItem(text)) return sequence(indent);
    if (KEY.test(text)) return mapping(indent);
    return inline(indent, parent);
  }

  function sequence(indent) {
    const items = [];
    while (next() === indent && isItem(lines[at].slice(indent))) {
      // Without its dash, the line is an ordinary node that is indented further.
      lines[at] = `${" ".repeat(indent + 1)}${lines[at].slice(indent + 1)}`;
      items.push(block(indent));
    }
    if (next() > indent) fail("this line is indented further than the list above it");
    return items;
  }

  function mapping(indent) {
    const out = Object.create(null);
    while (next() === indent) {
      const line = at;
      const key = KEY.exec(lines[at].slice(indent));
      if (!key) fail(`"${lines[at].trim()}" is not a "key: value" line`);
      put(out, key[1] ?? key[2] ?? key[3], inline(indent + key[0].length, indent, true), line);
    }
    if (next() > indent) fail("this line is indented further than the key above it");
    return out;
  }

  /**
   * The node that starts at a column of the current line. Its other lines are
   * indented further than `parent`. Only a list may line up with its key.
   */
  function inline(column, parent, afterKey = false) {
    let anchor = null;
    let isTagged = false;
    for (let found; (found = /^\s*(?:&(\S+)|!\S*)(?=\s|$)/.exec(lines[at].slice(column))); ) {
      anchor = found[1] ?? anchor;
      isTagged ||= !found[1];
      column += found[0].length;
    }
    const text = lines[at].slice(column).trimStart();
    let value;
    if (isEmpty(text)) {
      at++;
      const lined = afterKey && next() === parent && isItem(lines[at].slice(parent));
      value = lined ? sequence(parent) : block(parent);
    } else if (/^[|>]/.test(text)) value = literal(text, parent);
    else if (/^["'[{*]/.test(text)) value = bracketed(column, parent);
    else if (/^(?:[,\]}%@`]|[-?:](?:\s|$))/.test(text)) fail(`a value cannot start with "${text[0]}" without quotes`);
    else value = plain(column, parent);
    if (isTagged && value instanceof Unquoted) value = value.raw;
    if (anchor) anchors.set(anchor, value);
    return value;
  }

  function plain(column, parent) {
    const pieces = [];
    for (let text = lines[at].slice(column); ; text = lines[at]) {
      const piece = text.replace(/\s#.*$/, "").trim();
      if (/:(?:\s|$)/.test(piece)) fail(`a value that contains ": " needs quotes: ${piece}`);
      pieces.push(piece);
      if (/\s#\w/.test(text)) cut.push(at);
      at++;
      if (/\s#/.test(text)) break;
      let follow = at;
      while (follow < lines.length && !lines[follow].trim()) follow++;
      if (follow === lines.length || isEmpty(lines[follow]) || indentOf(lines[follow]) <= parent) break;
      at = follow;
    }
    return resolvePlain(pieces.join(" "));
  }

  /** The lines of text after a `|` or a `>`. */
  function literal(header, parent) {
    const size = /^[|>][-+]?([1-9])?[-+]?\s*(?:\s#.*)?$/.exec(header) ?? fail(`"${header}" needs quotes`);
    let indent = size[1] ? Math.max(parent, 0) + Number(size[1]) : 0;
    const text = [];
    for (at++; at < lines.length; at++) {
      const line = lines[at];
      if (line.trim()) {
        if (indentOf(line) <= parent) break;
        indent ||= indentOf(line);
        if (indentOf(line) < indent) fail("this line is indented less than the text above it");
      }
      text.push(line.trim());
    }
    return text.join("\n").trim();
  }

  /** A node that brackets or quotes delimit, on one line or on several. */
  function bracketed(column, parent) {
    const text = [lines[at].slice(column), ...lines.slice(at + 1)].join("\n");
    let position = 0;
    const line = () => at + text.slice(0, position).split("\n").length - 1;
    const stop = (message) => fail(message, line());
    const take = (pattern) => {
      pattern.lastIndex = position;
      const found = pattern.exec(text);
      if (found) position += found[0].length;
      return found;
    };
    const skip = () => take(/(?:\s|(?<!\S)#.*)*/y);
    /** Pass the comma, unless the bracket closes. */
    const separate = (close) => {
      skip();
      if (text[position] === ",") position++;
      else if (text[position] !== close) stop(`a "," or a "${close}" is missing`);
    };
    /** Pass the colon and return the value after it. */
    const pair = () => {
      position++;
      skip();
      return /[,\]}]/.test(text[position]) ? null : node();
    };
    const nameOf = (value) => (value instanceof Unquoted ? value.raw : String(value ?? ""));

    function node() {
      skip();
      const start = text[position];
      const property = take(/(?:&([^\s,[\]{}]+)|![^\s,[\]{}]*)(?=[\s,\]}])/y);
      if (property) {
        const value = /[,\]}]/.test(text[position]) ? null : node();
        if (property[1]) anchors.set(property[1], value);
        else if (value instanceof Unquoted) return value.raw;
        return value;
      }
      if (start === "[") {
        const items = [];
        for (position++, skip(); text[position] !== "]"; skip()) {
          const item = node();
          skip();
          items.push(text[position] === ":" ? { [nameOf(item)]: pair() } : item);
          separate("]");
        }
        position++;
        return items;
      }
      if (start === "{") {
        const out = Object.create(null);
        for (position++, skip(); text[position] !== "}"; skip()) {
          const from = line();
          const key = nameOf(node());
          skip();
          put(out, key, text[position] === ":" ? pair() : null, from);
          separate("}");
        }
        position++;
        return out;
      }
      if (start === '"') {
        const found = take(/"((?:[^"\\]|\\[\s\S])*)"/y) ?? stop("the closing quote is missing");
        return found[1].replace(
          /\\(?:x([\da-fA-F]{2})|u([\da-fA-F]{4})|U([\da-fA-F]{8})|\n\s*|([\s\S]))|\s*\n\s*/g,
          (all, x, u, long, escape) => {
            const code = x ?? u ?? long;
            if (code) return String.fromCodePoint(Number.parseInt(code, 16));
            if (escape) return ESCAPES[escape] ?? stop(`"\\${escape}" is not an escape. Use single quotes, or "\\\\"`);
            return all.startsWith("\\") ? "" : " ";
          },
        );
      }
      if (start === "'") {
        const found = take(/'((?:[^']|'')*)'/y) ?? stop("the closing quote is missing");
        return found[1].replace(/\s*\n\s*/g, " ").replaceAll("''", "'");
      }
      const alias = take(/\*([^\s,[\]{}]+)/y);
      if (alias) return anchors.has(alias[1]) ? anchors.get(alias[1]) : stop(`"*${alias[1]}" has no anchor`);
      if (start === undefined) stop("the closing bracket is missing");
      const found = /[|>%@`&!]/.test(start) ? null : take(PLAIN_IN_BRACKETS);
      if (!found) stop(`"${start}" is not allowed here without quotes`);
      return resolvePlain(found[0].replace(/\s*\n\s*/g, " "));
    }

    const value = node();
    const last = line();
    const rest = text.slice(position).split("\n", 1)[0];
    if (!/^\s*(?:\s#.*)?$/.test(rest)) fail(`"${rest.trim()}" follows the end of the value`, last);
    for (let i = at + 1; i <= last; i++) {
      const isOutside = lines[i].trim() && indentOf(lines[i]) <= parent && !/^\s*[\]}]/.test(lines[i]);
      if (isOutside) fail("this line belongs to the value above it and has to be indented", i);
    }
    at = last + 1;
    return value;
  }

  const value = block(-1);
  if (next() !== -1) fail("this line does not belong to the mapping above it");
  return { value, duplicates, cut };
}

// --- Findings -----------------------------------------------------------------

const LEVELS = ["info", "warn", "gate", "error"];
const findings = [];
const report = (level, path, message, line) =>
  findings.push({ level, place: line ? `${path}:${line}` : path, message });
const error = (path, message, line) => report("error", path, message, line);
const warn = (path, message, line) => report("warn", path, message, line);
const info = (path, message, line) => report("info", path, message, line);
/** `since` is the version that brought the rule. A bundle before it is not held to it. */
const gate = (path, message, { line, since } = {}) =>
  report(strict && (!since || declares(since)) ? "gate" : "warn", path, message, line);
const counts = { broken: 0, orphans: 0, stale: 0 };

// --- Files --------------------------------------------------------------------

const realRoot = realpathSync(root);
const files = new Set(); // Paths from the bundle root, with "/" on every system.
const directories = new Set([""]);

/** Whether a symbolic link leads to a file of the bundle. Readers follow no other. */
const staysInside = (path) => {
  try {
    const target = realpathSync(join(root, path));
    return target.startsWith(realRoot + sep) && statSync(target).isFile();
  } catch {
    return false;
  }
};

const walk = (directory) => {
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const path = directory ? `${directory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      directories.add(path);
      walk(path);
    } else if (entry.isFile() || staysInside(path)) files.add(path);
  }
};
walk("");

const isMapping = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Unquoted);

/** The frontmatter and the body of a file, and the line on which the body starts. */
const readPage = (path) => {
  const lines = readFileSync(join(root, path), "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0] !== "---") return { hasBlock: false, meta: null, body: lines.join("\n"), line: 1 };
  const end = lines.indexOf("---", 1);
  const page = { hasBlock: true, meta: null, body: lines.slice(end + 1).join("\n"), line: end + 2 };
  if (end === -1) {
    error(path, "the --- line that ends the frontmatter is missing", 1);
    return page;
  }
  try {
    const { value, duplicates, cut } = parseYaml(lines.slice(1, end).join("\n"));
    for (const { key, line } of duplicates) error(path, `the key "${key}" occurs twice`, line + 2);
    for (const line of cut) warn(path, 'YAML drops the text from " #" on. Quote the value to keep it', line + 2);
    if (value === null || isMapping(value)) page.meta = value ?? {};
    else error(path, "the frontmatter is not a mapping of keys to values", 2);
  } catch (problem) {
    if (!(problem instanceof YamlError)) throw problem;
    error(path, `the frontmatter is not valid YAML: ${problem.message}`, problem.line + 2);
  }
  return page;
};

// --- Values -------------------------------------------------------------------

/** Empty means absent (section 11.2). */
const isPresent = (value) =>
  value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && !value.length);
const textOf = (value) =>
  value instanceof Unquoted ? value.raw : typeof value === "string" ? value.trim() : "";
/** One item stands for a list of one (section 11.2). */
const listOf = (value) => (Array.isArray(value) ? value : isPresent(value) ? [value] : []);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[-+]\d{2}:\d{2})$/;
/** The instant of a timestamp, or null when the format does not allow the value. */
const instantOf = (value) => {
  const text = textOf(value).toUpperCase();
  if (!DAY.test(text) && !DATE_TIME.test(text)) return null;
  const instant = Date.parse(text);
  // JavaScript reads February 30 as a day in March.
  const day = new Date(`${text.slice(0, 8)}01T00:00:00Z`);
  day.setUTCDate(Number(text.slice(8, 10)));
  return Number.isNaN(instant) || day.toISOString().slice(0, 10) !== text.slice(0, 10) ? null : instant;
};

const ACTOR = /^(?:[a-z][a-z\d+.-]*:\S+|[^\s/:]+\/\S+)$/i;
const STATUSES = ["draft", "stable", "deprecated"];
const KNOWN_KEYS = new Set([
  "type", "title", "description", "resource", "tags", "sources", "usage_window", "generated", "verified",
  "status", "superseded_by", "stale_after", "runtime", "parameters", "computation", "executor", "attester",
  "timestamp",
]);

// --- Markdown -----------------------------------------------------------------

/** Every line of a body, with whether it is code and whether it opens a code block. */
const scan = (body) => {
  let fence = null;
  let inList = false;
  let afterBlank = true;
  let afterCode = false;
  return body.split("\n").map((text) => {
    const mark = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}|~{3,})([^`]*)$/.exec(text);
    if (fence) {
      if (mark?.[1].startsWith(fence) && !mark[2].trim()) fence = null;
      return { text, isCode: true, opens: false };
    }
    if (mark) fence = mark[1];
    const isCode = Boolean(mark) || (/^(?: {4}|\t)/.test(text) && !inList && (afterBlank || afterCode));
    if (text.trim()) {
      if (/^\s*(?:[-*+]|\d+[.)])\s/.test(text)) inList ||= !isCode;
      else if (/^#|^\S/.test(text) && (afterBlank || text[0] === "#")) inList = false;
      afterCode = isCode;
    }
    afterBlank = !text.trim();
    return { text, isCode, opens: Boolean(mark) };
  });
};

/** A body without code and comments, in which a link would only be an example. */
const proseOf = (body) =>
  scan(body)
    .map(({ text, isCode }) => (isCode ? "" : text))
    .join("\n")
    .replace(/<!--[\s\S]*?-->|(?<![\\`])(`+)(?!`)(?:(?!\n\s*\n)[\s\S])*?(?<!`)\1(?!`)/g, (found) =>
      found.replace(/[^\n]/g, " "),
    );

const LINK =
  /(?<!\\)\]\(\s*(?:<([^<>]*)>|((?:[^\s()<>]|\([^\s()]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/g;
const DEFINITION = /^ {0,3}\[(?!\^)[^\]]+\]:\s*(?:<([^<>]*)>|(\S+))/g;
/** The targets of all links and images, each with its line from 0. */
const linksIn = (prose) =>
  prose.split("\n").flatMap((text, line) =>
    [...text.matchAll(LINK), ...text.matchAll(DEFINITION)].map((found) => ({ target: found[1] ?? found[2], line })),
  );

/** The code blocks in the section `Computation`, at any level of heading (section 10.3). */
const countComputations = (body) => {
  let level = 0;
  let count = 0;
  for (const { text, isCode, opens } of scan(body)) {
    const heading = isCode ? null : /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(text);
    if (heading && level && heading[1].length <= level) break;
    if (heading && !level && heading[2].toLowerCase() === "computation") level = heading[1].length;
    if (opens && level) count++;
  }
  return count;
};

// --- Paths --------------------------------------------------------------------

/** What a link or a path field in the file `from` leads to (section 6). */
const resolvePath = (value, from) => {
  if (/^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith("//")) return { kind: "external" };
  let path = value.replace(/[?#].*$/, "");
  try {
    path = decodeURIComponent(path);
  } catch {
    // A "%" that encodes nothing is part of the name.
  }
  if (!path) return { kind: "found", path: from };
  const locate = (parts) => {
    for (const part of path.split("/")) {
      if (part === ".." && !parts.length) return { kind: "external" };
      if (part === "..") parts.pop();
      else if (part && part !== ".") parts.push(part);
    }
    const target = parts.join("/");
    return { kind: files.has(target) || directories.has(target) ? "found" : "missing", path: target };
  };
  if (path.startsWith("/")) return locate([]);
  const found = locate(from.split("/").slice(0, -1));
  // Up to 0.2, a path field could also count from the bundle root (section 12.1).
  return { ...found, fromRoot: found.kind === "missing" && locate([]).kind === "found" ? locate([]).path : null };
};

// --- The bundle ---------------------------------------------------------------

const pages = [...files].filter((path) => path.endsWith(".md")).sort();
const isReserved = (path) => ["index.md", "log.md"].includes(basename(path));

const rootIndex = files.has("index.md") ? readPage("index.md") : null;
const declared = textOf(rootIndex?.meta?.okf_version);
const version = /^\d+\.\d+$/.test(declared) ? declared.split(".").map(Number) : null;
function declares(since) {
  const [major, minor] = since.split(".").map(Number);
  return version !== null && (version[0] > major || (version[0] === major && version[1] >= minor));
}

if (!rootIndex) warn(".", 'the bundle has no index.md at its root. It lists the content and declares okf_version: "0.3"');
else if (!declared) warn("index.md", 'the root index declares no version. Add okf_version: "0.3" to its frontmatter');
else if (!version || declares("0.4")) warn("index.md", `okf_version "${declared}" is not a version that this check knows`);
if (rootIndex?.meta?.okf_version instanceof Unquoted) warn("index.md", `quote the version, or YAML reads a number: okf_version: "${declared}"`);

// All concepts first, because a link means something else when it leads to one.
const concepts = new Map();
for (const path of pages) {
  if (isReserved(path)) continue;
  const page = readPage(path);
  if (page.meta && textOf(page.meta.type)) {
    concepts.set(path, page);
    continue;
  }
  if (page.hasBlock && !page.meta) continue; // Its frontmatter is an error already.
  const reason = page.hasBlock
    ? "its frontmatter has no type"
    : /^---\s/.test(page.body)
      ? "its first line has to be exactly ---"
      : "it has no frontmatter";
  const message = `not a concept, so readers skip it: ${reason}`;
  if (/^[A-Z][A-Z\d_-]*\.md$/.test(basename(path))) warn(path, message);
  else gate(path, message);
}

const linked = new Set();
/** Connect two concepts. A link makes both ends reachable. */
const connect = (from, to) => {
  if (from !== to && concepts.has(to)) linked.add(from).add(to);
};

const checkIndex = (path) => {
  const page = path === "index.md" ? rootIndex : readPage(path);
  if (path !== "index.md" && page.hasBlock) error(path, "only the index.md of the bundle root has frontmatter", 1);
  const prose = proseOf(page.body);
  for (const { target, line } of linksIn(prose)) {
    if (resolvePath(target, path).kind !== "missing") continue;
    counts.broken++;
    gate(path, `broken entry: ${target} is not in the bundle`, { line: page.line + line });
  }
  if (!drift) return;
  const plain = (text) =>
    text.toLowerCase().replace(/[\\"'`*_]/g, "").replace(/\s+/g, " ").replace(/\.\s*$/, "").trim();
  prose.split("\n").forEach((text, line) => {
    const entry = /^\s*[-*+]\s+\[[^\]]+\]\(([^)\s]+)\)\s*[-–:]\s+(.+)$/.exec(text);
    const concept = entry && concepts.get(resolvePath(entry[1], path).path);
    const description = plain(textOf(concept?.meta.description));
    if (entry && !plain(entry[2]).includes(description)) {
      warn(path, `the entry for ${entry[1]} differs from the description of that concept`, page.line + line);
    }
  });
};

const checkLog = (path) => {
  const page = readPage(path);
  if (page.hasBlock) error(path, "a log.md has no frontmatter", 1);
  const seen = [];
  proseOf(page.body).split("\n").forEach((text, index) => {
    const date = /^##\s+(.+?)\s*$/.exec(text)?.[1];
    if (!date) return;
    const line = page.line + index;
    // A merge that keeps the lines of both sides leaves a date twice or out of
    // order. Moving the entries repairs that; the entries themselves are history.
    if (!DAY.test(date) || instantOf(date) === null) error(path, `the heading "${date}" is not a YYYY-MM-DD date`, line);
    else if (seen.includes(date)) warn(path, `the date ${date} has two headings. Put its entries under one`, line);
    else if (seen.length && date > seen.at(-1)) warn(path, `${date} follows ${seen.at(-1)}, but the newest date comes first`, line);
    seen.push(date);
  });
};

const checkConcept = (path, { meta, body, line }) => {
  const type = textOf(meta.type);
  const gateSince = (since) => (message) => gate(path, message, { since });
  const v2 = gateSince("0.2");
  const v3 = gateSince("0.3");

  const actor = (field, value) => {
    if (!ACTOR.test(textOf(value))) {
      warn(path, `${field} "${textOf(value)}" is not an actor: <producer>/<version>, or <scheme>:<id> such as human:<id>`);
    }
  };
  const timestamp = (field, value) => {
    if (!isPresent(value)) return null;
    const instant = instantOf(value);
    if (instant === null) v3(`${field} "${textOf(value)}" is not a timestamp: 2026-06-30T14:00:00Z, or 2026-06-30`);
    return instant;
  };
  const pathField = (field, value) => {
    const target = textOf(value);
    if (!target) return;
    const found = resolvePath(target, path);
    if (found.kind === "found") connect(path, found.path);
    else if (found.fromRoot) {
      v3(`${field} "${target}" resolves only from the bundle root. Write "/${target}"`);
      if (!declares("0.3")) connect(path, found.fromRoot);
    } else if (found.kind === "missing") v3(`${field} "${target}" is not in the bundle`);
  };
  const window = (field, value) => {
    if (!isPresent(value)) return;
    if (!isMapping(value) || !isPresent(value.from) || !isPresent(value.to)) warn(path, `${field} needs "from" and "to"`);
    else for (const end of ["from", "to"]) timestamp(`${field}.${end}`, value[end]);
  };

  // Identity.
  for (const key of ["type", "title", "description", "status"]) {
    if (meta[key] instanceof Unquoted) warn(path, `quote the ${key}. YAML does not read ${meta[key].raw} as text`);
  }
  if (isPresent(meta.tags) && !Array.isArray(meta.tags)) warn(path, "tags is not a list, so readers see one tag");
  if (listOf(meta.tags).some((tag) => tag instanceof Unquoted)) warn(path, "quote each tag that is a number or a boolean");
  pathField("resource", meta.resource);

  // Provenance.
  const prose = proseOf(body);
  if (declares("0.2")) {
    if (isPresent(meta.timestamp)) v2("timestamp is a key of version 0.1. Write generated: { by, at }");
    if (/^#\s+Citations\s*$/m.test(prose)) v2("a Citations section is a form of version 0.1. Write sources in the frontmatter");
  }
  const ids = new Set();
  listOf(meta.sources).forEach((source, i) => {
    const field = `sources[${i}]`;
    if (!isMapping(source) || !isPresent(source.resource)) return v2(`${field} has no "resource", so readers ignore it`);
    const id = textOf(source.id);
    if (ids.has(id)) warn(path, `${field}.id "${id}" is in use already`);
    if (id) ids.add(id);
    if (isPresent(source.author)) actor(`${field}.author`, source.author);
    timestamp(`${field}.last_modified`, source.last_modified);
    window(`${field}.usage_window`, source.usage_window);
    if (isPresent(source.usage_count) && !isPresent(source.usage_window) && !isPresent(meta.usage_window)) {
      warn(path, `${field}.usage_count needs a usage_window that says for which time it counts`);
    }
    // Words with spaces describe a scope, such as "all queries in project X".
    if (!/\s/.test(textOf(source.resource))) pathField(`${field}.resource`, source.resource);
  });
  window("usage_window", meta.usage_window);
  // Footnotes are ordinary Markdown until a source has an id to cite.
  prose.split("\n").forEach((text, index) => {
    for (const [, label] of ids.size ? text.matchAll(/\[\^([^\]\s]+)\]/g) : []) {
      if (!ids.has(label)) warn(path, `the footnote [^${label}] matches no id in sources`, line + index);
    }
  });

  // Trust. A day without a time means its first second. A confirmation then looks
  // older than a change on the same day.
  const moment = (field, value) => {
    if (DAY.test(textOf(value))) warn(path, `${field} has no time, so a comparison within that day goes wrong`);
    return timestamp(field, value);
  };
  let changed = null;
  if (isPresent(meta.generated)) {
    const { by, at } = isMapping(meta.generated) ? meta.generated : {};
    if (isPresent(by)) actor("generated.by", by);
    else v2('generated has no "by", which names who wrote the content');
    if (!isPresent(at)) warn(path, 'generated has no "at", so readers cannot tell whether a confirmation is current');
    changed = moment("generated.at", at);
  }
  const events = listOf(meta.verified).flatMap((event, i) => {
    const field = `verified[${i}]`;
    if (!isMapping(event) || !isPresent(event.by) || !isPresent(event.at)) {
      v3(`${field} needs "by" and "at". Readers ignore it`);
      return [];
    }
    actor(`${field}.by`, event.by);
    return moment(`${field}.at`, event.at) ?? [];
  });
  if (changed !== null && events.length && events.every((at) => at < changed)) {
    info(path, "unverified: every confirmation is older than the last change");
  }

  // Lifecycle.
  const status = textOf(meta.status);
  if (status && !STATUSES.includes(status)) v2(`status "${status}" is not draft, stable, or deprecated`);
  if (isPresent(meta.superseded_by)) {
    if (status !== "deprecated") v3("superseded_by means nothing without status: deprecated");
    pathField("superseded_by", meta.superseded_by);
  }
  const staleAfter = timestamp("stale_after", meta.stale_after);
  if (staleAfter !== null && Date.now() >= staleAfter) {
    counts.stale++;
    info(path, `stale: check it again. stale_after was ${textOf(meta.stale_after)}`);
  }

  // Attested computations.
  if (type === "Attested Computation") {
    const blocks = countComputations(body);
    if (!isPresent(meta.runtime)) v2('an Attested Computation needs a "runtime"');
    if (isPresent(meta.computation) && blocks) warn(path, "the computation is both a file and a code block. Readers use the file");
    if (!isPresent(meta.computation) && !blocks) v2("no computation: name a file in computation, or put a code block under # Computation");
    if (!isPresent(meta.computation) && blocks > 1) warn(path, `# Computation has ${blocks} code blocks. Readers use the first one`);
    if (!isPresent(meta.attester)) warn(path, "without an attester, readers cannot show a value as attested");
    listOf(meta.parameters).forEach((parameter, i) => {
      if (!isMapping(parameter) || !isPresent(parameter.name) || !isPresent(parameter.type)) v3(`parameters[${i}] needs "name" and "type"`);
    });
    pathField("computation", meta.computation);
    for (const key of ["executor", "attester"]) {
      if (!isPresent(meta[key])) continue;
      if (isMapping(meta[key]) && isPresent(meta[key].resource)) pathField(`${key}.resource`, meta[key].resource);
      else v3(`${key} needs a "resource"`);
    }
  }

  // Links.
  for (const { target, line: index } of linksIn(prose)) {
    const found = resolvePath(target, path);
    if (found.kind === "found") connect(path, found.path);
    if (found.kind !== "missing") continue;
    counts.broken++;
    gate(path, `broken link: ${target} is not in the bundle`, { line: line + index });
  }
};

for (const path of pages) {
  if (basename(path) === "index.md") checkIndex(path);
  if (basename(path) === "log.md") checkLog(path);
}
for (const [path, page] of concepts) checkConcept(path, page);

for (const path of concepts.keys()) {
  if (concepts.size === 1 || linked.has(path)) continue;
  counts.orphans++;
  gate(path, "orphan: no link connects it to another concept");
}

// Paths that differ only by case are one file on Windows and macOS.
const spellings = new Map();
for (const path of files) {
  const other = spellings.get(path.toLowerCase());
  if (other) warn(path, `differs from ${other} only by case`);
  spellings.set(path.toLowerCase(), path);
}

const extensions = new Map();
for (const { meta } of concepts.values()) {
  for (const key of Object.keys(meta)) {
    if (!KNOWN_KEYS.has(key) && !key.startsWith("x-")) extensions.set(key, (extensions.get(key) ?? 0) + 1);
  }
}
if (extensions.size) {
  const list = [...extensions].map(([key, count]) => `${key} (${count})`).join(", ");
  info(".", `keys that OKF does not define, and could define later because they have no x- prefix: ${list}`);
}

// --- Result -------------------------------------------------------------------

const count = (level) => findings.filter((finding) => finding.level === level).length;
for (const level of LEVELS) {
  for (const { place, message } of findings.filter((finding) => finding.level === level)) {
    console.log(`${level.padEnd(5)} ${place}: ${message}`);
  }
}
const failed = count("error") > 0 || count("gate") > 0;
const verdict = count("error")
  ? "NOT conformant."
  : count("gate")
    ? "Conformant, but the producer gate failed."
    : "Conformant.";
console.log(
  `\nOKF 0.3 check of "${root}" (${declared ? `declares ${declared}` : "declares no version"}): ` +
    `${concepts.size} concept(s), ${count("error")} error(s), ${count("warn") + count("gate")} warning(s); ` +
    `${counts.broken} broken link(s), ${counts.orphans} orphan(s), ${counts.stale} stale` +
    `${strict ? " [--strict]" : ""}. ${verdict}`,
);
process.exit(failed ? 1 : 0);
