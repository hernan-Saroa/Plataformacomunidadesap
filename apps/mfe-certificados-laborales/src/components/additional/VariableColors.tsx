import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { variableLabels } from './draft';

function tokenColor(token: string) {
  const key = token.slice(1, -1);
  return key === 'DETALLE' ? 'detail' : Object.hasOwn(variableLabels, key) ? 'variable' : 'unknown';
}

// Los rangos de color se dibujan sobre el texto. No modifican el Delta,
// la selección del usuario, las posiciones del formato ni el PDF.
export function colorVariables(root: HTMLElement) {
  if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') return;
  const groups = { variable: new Highlight(), detail: new Highlight(), unknown: new Highlight() };
  for (const line of Array.from(root.children)) {
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let text = '';
    const nodes: { node: Node; start: number; end: number }[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const start = text.length;
      text += node.textContent;
      nodes.push({ node, start, end: text.length });
    }
    let at = 0;
    for (const match of text.matchAll(/\[[^\[\]\n]*\]/g)) {
      const start = match.index!;
      const end = start + match[0].length;
      while (nodes[at].end <= start) at++;
      const range = document.createRange();
      range.setStart(nodes[at].node, start - nodes[at].start);
      while (nodes[at].end < end) at++;
      range.setEnd(nodes[at].node, end - nodes[at].start);
      groups[tokenColor(match[0])].add(range);
    }
  }
  const keys = Object.entries(groups);
  for (const [key, group] of keys) CSS.highlights.set('ad-' + key, group);
  return () => {
    for (const [key, group] of keys)
      if (CSS.highlights.get('ad-' + key) === group) CSS.highlights.delete('ad-' + key);
  };
}

// Los controles nativos no exponen rangos DOM. Una capa sin interacción
// reproduce únicamente el fondo de sus variables, incluso al desplazarse.
export function VariableField({ text, children }: { text: string; children: ReactNode }) {
  const layer = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mirror = layer.current!;
    const input = mirror.previousElementSibling as HTMLInputElement | HTMLTextAreaElement;
    function sync() {
      mirror.style.width = input.clientWidth + 'px';
      mirror.style.height = input.clientHeight + 'px';
      mirror.scrollLeft = input.scrollLeft;
      mirror.scrollTop = input.scrollTop;
    }
    sync();
    input.addEventListener('scroll', sync);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    observer?.observe(input);
    return () => {
      input.removeEventListener('scroll', sync);
      observer?.disconnect();
    };
  }, [text]);
  return (
    <span className="ad-variable-field">
      {children}
      <span className="ad-token-layer" aria-hidden="true" ref={layer}>
        {text.split(/(\[[^\[\]\n]*\])/g).map((value, i) =>
          i % 2 ? (
            <span className={'ad-token-' + tokenColor(value)} key={i}>
              {value}
            </span>
          ) : (
            value
          ),
        )}
      </span>
    </span>
  );
}
