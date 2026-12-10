import type { ItemCategory } from '../types';

export const ASSET_IMAGES = {
  heroLibrary: '/src/assets/images/hero_campus_library_1796887366000.jpg',
  novaHeroCampus: '/src/assets/images/nova_hero_campus_1796902185602.jpg',
  novaCtaHorizon: '/src/assets/images/nova_cta_horizon_1796902183910.jpg',
  novaBelongingsStilllife: '/src/assets/images/nova_belongings_stilllife_1796902186755.jpg',
  blackLaptop: '/src/assets/images/item_black_laptop_1796887365134.jpg',
  leatherWallet: '/src/assets/images/item_leather_wallet_1796887368659.jpg',
  wirelessHeadphones: '/src/assets/images/item_wireless_headphones_1796887365868.jpg',
  studentKeys: '/src/assets/images/item_student_keys_1796887367716.jpg',
  waterBottle: '/src/assets/images/item_water_bottle_1796887367733.jpg',
};

export interface SampleSeedItem {
  id: string;
  type: 'lost' | 'found';
  title: string;
  category: ItemCategory;
  description: string;
  location: string;
  campusZone: string;
  eventDate: string;
  eventTime: string;
  imageUrl: string;
  aiSummary: string;
  aiTags: string[];
  verificationQuestions: string[];
  status: 'open' | 'matched';
  reporterName: string;
  hiddenIdentifyingMarks: string;
  expectedAnswersSummary: string;
}

