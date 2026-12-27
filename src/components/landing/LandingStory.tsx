'use client';

import { FC, useState } from 'react';
import { CertificateMake } from './CertificateMake';
import { ClassReading } from './ClassReading';
import { ClosingCall } from './ClosingCall';
import { DotCanvas } from './dots/DotCanvas';
import { ExamFacts } from './ExamFacts';
import { ExamPlay } from './ExamPlay';
import { HeroStory } from './HeroStory';
import { Questions } from './Questions';
import { TokenPrice } from './TokenPrice';

export const LandingStory: FC = () => {
  const [answers, setAnswers] = useState<boolean[]>([]);
  return (
    <>
      <DotCanvas intro />
      <HeroStory />
      <ExamPlay answers={answers} setAnswers={setAnswers} />
      <CertificateMake answers={answers} />
      <ExamFacts />
      <ClassReading />
      <TokenPrice />
      <Questions />
      <ClosingCall />
    </>
  );
};
