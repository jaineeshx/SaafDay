import { $, node } from './dom.js';

const DEFAULT_CHOICE = () => ({ alternate: false, state: 'none' });

function toggleState(choice, state) {
  choice.state = choice.state === state ? 'none' : state;
}

/** Declarative description of each card button; `apply` mutates the choice and returns the announcement. */
function controlsFor(action, choice, content) {
  const planned = choice.state === 'planned';
  const skipped = choice.state === 'skipped';
  return [
    {
      control: 'planned', label: planned ? 'Added to my day ✓' : 'Add to my day', pressed: planned,
      aria: `${planned ? 'Remove' : 'Add'} ${content.title}`,
      apply: () => { toggleState(choice, 'planned'); return `${content.title} ${choice.state === 'planned' ? 'added to' : 'removed from'} your day.`; }
    },
    {
      control: 'alternate', label: choice.alternate ? 'Original idea' : 'Try another idea', pressed: choice.alternate,
      aria: `${choice.alternate ? 'Show original idea for' : 'Try another idea for'} ${action.category.toLowerCase()}`,
      apply: () => { choice.alternate = !choice.alternate; choice.state = 'none'; return `Showing ${choice.alternate ? action.alternate.title : action.title}.`; }
    },
    {
      control: 'skip', label: skipped ? 'Undo skip' : 'Skip', pressed: skipped,
      aria: `${skipped ? 'Restore' : 'Skip'} ${content.title}`,
      apply: () => { toggleState(choice, 'skipped'); return `${content.title} ${choice.state === 'skipped' ? 'skipped' : 'restored'}.`; }
    }
  ];
}

function buildCard(plan, action, index, rerender) {
  const choice = plan.choices.get(action.id) || DEFAULT_CHOICE();
  const content = choice.alternate ? action.alternate : action;
  const card = node('article', undefined, `action-card panel${choice.state === 'skipped' ? ' action-skipped' : ''}`);
  card.dataset.actionId = action.id;

  const top = node('div', undefined, 'action-top');
  top.append(node('span', `0${index + 1} / ${action.category}`, 'eyebrow'), node('span', '↗', 'action-arrow'));

  const controls = node('div', undefined, 'action-controls');
  for (const { control, label, pressed, aria, apply } of controlsFor(action, choice, content)) {
    const button = node('button', label);
    button.type = 'button';
    button.dataset.control = control;
    button.setAttribute('aria-pressed', String(pressed));
    button.setAttribute('aria-label', aria);
    button.addEventListener('click', () => {
      const announcement = apply();
      plan.choices.set(action.id, choice);
      rerender({ id: action.id, control });
      $('choice-status').textContent = announcement;
    });
    controls.append(button);
  }

  card.append(top, node('h4', content.title), node('p', content.description),
    node('p', content.why, 'action-why'), node('span', action.tag, 'action-tag'), controls);
  return card;
}

/** Renders the plan's displayed actions, optionally restoring focus to a card control. */
export function renderActions(plan, focus) {
  const container = $('actions');
  const rerender = (nextFocus) => renderActions(plan, nextFocus);
  container.replaceChildren(...plan.displayed.map((action, index) => buildCard(plan, action, index, rerender)));
  if (focus) {
    const card = [...container.children].find((item) => item.dataset.actionId === focus.id);
    card?.querySelector(`[data-control="${focus.control}"]`)?.focus();
  }
}
