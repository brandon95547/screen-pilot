import { otherFunctions } from './grid-actions.js';

// What is Gemini's own: its computer use tool, its safety checks, and the shape of its calls and answers.

export const tools = [
  {
    type: 'computer_use',
    environment: 'browser',
    enable_prompt_injection_detection: true,
    // The user's request is the go-ahead (docs/adr/0004). Gemini may still ask now and then.
    disabled_safety_policies: [
      'financial_transactions',
      'sensitive_data_modification',
      'communication_tool',
      'account_creation',
      'data_modification',
      'user_consent_management',
      'legal_terms_and_agreements',
    ],
    // Ones the extension has no use for.
    excluded_predefined_functions: ['middle_click', 'mouse_down', 'mouse_up', 'key_down', 'key_up'],
  },
  ...otherFunctions.map((own) => ({ type: 'function', ...own })),
];

const confirmationFor = ({ safety_decision: decision } = {}) =>
  decision?.decision === 'require_confirmation' ? decision.explanation || 'This step needs your OK.' : undefined;

export const toCall = ({ id, name, arguments: input }) => ({
  id,
  name,
  arguments: input,
  note: input?.intent,
  confirm: confirmationFor(input),
});

export function toFunctionResult(call, answer) {
  // When a step went ahead, the user said yes.
  const consent = call.confirm && !answer.error && { safety_acknowledgement: true };
  return {
    type: 'function_result',
    name: call.name,
    call_id: call.id,
    ...(answer.error && { is_error: true }),
    result: [{ type: 'text', text: JSON.stringify({ ...answer, ...consent }) }],
  };
}
