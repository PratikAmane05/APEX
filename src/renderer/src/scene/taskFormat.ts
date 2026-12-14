/**
 * Turns a task the Legend wrote for an Anchor into readable markdown.
 *
 * The Legend writes dense, prompt-style text: ALL-CAPS labels ("FILE
 * OWNERSHIP:", "YOUR ROLE = ui."), numbered steps run inline ("(1) OBJECTIVE:
 * … (2) OUTPUT: …"), file paths in plain text, and Apex appends its standard
 * worker instructions ("[CAPABILITIES] …", "[WORKER COMPLETION] …"). Shown
 * as-is that is one wall of text. This splits it into headed sections, puts
 * paths and code in code style, and separates Apex's boilerplate so the UI can
 * fold it away.
 */

export interface FormattedTask {
  /** "core", "ui" … when the task says "YOUR ROLE = …". */
  role?: string;
  /** The task itself, as markdown. */
  markdown: string;
  /** Apex's standard instruction blocks, each with a readable title. */
  boilerplate: { title: string; markdown: string }[];
}

const ACRONYMS = new Set(['api', 'ui', 'ux', 'css', 'ts', 'js', 'json', 'url', 'cli', 'html', 'id', 'mcp', 'qa', 'ci', 'pr']);
const sentenceCase = (label: string): string => {
  const s = label.trim().toLowerCase().replace(/\s*\/\s*/g, ' / ').replace(/_/g, ' ')
    .replace(/\b[a-z]+\b/g, (w) => (ACRONYMS.has(w) ? w.toUpperCase() : w));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Wrap file paths, file names and JSX tags in backticks (outside existing code). */
function codeify(text: string): string {
  return text
    .split(/(`[^`]*`)/)
    .map((part, i) => {
      if (i % 2 === 1) return part; // already code
      return part
        .replace(/<\/?[A-Z][\w.]*\s*\/?>/g, (m) => `\`${m}\``)
        .replace(
          /(?<![\w`/.:-])((?:\$?[\w.*-]+\/)+[\w.*-]+\/?|[\w*-]+\.(?:tsx?|jsx?|mjs|cjs|json|css|scss|html|md|ya?ml|toml|py|go|rs|sh|lock))(?![\w`])/g,
          // Leave URLs, version numbers and ALL-CAPS labels ("BOUNDARIES/DONE") alone.
          (m) => (/^https?:/.test(m) || /^\d+(\.\d+)*$/.test(m) || (/[A-Z]/.test(m) && m === m.toUpperCase()) ? m : `\`${m}\``),
        );
    })
    .join('');
}

/** "FILE OWNERSHIP: x" / "(2) OUTPUT: x" / "STATE API (owned by …):" → heading + body. */
function headings(text: string): string {
  // Inline numbered steps start on their own line.
  let t = text.replace(/\s+\((\d+)\)\s+(?=[A-Z])/g, '\n($1) ');
  t = t.replace(
    /^(?:\((\d+)\)\s*)?([A-Z][A-Z0-9 /&'_-]{2,}[A-Z])(\s*\([^)\n]*\))?\s*[:=]\s*/gm,
    (_m, num: string | undefined, label: string, paren: string | undefined) => {
      const title = `${num ? `${num}. ` : ''}${sentenceCase(label)}`;
      const note = paren ? ` · ${paren.trim().replace(/^\(|\)$/g, '')}` : '';
      return `\n\n#### ${title}${note}\n\n`;
    },
  );
  // A heading that is only a label with a parenthetical and no colon, e.g.
  // "SHARED CONTRACT (Task Board: …)." at the very start.
  t = t.replace(/^([A-Z][A-Z0-9 /&'_-]{2,}[A-Z])\s*\(([^)\n]*)\)\.?\s*/m, (_m, label: string, paren: string) =>
    `#### ${sentenceCase(label)}\n\n_${paren.trim()}._ `,
  );
  return t;
}

export function formatTask(raw: string): FormattedTask {
  let text = (raw ?? '').replace(/^\s*\[AUTONOMOUS WORKER TASK[^\]]*\]\s*/i, '').replace(/\r\n/g, '\n').trim()
    .replace(/^the task starts now:\s*/i, '');

  // Split off Apex's bracketed instruction blocks: "[CAPABILITIES] …".
  const boilerplate: FormattedTask['boilerplate'] = [];
  const blockRe = /(^|\n)\s*\[([A-Z][A-Z0-9 _/-]{2,})\]\s*/g;
  const first = blockRe.exec(text);
  if (first) {
    const tail = text.slice(first.index);
    text = text.slice(0, first.index).trim();
    const parts = tail.split(/(?:^|\n)\s*\[([A-Z][A-Z0-9 _/-]{2,})\]\s*/);
    for (let i = 1; i < parts.length; i += 2) {
      const body = (parts[i + 1] ?? '').trim();
      if (body) boilerplate.push({ title: sentenceCase(parts[i]), markdown: codeify(body) });
    }
  }

  // "YOUR ROLE = core." becomes a chip, not a line.
  let role: string | undefined;
  text = text.replace(/YOUR ROLE\s*=\s*['"]?([\w-]+)['"]?\.?\s*/i, (_m, r: string) => { role = r; return ''; });

  const markdown = headings(codeify(text))
    .replace(/\n{3,}/g, '\n\n')
    .replace(/(#### [^\n]+\n\n)([a-z])/g, (_m, h: string, c: string) => h + c.toUpperCase())
    // "- `file.ts`: export type X = …" — the signature after a path is code too.
    .replace(/^(- `[^`\n]+`:\s*)((?:export|function|interface|type|const|class)\b[^`\n]*)$/gm, (_m, lead: string, code: string) => `${lead}\`${code.trim()}\``)
    .trim();

  return { role, markdown: markdown || '_(empty)_', boilerplate };
}
