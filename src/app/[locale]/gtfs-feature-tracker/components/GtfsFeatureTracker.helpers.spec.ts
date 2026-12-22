import type { GtfsFieldMeta, Token } from './types';
import {
  linkLabel,
  splitDocLinks,
  tokenizeDetail,
} from './GtfsFeatureTracker.helpers';

const fields = new Map<string, GtfsFieldMeta>([
  [
    'stop_url',
    {
      name: 'stop_url',
      fileName: 'stops.txt',
      module: '',
      presence: 'Optional',
      description: 'URL of a web page about the location.',
    },
  ],
]);

function text(tokens: Token[]): string {
  return tokens
    .map((t) =>
      t.type === 'text' || t.type === 'field' || t.type === 'file'
        ? t.value
        : t.type === 'mdlink'
          ? `[${t.label}]`
          : '',
    )
    .join('');
}

describe('splitDocLinks', () => {
  it('lifts bare URLs out of the note together with their "Learn more:" lead-in', () => {
    const { inline, links } = splitDocLinks(
      tokenizeDetail(
        'stop_url is ignored. Learn more: https://support.example.com/a?b=1',
        fields,
      ),
    );
    expect(links).toEqual(['https://support.example.com/a?b=1']);
    expect(text(inline)).toBe('stop_url is ignored.');
    expect(inline[0]).toMatchObject({ type: 'field', value: 'stop_url' });
  });

  it('drops the parentheses around a lifted URL and dedupes repeated links', () => {
    const { inline, links } = splitDocLinks(
      tokenizeDetail(
        'See the docs (https://a.example/x). Again https://a.example/x.',
        fields,
      ),
    );
    expect(links).toEqual(['https://a.example/x']);
    expect(text(inline)).toBe('See the docs. Again');
  });

  it('keeps markdown links inline', () => {
    const { inline, links } = splitDocLinks(
      tokenizeDetail('Uses [extensions](https://a.example/ext).', fields),
    );
    expect(links).toEqual([]);
    expect(text(inline)).toBe('Uses [extensions].');
  });
});

describe('linkLabel', () => {
  it('shows the host without www', () => {
    expect(linkLabel('https://www.developers.example.com/x')).toBe(
      'developers.example.com',
    );
    expect(linkLabel('not a url')).toBe('not a url');
  });
});
