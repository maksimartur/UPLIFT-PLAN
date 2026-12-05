/** All workspace styles as one string, adopted by every mounted shadow root. Order matters. */
import tokens from './tokens.css';
import base from './base.css';
import shell from './shell.css';
import sheet from './sheet.css';
import item from './item.css';
import ai from './ai.css';
import inbox from './inbox.css';
import calendar from './calendar.css';
import review from './review.css';
import system from './system.css';

export const STYLES: string = [tokens, base, shell, sheet, item, ai, inbox, calendar, review, system].join('\n');