export const SAMPLE_CAMPUS_REPORTS: SampleSeedItem[] = [
  {
    id: 'sample_found_laptop_01',
    type: 'found',
    title: 'Matte Black 14-inch Laptop',
    category: 'Electronics',
    description:
      'Found closed on a wooden study desk near the tall east windows on the 2nd floor of the Central Library. Turned in safely to the circulation security locker.',
    location: 'Central Library — 2nd Floor East Study Desk',
    campusZone: 'Central Library',
    eventDate: '2026-12-09',
    eventTime: '14:20',
    imageUrl: ASSET_IMAGES.blackLaptop,
    aiSummary:
      'Matte black 14-inch clamshell laptop photographed closed on an oak library table with subtle surface wear.',
    aiTags: ['laptop', 'matte black', '14-inch', 'library', 'electronics'],
    verificationQuestions: [
      'What brand is the laptop, and is there any distinctive sticker or mark on the underside or lid?',
      'Which accessory or adapter was left with or usually kept with this device?',
      'Roughly where in the Central Library were you sitting when you last used it?',
    ],
    status: 'matched',
    reporterName: 'Maya Patel (Library Desk)',
    hiddenIdentifyingMarks:
      'Matte black Dell 14-inch laptop. Faint diagonal scuff near bottom-right lid corner, "ACM Hackathon 2026" monochrome sticker on underside near left hinge, USB-C HDMI dongle in sleeve pocket.',
    expectedAnswersSummary:
      'Owner should mention Dell brand or matte black 14-inch laptop, ACM/hackathon sticker on underside or subtle lid scuff, and east window study desk.',
  },
  {
    id: 'sample_lost_laptop_06',
    type: 'lost',
    title: 'Black Dell 14-inch Laptop',
    category: 'Electronics',
    description:
      'Left my matte black 14-inch Dell laptop on a wooden study table near the east windows in the Central Library after a 1 PM study group. Has a hackathon sticker underneath.',
    location: 'Central Library — 2nd Floor Window Tables',
    campusZone: 'Central Library',
    eventDate: '2026-12-09',
    eventTime: '13:45',
    imageUrl: '',
    aiSummary:
      'Missing matte black 14-inch Dell laptop last seen in Central Library 2nd floor near east windows.',
    aiTags: ['laptop', 'dell', 'black', 'library', 'electronics'],
    verificationQuestions: [],
    status: 'matched',
    reporterName: 'Arjun Verma',
    hiddenIdentifyingMarks: '',
    expectedAnswersSummary: '',
  },
  {
    id: 'sample_found_wallet_02',
    type: 'found',
    title: 'Dark Navy Leather Bifold Wallet',
    category: 'Wallets & IDs',
    description:
      'Found resting on the granite bench along the main walkway of North Quad shortly after midday classes dismissed. Contains transit card and personal cards (details withheld for security).',
    location: 'North Quad — Main Walkway Granite Bench',
    campusZone: 'North Quad & Courtyard',
    eventDate: '2026-12-09',
    eventTime: '12:15',
    imageUrl: ASSET_IMAGES.leatherWallet,
    aiSummary:
      'Minimalist dark navy pebbled leather bifold wallet with contrast edge stitching found outdoors on a stone bench.',
    aiTags: ['wallet', 'dark navy', 'leather', 'bifold', 'north quad'],
    verificationQuestions: [
      'Are there any embossed initials or marks on the inside flap of the wallet?',
      'Which transit pass or loyalty card is tucked inside alongside your ID?',
      'Where along North Quad do you believe you sat down before noticing it missing?',
    ],
    status: 'open',
    reporterName: 'David Kim',
    hiddenIdentifyingMarks:
      'Dark navy leather bifold wallet containing a Northgate Transit student pass, a folded coffee punch card with 6 stamps, and initials "R.K." embossed subtly on the inside lower right flap.',
    expectedAnswersSummary:
      'Owner should identify embossed initials R.K., Northgate Transit pass, or stamped coffee card.',
  },
  {
    id: 'sample_found_headphones_03',
    type: 'found',
    title: 'Silver Over-Ear Wireless Headphones',
    category: 'Audio',
    description:
      'Left on the wooden lecture desk in Lecture Hall B following the 11 AM Systems Engineering seminar. Soft charcoal ear cushions, powered off.',
    location: 'Science & Engineering Hall — Lecture Hall B',
    campusZone: 'Science & Engineering Hall',
    eventDate: '2026-12-09',
    eventTime: '11:55',
    imageUrl: ASSET_IMAGES.wirelessHeadphones,
    aiSummary:
      'Silver and charcoal over-ear wireless noise-canceling headphones photographed on a wooden lecture desk.',
    aiTags: ['headphones', 'silver', 'wireless', 'audio', 'lecture hall'],
    verificationQuestions: [
      'What brand are these over-ear headphones?',
      'Is there any small identifying tape, scuff, or accessory associated with them?',
      'Which class or section of Lecture Hall B were you seated in?',
    ],
    status: 'open',
    reporterName: 'Elena Rostova',
    hiddenIdentifyingMarks:
      'Silver Sony over-ear wireless headphones. Tiny piece of blue painter tape wrapped near the right earcup hinge and a short braided 3.5mm audio cable tucked inside the carry pouch.',
    expectedAnswersSummary:
      'Owner should know it is Sony silver/charcoal over-ear and mention the small tape mark near hinge or braided audio cable.',
  },
  {
    id: 'sample_found_keys_04',
    type: 'found',
    title: 'Brass Keys & Black Fob on Blue Lanyard',
    category: 'Keys',
    description:
      'Set of keys with a black electronic access fob attached to a woven deep-blue fabric lanyard, left on a window table in the Student Union dining hall.',
    location: 'Student Union & Cafeteria — West Window Table',
    campusZone: 'Student Union & Cafeteria',
    eventDate: '2026-12-08',
    eventTime: '17:40',
    imageUrl: ASSET_IMAGES.studentKeys,
    aiSummary:
      'Silver split key ring holding two brass keys, a black electronic key fob, and a deep navy woven lanyard.',
    aiTags: ['keys', 'lanyard', 'blue', 'key fob', 'student union'],
    verificationQuestions: [
      'What brand name is printed on the black electronic key fob?',
      'How many metal keys are on the ring, and is there a stamped code or letter on them?',
      'What color and material is the lanyard attached to the key ring?',
    ],
    status: 'open',
    reporterName: 'Lucas Brooks',
    hiddenIdentifyingMarks:
      'Two brass keys stamped with "M 412" and a black Yale key fob clipped to a deep blue woven lanyard.',
    expectedAnswersSummary:
      'Owner should mention Yale black key fob, two brass keys stamped M or 412, and blue woven lanyard.',
  },
  {
    id: 'sample_found_bottle_05',
    type: 'found',
    title: 'Deep Navy Insulated Water Bottle',
    category: 'Water Bottles',
    description:
      'Matte dark-navy insulated stainless steel bottle with a black carry loop cap left on a bench in the Main Auditorium after the evening keynote.',
    location: 'Main Auditorium — Lower Balcony Bench',
    campusZone: 'Main Auditorium',
    eventDate: '2026-12-08',
    eventTime: '19:30',
    imageUrl: ASSET_IMAGES.waterBottle,
    aiSummary:
      'Matte deep-navy insulated stainless steel water bottle with black loop lid on a wooden auditorium seat.',
    aiTags: ['water bottle', 'navy', 'insulated', 'auditorium', 'stainless'],
    verificationQuestions: [
      'What brand is printed near the base of this water bottle?',
      'Is there a name or specific dent/mark on the underside of the bottle?',
      'Which event or row in the Main Auditorium were you attending?',
    ],
    status: 'open',
    reporterName: 'Nadia Hassan',
    hiddenIdentifyingMarks:
      'Deep navy Hydro Flask insulated bottle with a small dent along the bottom rim and the owner name "Maya" written in silver marker underneath the base.',
    expectedAnswersSummary:
      'Owner should identify Hydro Flask brand, dent near the base, or name Maya written underneath.',
  },
];
