import React from 'react';
import { Composition, Folder, Still } from 'remotion';
import './load-fonts';
import { AllPlans } from './AllPlans';
import { AllPlansHorizontal } from './AllPlansHorizontal';
import { CardStill, CardStillHorizontal } from './CardStill';
import { MembershipCard } from './MembershipCard';
import { MembershipCardHorizontal } from './MembershipCardHorizontal';
import { PLACEHOLDER_MEMBER, type CardProps, type PlanId } from './plans';

const FPS = 30;
const DURATION = 180; // 6 seconds

const plans: Array<{ id: string; plan: PlanId }> = [
  { id: 'Solo', plan: 'solo' },
  { id: 'Buddies', plan: 'buddies' },
  { id: 'Founders', plan: 'founders' },
];

const props = (plan: PlanId, showPrice: boolean): CardProps => ({ plan, member: PLACEHOLDER_MEMBER, showPrice });

export const RemotionRoot: React.FC = () => (
  <>
    {/* Portrait cards in tall 1080 x 1920 phone videos (stories, reels, a phone screen) */}
    {plans.map(({ id, plan }) => (
      <Composition
        key={id}
        id={id}
        component={MembershipCard}
        durationInFrames={DURATION}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={props(plan, true)}
      />
    ))}
    <Composition
      id="AllPlans"
      component={AllPlans}
      durationInFrames={DURATION}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ member: PLACEHOLDER_MEMBER }}
    />
    {plans.map(({ id, plan }) => (
      <Still key={`${id}-Card`} id={`${id}-Card`} component={CardStill} width={640} height={968} defaultProps={props(plan, false)} />
    ))}

    {/* The first, horizontal version */}
    <Folder name="Horizontal">
      {plans.map(({ id, plan }) => (
        <Composition
          key={id}
          id={`${id}-Horizontal`}
          component={MembershipCardHorizontal}
          durationInFrames={DURATION}
          fps={FPS}
          width={1080}
          height={1080}
          defaultProps={props(plan, true)}
        />
      ))}
      <Composition
        id="AllPlans-Horizontal"
        component={AllPlansHorizontal}
        durationInFrames={DURATION}
        fps={FPS}
        width={1920}
        height={1080}
        defaultProps={{ member: PLACEHOLDER_MEMBER }}
      />
      {plans.map(({ id, plan }) => (
        <Still
          key={`${id}-Card-Horizontal`}
          id={`${id}-Card-Horizontal`}
          component={CardStillHorizontal}
          width={920}
          height={610}
          defaultProps={props(plan, false)}
        />
      ))}
    </Folder>
  </>
);
