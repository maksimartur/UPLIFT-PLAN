// The three plans from the Members screen.

export type PlanId = 'solo' | 'buddies' | 'founders';

export type Plan = {
  id: PlanId;
  name: string;
  price: string;
  period: string;
  discount: string;
  drivers: number;
  perks: string[];
  featured: boolean;
};

export const PLANS: Record<PlanId, Plan> = {
  solo: {
    id: 'solo',
    name: 'Solo',
    price: '$100',
    period: '/yr',
    discount: '10% off',
    drivers: 1,
    perks: ['10% off track time', '1 driver', "Members' garage unlocked"],
    featured: false,
  },
  buddies: {
    id: 'buddies',
    name: 'Buddies',
    price: '$200',
    period: '/yr',
    discount: '15% off',
    drivers: 3,
    perks: ['15% off track time', 'Up to 3 drivers', 'A driver card for each'],
    featured: false,
  },
  founders: {
    id: 'founders',
    name: 'Founders',
    price: '$1000',
    period: '/yr',
    discount: '25% off',
    drivers: 1,
    perks: ['25% off track time', 'Every car, founders drops too', 'First look at new cars'],
    featured: true,
  },
};

// Everything in [brackets] is a placeholder. Swap in a real member's
// details through the composition props (Studio, or --props on render).
export type Member = {
  name: string;
  car: string;
  raceNumber: string;
  memberNumber: string;
  memberSince: string;
  validThru: string;
  // Buddies only: which of the 3 driver cards this is.
  driverSlot: string;
};

export const PLACEHOLDER_MEMBER: Member = {
  name: '[Member name]',
  car: '[Member car]',
  raceNumber: '[00]',
  memberNumber: '[0000-0000]',
  memberSince: '[MM/YY]',
  validThru: '[MM/YY]',
  driverSlot: '[1]',
};

export type CardProps = {
  plan: PlanId;
  member: Member;
  showPrice: boolean;
};
