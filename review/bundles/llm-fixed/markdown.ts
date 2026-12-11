import { Marked } from 'marked';

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const renderer = new Marked({
    renderer: {
        html: ({ text }) => escape(text),
        image: ({ text }) => `<em>[image removed: ${escape(text || 'no description')}]</em>`,
        link({ tokens, href }) {
            const label = this.parser.parseInline(tokens);
            return `${label} <code>${escape(href)}</code>`;
        }
    }
});

export const renderReply = (md: string) => renderer.parse(md, { async: false });
