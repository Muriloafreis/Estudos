import {
  BookOpen,
  Brain,
  CheckCircle2,
  Clock,
  Flame,
  ShieldCheck,
  Target,
  Trophy,
} from 'lucide-react';
import { AchievementIconKey } from '../utils/gamification';

interface AchievementIconProps {
  iconKey: AchievementIconKey;
  className?: string;
}

export function AchievementIcon({ iconKey, className = 'h-5 w-5' }: AchievementIconProps) {
  switch (iconKey) {
    case 'flame':
      return <Flame className={className} />;
    case 'target':
      return <Target className={className} />;
    case 'clock':
      return <Clock className={className} />;
    case 'brain':
      return <Brain className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'shield':
      return <ShieldCheck className={className} />;
    case 'check':
      return <CheckCircle2 className={className} />;
    case 'trophy':
    default:
      return <Trophy className={className} />;
  }
}
