const listPattern = /^\s*([-*+]|\d+[.)])\s+(.*)$/;
const rulePattern = /^\s*([-*_])(\s*\1){2,}\s*$/;
const dividerPattern = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const inlinePattern = new RegExp([
  "(`[^`\\n]+`)",
  "(\\*\\*[^*\\n]+\\*\\*|(?<!\\w)__[^_\\n]+__(?!\\w))",
  "(\\*[^*\\s][^*\\n]*\\*|(?<!\\w)_[^_\\s][^_\\n]*_(?!\\w))",
  "(\\[[^\\]\\n]+\\]\\(https?:\\/\\/[^\\s)]+\\))",
  "(https?:\\/\\/[^\\s<]*[^\\s<.,;:!?)\\]'\"。，；：！？）])",
].join("|"), "g");

function element(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function link(href, text) {
  const anchor = element("a");
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  appendInline(anchor, text);
  return anchor;
}

function appendInline(parent, text) {
  let last = 0;
  for (const match of text.matchAll(inlinePattern)) {
    parent.append(text.slice(last, match.index));
    const [token, code, strong, emphasis, labelled, bare] = match;
    if (code) {
      const node = element("code");
      node.textContent = code.slice(1, -1);
      parent.append(node);
    } else if (strong) {
      const node = element("strong");
      appendInline(node, strong.slice(2, -2));
      parent.append(node);
    } else if (emphasis) {
      const node = element("em");
      appendInline(node, emphasis.slice(1, -1));
      parent.append(node);
    } else if (labelled) {
      const split = labelled.indexOf("](");
      parent.append(link(labelled.slice(split + 2, -1), labelled.slice(1, split)));
    } else if (bare) {
      parent.append(link(bare, bare));
    }
    last = match.index + token.length;
  }
  parent.append(text.slice(last));
}

function tableCells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function startsTable(lines, index) {
  return lines[index].includes("|") && dividerPattern.test(lines[index + 1] || "");
}

function startsBlock(lines, index) {
  const line = lines[index];
  return /^\s*(```|~~~)/.test(line) || /^#{1,6}\s/.test(line) || /^\s*>/.test(line)
    || rulePattern.test(line) || listPattern.test(line) || startsTable(lines, index);
}

function renderMarkdown(source) {
  const fragment = document.createDocumentFragment();
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const fence = line.match(/^\s*(```|~~~)/);
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (!line.trim()) {
      index += 1;
    } else if (fence) {
      const code = [];
      index += 1;
      while (index < lines.length && !lines[index].trimStart().startsWith(fence[1])) {
        code.push(lines[index]);
        index += 1;
      }
      index += 1;
      const pre = element("pre");
      const node = element("code");
      node.textContent = code.join("\n");
      pre.append(node);
      fragment.append(pre);
    } else if (heading) {
      const node = element(`h${Math.min(heading[1].length + 2, 6)}`);
      appendInline(node, heading[2]);
      fragment.append(node);
      index += 1;
    } else if (rulePattern.test(line)) {
      fragment.append(element("hr"));
      index += 1;
    } else if (startsTable(lines, index)) {
      const wrapper = element("div", "table-scroll");
      const table = element("table");
      const headRow = element("tr");
      for (const cell of tableCells(line)) {
        const node = element("th");
        appendInline(node, cell);
        headRow.append(node);
      }
      const head = element("thead");
      head.append(headRow);
      const body = element("tbody");
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        const row = element("tr");
        for (const cell of tableCells(lines[index])) {
          const node = element("td");
          appendInline(node, cell);
          row.append(node);
        }
        body.append(row);
        index += 1;
      }
      table.append(head, body);
      wrapper.append(table);
      fragment.append(wrapper);
    } else if (/^\s*>/.test(line)) {
      const quote = element("blockquote");
      const quoted = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quoted.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      quote.append(renderMarkdown(quoted.join("\n")));
      fragment.append(quote);
    } else if (listPattern.test(line)) {
      const ordered = /\d/.test(line.match(listPattern)[1]);
      const list = element(ordered ? "ol" : "ul");
      let item;
      while (index < lines.length && lines[index].trim()) {
        const match = lines[index].match(listPattern);
        if (match && /\d/.test(match[1]) === ordered) {
          item = element("li");
          appendInline(item, match[2]);
          list.append(item);
        } else if (!match && /^\s+/.test(lines[index]) && !startsBlock(lines, index)) {
          item.append(" ");
          appendInline(item, lines[index].trim());
        } else {
          break;
        }
        index += 1;
      }
      fragment.append(list);
    } else {
      const paragraph = element("p");
      const text = [];
      while (index < lines.length && lines[index].trim() && (!text.length || !startsBlock(lines, index))) {
        text.push(lines[index].trim());
        index += 1;
      }
      appendInline(paragraph, text.join("\n"));
      fragment.append(paragraph);
    }
  }
  return fragment;
}
