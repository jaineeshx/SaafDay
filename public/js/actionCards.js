/** @import { Action, ActionId } from '../shared/types.js' */
/** @import { Choice, Control } from './choices.js' */
import { announcement, applyControl, cardControls, INITIAL_CHOICE, visibleContent } from './choices.js';
import { decorative, el, ui } from './elements.js';

/**
 * @typedef {object} CardPlan
 * @property {Action[]} displayed Actions in display order.
 * @property {Map<ActionId, Choice>} choices
 */

/**
 * @param {CardPlan} plan
 * @param {Action} action
 * @param {number} index
 * @returns {HTMLLIElement}
 */
function buildCard(plan, action, index) {
  const choice = plan.choices.get(action.id) ?? INITIAL_CHOICE;
  const content = visibleContent(action, choice);
  const card = el('li', undefined, 'action-card panel');
  card.classList.toggle('action-skipped', choice.state === 'skipped');
  card.dataset.actionId = action.id;

  const top = el('div', undefined, 'action-top');
  top.append(el('span', `0${index + 1} / ${action.category}`, 'eyebrow'), decorative('↗', 'action-arrow'));

  const titleId = `action-title-${action.id}`;
  const title = el('h4', content.title);
  title.id = titleId;

  const controls = el('div', undefined, 'action-controls');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-labelledby', titleId);
  for (const { control, label, pressed } of cardControls(choice)) {
    const button = el('button', label);
    button.type = 'button';
    button.dataset.control = control;
    button.setAttribute('aria-pressed', String(pressed));
    button.addEventListener('click', () => updateCard(plan, action, index, control));
    controls.append(button);
  }

  card.append(
    top,
    title,
    el('p', content.description),
    el('p', content.why, 'action-why'),
    el('span', action.tag, 'action-tag'),
    controls
  );
  return card;
}

/**
 * Applies a button press and re-renders only the affected card, keeping keyboard focus.
 * @param {CardPlan} plan
 * @param {Action} action
 * @param {number} index
 * @param {Control} control
 */
function updateCard(plan, action, index, control) {
  const next = applyControl(plan.choices.get(action.id) ?? INITIAL_CHOICE, control);
  plan.choices.set(action.id, next);
  const current = ui.actions.querySelector(`[data-action-id="${action.id}"]`);
  const replacement = buildCard(plan, action, index);
  current?.replaceWith(replacement);
  /** @type {HTMLButtonElement | null} */ (replacement.querySelector(`button[data-control="${control}"]`))?.focus();
  ui.choiceStatus.textContent = announcement(action, next, control);
}

/** @param {CardPlan} plan */
export function renderActions(plan) {
  ui.actions.replaceChildren(...plan.displayed.map((action, index) => buildCard(plan, action, index)));
}
