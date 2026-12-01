// The built-in room icons staff pick from on a room's page (Experiences). Drawn
// here, in one style (24×24, 1.8 stroke, no fill), so every venue's list looks
// like one set — and nobody has to make or buy artwork. The key is what's
// stored in experiences.icon (migration 0024); never rename one, only add.
// An unknown or empty key draws nothing, and the room shows its colour block.

type Icon = { label: string; group: string; d: React.ReactNode };

export const ROOM_ICONS: Record<string, Icon> = {
  skull: {
    label: "Skull",
    group: "Spooky",
    d: (
      <>
        <path d="M12 3a8 8 0 0 0-8 8c0 2.8 1.4 4.6 3 5.6V20h10v-3.4c1.6-1 3-2.8 3-5.6a8 8 0 0 0-8-8z" />
        <circle cx="9" cy="11" r="1.6" />
        <circle cx="15" cy="11" r="1.6" />
        <path d="M10 20v-2.5M14 20v-2.5" />
      </>
    ),
  },
  ghost: {
    label: "Ghost",
    group: "Spooky",
    d: (
      <>
        <path d="M5 21V10a7 7 0 0 1 14 0v11l-2.3-1.8L14.3 21 12 19.2 9.7 21l-2.4-1.8z" />
        <circle cx="9.5" cy="10" r="1" />
        <circle cx="14.5" cy="10" r="1" />
      </>
    ),
  },
  eye: {
    label: "Eye",
    group: "Spooky",
    d: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
  },
  cross: {
    label: "Medical cross",
    group: "Spooky",
    d: <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" />,
  },
  alien: {
    label: "Alien",
    group: "Spooky",
    d: (
      <>
        <path d="M12 3c-4.5 0-8 3-8 7.5S8 21 12 21s8-6 8-10.5S16.5 3 12 3z" />
        <path d="M7 10.5c1.5 0 3 1 3.3 2.5-1.5 0-3-1-3.3-2.5zM17 10.5c-1.5 0-3 1-3.3 2.5 1.5 0 3-1 3.3-2.5z" />
      </>
    ),
  },
  wand: {
    label: "Magic wand",
    group: "Fantasy",
    d: (
      <>
        <path d="M4 20 14 10" />
        <path d="M17 3l.9 2.1L20 6l-2.1.9L17 9l-.9-2.1L14 6l2.1-.9z" />
        <path d="M8 4v2M7 5h2M20 13v2M19 14h2" />
      </>
    ),
  },
  potion: {
    label: "Potion",
    group: "Fantasy",
    d: (
      <>
        <path d="M9 3h6M10 3v6l-5 8.5A2.3 2.3 0 0 0 7 21h10a2.3 2.3 0 0 0 2-3.5L14 9V3" />
        <path d="M7.5 15h9" />
      </>
    ),
  },
  "wizard-hat": {
    label: "Wizard hat",
    group: "Fantasy",
    d: (
      <>
        <path d="M3 20h18M5.5 20 10 4.5c.3-1 1.6-1.1 2.1-.2L18.5 20" />
        <path d="M8 14h8" />
      </>
    ),
  },
  book: {
    label: "Spell book",
    group: "Fantasy",
    d: <path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z" />,
  },
  castle: {
    label: "Castle",
    group: "Fantasy",
    d: (
      <>
        <path d="M3 21V8h3v3h3V8h6v3h3V8h3v13z" />
        <path d="M10 21v-5a2 2 0 0 1 4 0v5" />
      </>
    ),
  },
  crown: {
    label: "Crown",
    group: "Fantasy",
    d: <path d="M3 18h18M4 18 3 7l5 4 4-6 4 6 5-4-1 11" />,
  },
  sword: {
    label: "Sword",
    group: "Fantasy",
    d: <path d="M20 4 9 15M20 4h-4M20 4v4M6 12l6 6M7 17l-3 3" />,
  },
  anchor: {
    label: "Anchor",
    group: "Adventure",
    d: (
      <>
        <circle cx="12" cy="5" r="2" />
        <path d="M12 7v14M8 11h8M5 15a7 7 0 0 0 14 0M5 15H3M19 15h2" />
      </>
    ),
  },
  "ship-wheel": {
    label: "Ship's wheel",
    group: "Adventure",
    d: (
      <>
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="1.5" />
        <path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8" />
      </>
    ),
  },
  pyramid: {
    label: "Pyramid",
    group: "Adventure",
    d: <path d="M12 3 2 20h20zM12 3l3 17" />,
  },
  compass: {
    label: "Compass",
    group: "Adventure",
    d: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2 5-5 2 2-5z" />
      </>
    ),
  },
  map: {
    label: "Treasure map",
    group: "Adventure",
    d: <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />,
  },
  gem: {
    label: "Gem",
    group: "Adventure",
    d: <path d="M6 3h12l4 6-10 12L2 9zM2 9h20M9 3 7 9l5 12 5-12-2-6" />,
  },
  rocket: {
    label: "Rocket",
    group: "Adventure",
    d: (
      <>
        <path d="M12 2c3 2.5 4.5 6 4.5 10l-2 4h-5l-2-4C7.5 8 9 4.5 12 2z" />
        <circle cx="12" cy="9" r="1.5" />
        <path d="M7.5 12 5 15v3l3.5-2M16.5 12 19 15v3l-3.5-2M10.5 19.5 12 22l1.5-2.5" />
      </>
    ),
  },
  train: {
    label: "Train",
    group: "Adventure",
    d: (
      <>
        <rect x="5" y="3" width="14" height="14" />
        <path d="M5 11h14M8 21l2-4M16 21l-2-4" />
        <circle cx="9" cy="14" r="0.8" />
        <circle cx="15" cy="14" r="0.8" />
      </>
    ),
  },
  key: {
    label: "Key",
    group: "Mystery & heist",
    d: (
      <>
        <circle cx="8" cy="15" r="4" />
        <path d="M10.8 12.2 20 3M17 6l2 2M15 8l2 2" />
      </>
    ),
  },
  padlock: {
    label: "Padlock",
    group: "Mystery & heist",
    d: (
      <>
        <rect x="5" y="11" width="14" height="10" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4M12 15v2" />
      </>
    ),
  },
  magnifier: {
    label: "Magnifying glass",
    group: "Mystery & heist",
    d: (
      <>
        <circle cx="10" cy="10" r="6" />
        <path d="M14.5 14.5 21 21" />
      </>
    ),
  },
  fedora: {
    label: "Detective hat",
    group: "Mystery & heist",
    d: <path d="M2 16c3 2 17 2 20 0M5 15.5 7 7c.3-1.2 1.6-1.6 2.6-.9L12 8l2.4-1.9c1-.7 2.3-.3 2.6.9l2 8.5" />,
  },
  handcuffs: {
    label: "Handcuffs",
    group: "Mystery & heist",
    d: (
      <>
        <circle cx="7" cy="15" r="4" />
        <circle cx="17" cy="15" r="4" />
        <path d="M9 11.5 10.5 8h3L15 11.5" />
      </>
    ),
  },
  vault: {
    label: "Vault",
    group: "Mystery & heist",
    d: (
      <>
        <rect x="3" y="4" width="18" height="15" />
        <circle cx="12" cy="11.5" r="3.5" />
        <path d="M12 8v1M12 14v1M8.5 11.5h1M14.5 11.5h1M6 19v2M18 19v2" />
      </>
    ),
  },
  "money-bag": {
    label: "Money bag",
    group: "Mystery & heist",
    d: (
      <>
        <path d="M9 3h6l-2 4h-2z" />
        <path d="M11 7c-5 2-7 6-7 9a5 5 0 0 0 5 5h6a5 5 0 0 0 5-5c0-3-2-7-7-9" />
        <path d="M12 11v7M14 13c-.5-.7-4-1-4 .7s4 1.1 4 2.8-3.5 1.4-4 .7" />
      </>
    ),
  },
  bomb: {
    label: "Bomb",
    group: "Mystery & heist",
    d: (
      <>
        <circle cx="10" cy="14" r="7" />
        <path d="M15 9l2-2M17 7l1.5-1.5M19 3v1M21 5h-1M20.5 3.5l-.7.7" />
      </>
    ),
  },
  hourglass: {
    label: "Hourglass",
    group: "Mystery & heist",
    d: <path d="M6 3h12M6 21h12M7 3v3l5 6 5-6V3M7 21v-3l5-6 5 6v3" />,
  },
  mask: {
    label: "Mask",
    group: "Mystery & heist",
    d: (
      <>
        <path d="M3 8c3-1 6-1 9 1 3-2 6-2 9-1 0 5-2 8-5 8-1.7 0-2.8-1.2-4-3-1.2 1.8-2.3 3-4 3-3 0-5-3-5-8z" />
        <path d="M7 11h2M15 11h2" />
      </>
    ),
  },
  snowflake: {
    label: "Snowflake",
    group: "Holidays",
    d: <path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9.5 3.5 12 5l2.5-1.5M9.5 20.5 12 19l2.5 1.5" />,
  },
  tree: {
    label: "Christmas tree",
    group: "Holidays",
    d: <path d="M12 2 6 10h3l-4 6h14l-4-6h3zM12 16v5" />,
  },
  gift: {
    label: "Gift",
    group: "Holidays",
    d: (
      <>
        <rect x="3" y="9" width="18" height="12" />
        <path d="M3 13h18M12 9v12" />
        <path d="M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6 0 6-1.5S14 5 12 9z" />
      </>
    ),
  },
  star: {
    label: "Star",
    group: "Holidays",
    d: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  },
  "candy-cane": {
    label: "Candy cane",
    group: "Holidays",
    d: <path d="M9 21V8a4 4 0 0 1 8 0v1M9 12l3-2M9 16l3-2" />,
  },
  bulb: {
    label: "Light bulb",
    group: "Other",
    d: (
      <>
        <path d="M9 18h6M10 21h4" />
        <path d="M12 3a6 6 0 0 0-3.5 10.9c.4.3.5.7.5 1.1V16h6v-1c0-.4.1-.8.5-1.1A6 6 0 0 0 12 3z" />
      </>
    ),
  },
  music: {
    label: "Music",
    group: "Other",
    d: (
      <>
        <path d="M9 18V5l11-2v13" />
        <circle cx="6.5" cy="18" r="2.5" />
        <circle cx="17.5" cy="16" r="2.5" />
      </>
    ),
  },
  gamepad: {
    label: "Game controller",
    group: "Other",
    d: (
      <>
        <rect x="2" y="7" width="20" height="11" />
        <path d="M7 10v5M4.5 12.5h5" />
        <circle cx="16" cy="11.5" r="0.9" />
        <circle cx="18.5" cy="14" r="0.9" />
      </>
    ),
  },
  film: {
    label: "Film camera",
    group: "Other",
    d: (
      <>
        <rect x="3" y="7" width="13" height="11" />
        <path d="m16 11 5-3v9l-5-3" />
      </>
    ),
  },
  tent: {
    label: "Circus tent",
    group: "Other",
    d: <path d="M12 3v3M3 20 12 6l9 14zM9 20l3-6 3 6" />,
  },
  // Drawn for Enigma's and Time Zone's rooms (2026-12).
  reindeer: {
    label: "Reindeer",
    group: "Holidays",
    d: (
      <>
        <path d="M9.5 10h5l-.8 7.2a1.7 1.7 0 0 1-3.4 0z" />
        <path d="M9.5 11 7 10M14.5 11l2.5-1" />
        <path d="M10.5 10 9 6.5 7 3.5M9 6.5 6 5.5M8 5l.5-2.5M13.5 10 15 6.5l2-3M15 6.5l3-1M16 5l-.5-2.5" />
        <circle cx="12" cy="18.5" r="1.3" />
      </>
    ),
  },
  teddy: {
    label: "Teddy bear",
    group: "Holidays",
    d: (
      <>
        <circle cx="12" cy="8.5" r="4.5" />
        <circle cx="7.8" cy="4.8" r="1.8" />
        <circle cx="16.2" cy="4.8" r="1.8" />
        <circle cx="12" cy="10" r="1.4" />
        <path d="M8.3 12.8A5 5 0 1 0 15.7 12.8" />
      </>
    ),
  },
  cleaver: {
    label: "Cleaver",
    group: "Spooky",
    d: (
      <g transform="rotate(-35 12 12)">
        <path d="M2 8h12v8H4a2 2 0 0 1-2-2z" />
        <circle cx="5" cy="10.5" r="1" />
        <path d="M14 10.5h7.5v3H14" />
      </g>
    ),
  },
  raven: {
    label: "Raven",
    group: "Spooky",
    d: (
      <>
        <path d="M4 18 8 16c-2-1-3-3-2-5 1.5-3 5-4.5 8-4l2-2.5 2.5.5 2.5 1.5-3 .5c.5 4-2 8-7 9z" />
        <path d="M9 12c2 0 4 1 5 3M11 17v3.5M13 16.7v3.8" />
        <circle cx="16.6" cy="6.3" r="0.5" />
      </>
    ),
  },
  "dead-tree": {
    label: "Bare tree",
    group: "Spooky",
    d: <path d="M12 21V11M12 14 8 10l-2 1M8 10 7 6M12 11l4-4 3 1M16 7l-1-3M12 11 10 6M9 21h6" />,
  },
  syringe: {
    label: "Syringe",
    group: "Spooky",
    d: <path d="m18 3 3 3M19.5 4.5 16 8M14 4l6 6M17 7l-9 9-3-3 9-9M7.5 16.5 3 21M11 10l1.5 1.5M9 12l1.5 1.5" />,
  },
  "voodoo-doll": {
    label: "Voodoo doll",
    group: "Spooky",
    d: (
      <>
        <circle cx="12" cy="5.5" r="2.8" />
        <path d="M9.8 8.6 5 10.5l.8 2 3.7-1V15l-2.3 5.5h3L12 17l1.8 3.5h3L14.5 15v-3.5l3.7 1 .8-2-4.8-1.9" />
        <path d="M10.5 14h3M10.6 4.6l1 1M11.6 4.6l-1 1M14.6 4.6l4.2-2.2" />
        <circle cx="19.6" cy="2.2" r="0.9" />
      </>
    ),
  },
  "genie-lamp": {
    label: "Genie lamp",
    group: "Fantasy",
    d: (
      <>
        <path d="M5 13c0 2.5 3 4 7 4s6-1.5 7-3l3-4c-1.5-.3-3 .4-4 1.6-.6-.7-2-1.1-3-1.1H8.5L3 9c.8 2 2 3.5 2 4z" />
        <path d="M10 10.5c0-1.6 1-2.5 2.5-2.5s2.5.9 2.5 2.5M12.5 8V6.5M10 17l-1 3h7l-1-3" />
      </>
    ),
  },
  teacup: {
    label: "Teacup",
    group: "Fantasy",
    d: (
      <>
        <path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M3 21h16" />
        <path d="M9 3c-1 1.5 1 2.5 0 4M12 3c-1 1.5 1 2.5 0 4" />
      </>
    ),
  },
  trident: {
    label: "Trident",
    group: "Adventure",
    d: <path d="M12 3v18M6 3v5a6 6 0 0 0 12 0V3M12 3l-1.5 2.5M12 3l1.5 2.5M10 21h4" />,
  },
  volcano: {
    label: "Volcano",
    group: "Adventure",
    d: <path d="M3 20l6-9h6l6 9zM9 11l1.5 2 1.5-1 1.5 1.5L15 11M10 8c0-2 2-2 2-4M14 8c0-1.5 1.5-2 1.5-3.5" />,
  },
  duck: {
    label: "Duck",
    group: "Other",
    d: (
      <>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M5.7 9 3 10l2.9.7" />
        <path d="M11 11.2c1.5 1.3 4.5 1.3 7-.7 1.5 1 2 2.5 2 4.5a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5c0-1.4.6-2.6 1.6-3.4" />
        <circle cx="9.5" cy="7.3" r="0.5" />
      </>
    ),
  },
  // Second round of options for Enigma's rooms (2026-12).
  owl: {
    label: "Owl",
    group: "Fantasy",
    d: (
      <>
        <path d="M7 6.5c1.3-1 3-1.5 5-1.5s3.7.5 5 1.5V15a5 5 0 0 1-10 0zM7 6.5 6 3.5M17 6.5l1-3" />
        <circle cx="9.6" cy="10" r="2" />
        <circle cx="14.4" cy="10" r="2" />
        <path d="M11.3 12.6 12 14l.7-1.4zM10 17.5h4" />
      </>
    ),
  },
  "crystal-ball": {
    label: "Crystal ball",
    group: "Fantasy",
    d: (
      <>
        <circle cx="12" cy="10" r="6.5" />
        <path d="M7.5 17.5h9l1.5 3.5H6zM9.3 7.8a3.2 3.2 0 0 1 2.7-1.6" />
      </>
    ),
  },
  wheelchair: {
    label: "Wheelchair",
    group: "Spooky",
    d: (
      <>
        <circle cx="9.5" cy="16" r="4.5" />
        <path d="M7 3v8h7l2.5 6H20M7 7h5" />
      </>
    ),
  },
  "hospital-bed": {
    label: "Hospital bed",
    group: "Spooky",
    d: (
      <>
        <path d="M3 6v14M3 16h18v4M10 16v-6h8a3 3 0 0 1 3 3v3" />
        <circle cx="6.5" cy="12.5" r="1.7" />
      </>
    ),
  },
  pill: {
    label: "Pill",
    group: "Spooky",
    d: (
      <g transform="rotate(-45 12 12)">
        <rect x="4" y="8.5" width="16" height="7" rx="3.5" />
        <path d="M12 8.5v7" />
      </g>
    ),
  },
  dagger: {
    label: "Dagger",
    group: "Mystery & heist",
    d: (
      <>
        <path d="M12 2l2 3v9h-4V5zM7 14h10M12 14v4.5" />
        <circle cx="12" cy="20" r="1.4" />
      </>
    ),
  },
  "fleur-de-lis": {
    label: "Fleur-de-lis",
    group: "Mystery & heist",
    d: (
      <path d="M12 3c-2 2.5-2 5.5 0 8 2-2.5 2-5.5 0-8zM11 11c-1-3-5-4-6.5-1.5S6 14 9 13M13 11c1-3 5-4 6.5-1.5S18 14 15 13M8 13h8M12 13v5M10 18l2 3 2-3" />
    ),
  },
  "jester-hat": {
    label: "Jester hat",
    group: "Mystery & heist",
    d: (
      <>
        <path d="M4.5 16 3.5 7l4.5 4 4-7 4 7 4.5-4-1 9zM4.5 16h15v3h-15z" />
        <circle cx="3.5" cy="5.6" r="1.2" />
        <circle cx="12" cy="2.6" r="1.2" />
        <circle cx="20.5" cy="5.6" r="1.2" />
      </>
    ),
  },
  "pine-forest": {
    label: "Forest",
    group: "Spooky",
    d: <path d="M8 3 3 13h3l-2.5 4h9L10 13h3zM8 17v4M17 6l-4 7h2.5l-2 4h7l-2-4H21zM17 17v4" />,
  },
  lantern: {
    label: "Lantern",
    group: "Spooky",
    d: (
      <path d="M12 2v2M9 4h6l1 2H8zM8 6l1 12h6l1-12M9 18v2h6v-2M12 10c-1 1.2-1 2.5 0 3.5 1-1 1-2.3 0-3.5z" />
    ),
  },
  rabbit: {
    label: "Rabbit",
    group: "Fantasy",
    d: (
      <>
        <path d="M9.5 9C8.5 5 8.5 2.5 10 2.5S11.5 5 11.2 9M12.8 9c-.3-4 0-6.5 1.5-6.5S15.5 5 14.5 9" />
        <circle cx="12" cy="13.5" r="5" />
        <circle cx="10" cy="13" r="0.6" />
        <circle cx="14" cy="13" r="0.6" />
        <path d="M11.3 15.4h1.4l-.7.8z" />
      </>
    ),
  },
  "top-hat": {
    label: "Top hat",
    group: "Fantasy",
    d: <path d="M7 4h10v12H7zM3 16h18v2.5H3zM7 12.5h10" />,
  },
  "playing-card": {
    label: "Playing card",
    group: "Fantasy",
    d: (
      <>
        <rect x="5" y="3" width="14" height="18" />
        <path d="M12 15.5s-3.5-2.2-3.5-4.3A1.8 1.8 0 0 1 12 10a1.8 1.8 0 0 1 3.5 1.2c0 2.1-3.5 4.3-3.5 4.3zM7.5 5.5v2M16.5 16.5v2" />
      </>
    ),
  },
  "pocket-watch": {
    label: "Pocket watch",
    group: "Fantasy",
    d: (
      <>
        <circle cx="12" cy="14" r="7" />
        <path d="M12 7V5M10.5 3h3M12 14v-3.5M12 14l2.5 1.5" />
      </>
    ),
  },
  "palm-tree": {
    label: "Palm tree",
    group: "Adventure",
    d: (
      <path d="M12 21c0-4 .5-8 1.5-11M13.5 10C11 7 7 7 4 9M13.5 10c2-3 6-3.5 8-1.5M13.5 10c-1-3-4-5.5-7-5M13.5 10c1-3 4-5 7-4.5M7 21h10" />
    ),
  },
  tiki: {
    label: "Tiki mask",
    group: "Adventure",
    d: (
      <>
        <rect x="7" y="3" width="10" height="18" />
        <path d="M7 6.5h10M9 9.5h2M13 9.5h2M12 10v4M9.5 16h5v2.5h-5z" />
      </>
    ),
  },
  torch: {
    label: "Torch",
    group: "Adventure",
    d: <path d="M9 10h6l-1.5 3h-3zM12 13v8M12 2c2 2.5 3 4 3 5.5a3 3 0 0 1-6 0C9 6 10 4.5 12 2z" />,
  },
};

export const ROOM_ICON_GROUPS = [...new Set(Object.values(ROOM_ICONS).map((i) => i.group))];

export function isRoomIcon(key: unknown): key is string {
  return typeof key === "string" && Object.prototype.hasOwnProperty.call(ROOM_ICONS, key);
}

export function RoomIcon({ name, size = 24, className }: { name: string; size?: number; className?: string }) {
  const icon = ROOM_ICONS[name];
  if (!icon) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {icon.d}
    </svg>
  );
}
