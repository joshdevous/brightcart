import { Marked } from 'marked';

export const renderReply = (md: string) => new Marked().parse(md, { async: false });
