// The small drawings on the "How to drive" card. Each is the inside of a 48 by 48 SVG,
// drawn with five classes only (last-ride.css gives them their token colours):
//   ride__ico-line  an outline in bone
//   ride__ico-dim   an outline in bone-dim, for what is not the point
//   ride__ico-fill  a solid in ember, for the thing to press
//   ride__ico-fill-line  a line in ember, for a movement
//   ride__ico-text  a letter on a key cap
// Pure strings, written here and nowhere else, so nothing a person typed gets in.

import type { HowIcon } from './setup';

const PHONE = '<rect class="ride__ico-line" x="6" y="14" width="36" height="20" rx="4"/>';

function caps(left: string, right: string): string {
  return (
    '<rect class="ride__ico-line" x="3" y="13" width="19" height="22" rx="4"/>' +
    '<rect class="ride__ico-line" x="26" y="13" width="19" height="22" rx="4"/>' +
    left +
    right
  );
}

function letters(left: string, right: string): string {
  return caps(
    `<text class="ride__ico-text" x="12.5" y="29" text-anchor="middle">${left}</text>`,
    `<text class="ride__ico-text" x="35.5" y="29" text-anchor="middle">${right}</text>`,
  );
}

const ICONS: Readonly<Record<HowIcon, string>> = {
  // The same phone tipped over, with an arrow that swings both ways above it.
  tilt:
    '<rect class="ride__ico-line" x="8" y="18" width="32" height="18" rx="4" transform="rotate(-14 24 27)"/>' +
    '<path class="ride__ico-fill-line" d="M9 12C17 5 31 5 39 12M9 12l1-6M9 12l6 0M39 12l-1-6M39 12l-6 0"/>',
  // Brake on the left edge, Gas on the right: Gas is the lit one.
  thumbs:
    `${PHONE}<rect class="ride__ico-dim" x="10" y="18" width="9" height="12" rx="2"/>` +
    '<rect class="ride__ico-fill" x="29" y="18" width="9" height="12" rx="2"/>',
  // The left and right arrow keys.
  arrows: caps(
    '<path class="ride__ico-line" d="M17 24H8M11.5 20.5L8 24l3.5 3.5"/>',
    '<path class="ride__ico-line" d="M31 24h9M36.5 20.5L40 24l-3.5 3.5"/>',
  ),
  numbers: letters('1', '2'),
  // A phone with a shiver on each side.
  shake:
    '<rect class="ride__ico-line" x="14" y="11" width="20" height="26" rx="4" transform="rotate(10 24 24)"/>' +
    '<path class="ride__ico-fill-line" d="M7 15q-3 4.5 0 9t0 9M41 15q3 4.5 0 9t0 9"/>',
  'steer-keys': letters('A', 'D'),
  'pedal-keys': letters('W', 'S'),
  // The space bar, with the mark that is on it lit.
  space: '<rect class="ride__ico-line" x="4" y="15" width="40" height="18" rx="4"/><path class="ride__ico-fill-line" d="M14 27v-3M34 27v-3M14 27h20"/>',
};

/** The inside of the 48 by 48 SVG for an icon. */
export function howIcon(icon: HowIcon): string {
  return ICONS[icon];
}
