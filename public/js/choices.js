/** @import { Action, ActionContent } from '../shared/types.js' */

/**
 * Per-card user choice. `alternate` swaps in the alternate idea; `state` marks it planned or skipped.
 * @typedef {{ alternate: boolean, state: 'none' | 'planned' | 'skipped' }} Choice
 * @typedef {'planned' | 'alternate' | 'skip'} Control
 */

/** @type {Readonly<Choice>} */
export const INITIAL_CHOICE = Object.freeze({ alternate: false, state: 'none' });

/**
 * @param {Action} action
 * @param {Choice} choice
 * @returns {ActionContent} The idea currently shown on the card.
 */
export function visibleContent(action, choice) {
  return choice.alternate ? action.alternate : action;
}

/**
 * Pure state transition for a card button press.
 * @param {Choice} choice
 * @param {Control} control
 * @returns {Choice}
 */
export function applyControl(choice, control) {
  switch (control) {
    case 'planned':
      return { ...choice, state: choice.state === 'planned' ? 'none' : 'planned' };
    case 'skip':
      return { ...choice, state: choice.state === 'skipped' ? 'none' : 'skipped' };
    case 'alternate':
      return { alternate: !choice.alternate, state: 'none' };
  }
}

/**
 * Screen-reader announcement after `control` produced `choice`.
 * @param {Action} action
 * @param {Choice} choice The new choice.
 * @param {Control} control
 */
export function announcement(action, choice, control) {
  const { title } = visibleContent(action, choice);
  switch (control) {
    case 'planned':
      return `${title} ${choice.state === 'planned' ? 'added to' : 'removed from'} your day.`;
    case 'skip':
      return `${title} ${choice.state === 'skipped' ? 'skipped' : 'restored'}.`;
    case 'alternate':
      return `Showing ${title}.`;
  }
}

/**
 * Toggle buttons for a card. Labels are constant and double as the accessible name (WCAG 2.5.3);
 * state is conveyed only by `aria-pressed`, per the ARIA toggle-button pattern.
 * @param {Choice} choice
 * @returns {{ control: Control, label: string, pressed: boolean }[]}
 */
export function cardControls(choice) {
  return [
    { control: 'planned', label: 'Add to my day', pressed: choice.state === 'planned' },
    { control: 'alternate', label: 'Try another idea', pressed: choice.alternate },
    { control: 'skip', label: 'Skip', pressed: choice.state === 'skipped' }
  ];
}
