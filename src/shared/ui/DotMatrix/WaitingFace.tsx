import { DotMatrix } from './DotMatrix';
import { waitingFace } from './patterns';

/** Готовая моргающая матричная мордочка; уменьшенное движение оставляет неподвижный рисунок. */
export function WaitingFace({ active = true }: { active?: boolean }) {
  return <DotMatrix pattern={waitingFace} grid={9} size={48} active={active} />;
}
