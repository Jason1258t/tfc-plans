import { DotMatrix } from './DotMatrix';

/** Готовая моргающая матричная мордочка; уменьшенное движение оставляет неподвижный рисунок. */
export function WaitingFace({ active = true }: { active?: boolean }) {
  return <DotMatrix active={active} pattern="eyes" grid={9} size={48} />;
}
