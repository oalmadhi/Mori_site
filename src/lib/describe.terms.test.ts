/** Keyword colours and tooltip keys in rendered card text. */
import { describe, expect, it } from 'vitest';
import { renderHtml, type TermResolver } from './describe.ts';

const term: TermResolver = (kind, name, id) => {
  if (kind === 'kw' && name === 'Vulnerable') return { key: 'vulnerable', color: 'damage' };
  if (kind === 'kw' && name === 'Odd') return { color: 'misc' };
  if (kind === 'kw' && name === 'Bad') return { key: 'x"y', color: 'red;}<script>' };
  if (kind === 'derived' && id === 'derived.ann.jab') return { key: 'ann--card-jab' };
  return undefined;
};
const html = (template: string) => renderHtml({ template }, { term });

describe('renderHtml with a term resolver', () => {
  it('colours a keyword and points it at its tooltip', () => {
    expect(html('Apply {Vulnerable}.')).toBe('Apply <span class="kw" data-kw="vulnerable" tabindex="0" data-c="damage">Vulnerable</span>.');
  });

  it('gives a keyword with no description its colour but no tooltip or tab stop', () => {
    expect(html('{Odd}')).toBe('<span class="kw" data-c="misc">Odd</span>');
    expect(html('{Unknown}')).toBe('<span class="kw">Unknown</span>');
  });

  it('turns a generated card it knows into a tooltip and leaves the others as plain references', () => {
    expect(html('{derived:derived.ann.jab|Jab}')).toContain('data-kw="ann--card-jab"');
    expect(html('{derived:Other}')).toBe('<span class="ref" data-ref="derived">Other</span>');
  });

  it('never lets resolver output break out of the markup', () => {
    const out = html('{Bad}');
    expect(out).not.toContain('<script>');
    expect(out).not.toContain('data-c=');
    expect(out).toContain('data-kw="x&quot;y"');
  });

  it('keeps the old output when no resolver is given', () => {
    expect(renderHtml({ template: '{Poison}' })).toBe('<span class="kw" data-kw="poison" tabindex="0">Poison</span>');
  });
});
