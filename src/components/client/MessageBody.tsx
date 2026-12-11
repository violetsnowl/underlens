import { Fragment, type ReactNode } from 'react';

interface Block {
  kind: 'text' | 'list';
  lines: string[];
}

/** 把消息按行拆成段落与「· 」开头的列表 */
function parseBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^[·•-]\s*(.+)$/.exec(line);
    const last = blocks[blocks.length - 1];
    if (bullet) {
      if (last?.kind === 'list') last.lines.push(bullet[1]);
      else blocks.push({ kind: 'list', lines: [bullet[1]] });
    } else {
      blocks.push({ kind: 'text', lines: [line] });
    }
  }
  return blocks;
}

function renderInline(text: string): ReactNode {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 === 1 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>
  );
}

/**
 * 助手消息正文。当前这一问放大成主角（优先取带加粗重点的那段），其余内容退为说明；
 * 往期消息一律平排。
 */
export function MessageBody({ content, current }: { content: string; current: boolean }) {
  const blocks = parseBlocks(content);
  const marked = blocks.findIndex((b) => b.kind === 'text' && b.lines[0].includes('**'));
  const leadIndex = current
    ? marked >= 0
      ? marked
      : blocks.findIndex((b) => b.kind === 'text')
    : -1;

  return (
    <div className="flex flex-col gap-2">
      {blocks.map((block, i) =>
        block.kind === 'list' ? (
          <ul key={i} className="m-0 flex list-none flex-col gap-0.5 p-0">
            {block.lines.map((line, j) => (
              <li key={j} className="pl-4 -indent-4">
                <span aria-hidden="true" className="inline-block w-4 indent-0">
                  ·
                </span>
                {renderInline(line)}
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className={i === leadIndex ? 'msg-lead' : undefined}>
            {renderInline(block.lines[0])}
          </p>
        )
      )}
    </div>
  );
}
