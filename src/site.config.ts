/** Site-wide settings. The name is a working title: change it here and it updates everywhere. */
export const SITE = {
  name: 'Mori Guide',
  shortName: 'Mori Guide',
  tagline: 'Tier list, meta comps and line-up builder for Morimens',
  description:
    'An unofficial, free Morimens guide: every Awakener and Wheel of Destiny, a tier list for each game mode, meta team comps with setup steps, auto-battle comps and a line-up builder that explains its picks.',
  repo: 'https://github.com/oalmadhi/Mori_site',
  game: 'Morimens',
} as const;

export interface NavItem {
  label: string;
  path: string;
  icon: string;
  badge?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    label: 'Start here',
    items: [
      { label: 'Home', path: '/', icon: 'home' },
      { label: 'Beginner guide', path: '/guides/beginner/', icon: 'book' },
    ],
  },
  {
    label: 'Meta',
    items: [
      { label: 'Tier list', path: '/tier-list/', icon: 'tiers' },
      { label: 'Meta comps', path: '/comps/', icon: 'team' },
      { label: 'Auto comps', path: '/comps/auto/', icon: 'auto' },
      { label: 'Line-up builder', path: '/builder/', icon: 'builder' },
    ],
  },
  {
    label: 'Database',
    items: [
      { label: 'Awakeners', path: '/awakeners/', icon: 'awakener' },
      { label: 'Wheels of Destiny', path: '/wheels/', icon: 'wheel' },
      { label: 'Covenants', path: '/covenants/', icon: 'covenant' },
      { label: 'Posses', path: '/posses/', icon: 'posse' },
    ],
  },
  {
    label: 'Guides',
    items: [
      { label: 'Game modes', path: '/modes/', icon: 'modes' },
      { label: 'Team building', path: '/guides/team-building/', icon: 'puzzle' },
      { label: 'Realms and rules', path: '/guides/realms-and-rules/', icon: 'realm' },
      { label: 'Auto-battle', path: '/guides/auto-battle/', icon: 'auto' },
      { label: 'Glossary', path: '/guides/glossary/', icon: 'glossary' },
    ],
  },
  {
    label: 'About',
    items: [{ label: 'Sources & method', path: '/about/', icon: 'info' }],
  },
];
