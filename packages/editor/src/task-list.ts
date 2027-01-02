import { TaskList } from '@tiptap/extension-list';
import type MarkdownIt from 'markdown-it';

// useTaskLists marks a whole list as a task list when any item is a task, and the editor has no
// plain item inside a task list or a numbered task list. Each run of tasks becomes a task list of
// its own, the other items stay in a list of the original kind and keep their numbers, and a
// numbered task list loses its numbers.
export function splitTaskLists(root: Element) {
  for (const list of root.querySelectorAll('.contains-task-list')) {
    const runs: { task: boolean; items: Element[] }[] = [];
    for (const item of list.children) {
      const task = item.classList.contains('task-list-item');
      const last = runs.at(-1);
      if (last?.task === task) last.items.push(item);
      else runs.push({ task, items: [item] });
    }
    const start = Number(list.getAttribute('start') ?? 1);
    let position = 0;
    const lists = runs.map((run) => {
      const element = list.ownerDocument.createElement(run.task ? 'ul' : list.localName);
      if (run.task) element.setAttribute('data-type', 'taskList');
      else if (list.localName === 'ol' && start + position !== 1)
        element.setAttribute('start', String(start + position));
      position += run.items.length;
      element.append(...run.items);
      return element;
    });
    list.replaceWith(...lists);
  }
}

// Marks the items that start with [ ] or [x], and their lists, as markdown-it-task-lists does.
// That package looks for the list of each item from the item back, which takes seconds on a list
// of thousands.
export function useTaskLists(markdown: MarkdownIt) {
  markdown.core.ruler.after('inline', 'github-task-lists', ({ tokens, Token }) => {
    const lists: (typeof tokens)[number][] = [];
    tokens.forEach((token, index) => {
      if (/^(bullet|ordered)_list_open$/.test(token.type)) lists.push(token);
      else if (/^(bullet|ordered)_list_close$/.test(token.type)) lists.pop();
      const item = tokens[index - 2];
      if (token.type !== 'inline' || tokens[index - 1]?.type !== 'paragraph_open') return;
      if (item?.type !== 'list_item_open') return;
      const task = /^\[([ xX])\] /.exec(token.content);
      if (!task || !token.children?.[0]) return;
      const box = new Token('html_inline', '', 0);
      box.content = `<input type="checkbox"${task[1] === ' ' ? '' : ' checked=""'}>`;
      // The space after the box stays, as markdown-it-task-lists leaves it.
      token.content = token.content.slice(3);
      token.children[0].content = token.children[0].content.slice(3);
      token.children.unshift(box);
      item.attrSet('class', 'task-list-item');
      lists.at(-1)!.attrSet('class', 'contains-task-list');
    });
  });
}

// It replaces the task-list parse rule tiptap-markdown ships, and keeps its serializer.
export const MarkdownTaskList = TaskList.extend({
  addStorage() {
    return {
      markdown: {
        parse: {
          setup: useTaskLists,
          updateDOM: splitTaskLists,
        },
      },
    };
  },
});
