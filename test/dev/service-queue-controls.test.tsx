import { it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueueRowControls } from '../../src/pages/dev/ui/QueueRowControls';
const noop = () => {};
const view = (canMove: boolean, canWithdraw: boolean) =>
  renderToStaticMarkup(
    <QueueRowControls
      title="Проверка"
      canMove={canMove}
      canMoveUp={false}
      canMoveDown={true}
      canWithdraw={canWithdraw}
      onFirst={noop}
      onLast={noop}
      onUp={noop}
      onDown={noop}
      onWithdraw={noop}
      onDragStart={noop}
      onDragEnd={noop}
    />,
  );
it('порядок доступен без drag-and-drop: подписанные клавиатурные кнопки, границы и запреты', () => {
  const active = view(true, true);
  expect(active).toContain('draggable="true"');
  expect(active).toContain('aria-label="В начало: Проверка"');
  expect(active).toContain('aria-label="В конец: Проверка"');
  expect(active).toContain('aria-label="Выше: Проверка"');
  expect(active).toContain('aria-label="Ниже: Проверка"');
  expect(active).toContain('aria-label="Снять с очереди: Проверка"');
  expect(active.match(/disabled=""/g)).toHaveLength(2);
  const inactive = view(false, false);
  expect(inactive).toContain('draggable="false"');
  expect(inactive.match(/disabled=""/g)).toHaveLength(5);
});
