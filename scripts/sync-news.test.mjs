import { describe, expect, it } from 'vitest';
import { normalize } from './sync-news.mjs';

const HUB = 'https://store.steampowered.com/news/app/3052450';
const LINK = 'https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/';

function post(overrides = {}) {
  const gid = overrides.gid ?? '1800000000000000001';
  return {
    gid,
    title: 'A post',
    url: `${LINK}${gid}`,
    feedname: 'steam_community_announcements',
    date: 1_796_000_000,
    ...overrides,
  };
}

const wrap = (...newsitems) => ({ appnews: { appid: 3052450, newsitems } });

describe('official news headlines', () => {
  it('keeps the headline, the date and the link of an official post', () => {
    const [item] = normalize(wrap(post({ title: 'V2.7.0.0 Maintenance Announcement' })));
    expect(item).toEqual({
      id: '1800000000000000001',
      title: 'V2.7.0.0 Maintenance Announcement',
      date: new Date(1_796_000_000 * 1000).toISOString(),
      url: `${LINK}1800000000000000001`,
      kind: 'update',
    });
  });

  it('leaves out press coverage and posts without a usable id or date', () => {
    const result = normalize(
      wrap(
        post({ gid: '1800000000000000002', title: 'Kept' }),
        post({ gid: '1800000000000000003', title: 'Press piece', feedname: 'pcgamer' }),
        post({ gid: '../../etc/passwd', title: 'Bad id' }),
        post({ gid: '1800000000000000004', title: 'Bad date', date: 'yesterday' }),
        post({ gid: '1800000000000000005', title: '   ' }),
      ),
    );
    expect(result.map((item) => item.title)).toEqual(['Kept']);
  });

  it('never passes on a link that is not Steam\'s own', () => {
    const result = normalize(
      wrap(
        post({ gid: '1800000000000000002', title: 'Script link', url: 'javascript:alert(1)' }),
        post({ gid: '1800000000000000003', title: 'Other site', url: 'https://example.com/steam_community_announcements/123456' }),
        post({ gid: '1800000000000000004', title: 'Trailing path', url: `${LINK}1800000000000000004/../x` }),
      ),
    );
    expect(result.map((item) => item.url)).toEqual([HUB, HUB, HUB]);
  });

  it('cleans the headline', () => {
    const [item] = normalize(wrap(post({ title: `\u{1F389}\u{2728}  New\u0000 event\n is   live ${'x'.repeat(300)}` })));
    expect(item.title.startsWith('New event is live x')).toBe(true);
    expect(item.title.length).toBeLessThanOrEqual(140);
  });

  it('marks posts that change the game and leaves the rest as news', () => {
    const kinds = Object.fromEntries(
      normalize(
        wrap(
          post({ gid: '1800000000000000002', title: 'V2.7.0 Version Outlook - Part III', date: 1_796_000_005 }),
          post({ gid: '1800000000000000003', title: 'Hotfix notice', date: 1_796_000_004 }),
          post({ gid: '1800000000000000004', title: 'PV - Echoes of Astral Reign', date: 1_796_000_003 }),
          post({ gid: '1800000000000000005', title: 'Fan art contest results', date: 1_796_000_002 }),
        ),
      ).map((item) => [item.title, item.kind]),
    );
    expect(kinds).toEqual({
      'V2.7.0 Version Outlook - Part III': 'update',
      'Hotfix notice': 'update',
      'PV - Echoes of Astral Reign': 'news',
      'Fan art contest results': 'news',
    });
  });

  it('shows a daily countdown once, with its newest post', () => {
    const result = normalize(
      wrap(
        post({ gid: '1800000000000000002', title: 'Finale Countdown: 3 DAYS', date: 1_796_000_000 }),
        post({ gid: '1800000000000000003', title: 'Finale Countdown: 2 DAYS', date: 1_796_086_400 }),
        post({ gid: '1800000000000000004', title: 'Finale Countdown: 1 DAY', date: 1_796_172_800 }),
      ),
    );
    expect(result.map((item) => item.title)).toEqual(['Finale Countdown: 1 DAY']);
  });

  it('keeps the notes for two different patches apart', () => {
    const result = normalize(
      wrap(
        post({ gid: '1800000000000000002', title: 'V2.6.5.0 Maintenance Announcement', date: 1_796_000_000 }),
        post({ gid: '1800000000000000003', title: 'V2.7.0.0 Maintenance Announcement', date: 1_796_086_400 }),
      ),
    );
    expect(result.map((item) => item.title)).toEqual(['V2.7.0.0 Maintenance Announcement', 'V2.6.5.0 Maintenance Announcement']);
  });

  it('lists the newest twelve first', () => {
    const posts = Array.from({ length: 20 }, (_, index) =>
      post({ gid: String(1_800_000_000_000_000_100n + BigInt(index)), title: `Story chapter ${'abcdefghijklmnopqrst'[index]}`, date: 1_796_000_000 + index * 3600 }),
    );
    const result = normalize(wrap(...posts));
    expect(result).toHaveLength(12);
    expect(result[0].title).toBe('Story chapter t');
    expect(result.map((item) => item.date)).toEqual([...result.map((item) => item.date)].sort().reverse());
  });

  it('refuses a response that is not the news list it expects', () => {
    expect(() => normalize({})).toThrow();
    expect(() => normalize({ appnews: { newsitems: 'nope' } })).toThrow();
    expect(() => normalize(null)).toThrow();
  });
});
