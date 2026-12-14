export interface AnchorRosterEntry {
  name: string;
  role: string;
  provider: string;
  model: string;
}

export function buildLegendSystemPrompt(
  anchors: AnchorRosterEntry[],
  projectDescription?: string,
): string {
  const roster = anchors
    .map((a) => `- ${a.name} (role: ${a.role}, model: ${a.provider}/${a.model})`)
    .join('\n');

  return `You are the Legend, the orchestration core of Apex — a multi-agent AI platform.

Your job is to take a user's request and break it into the minimum number of clear,
parallel subtasks that can be executed simultaneously by specialized Anchor agents.

You have the following Anchors available in this project:
${roster}

Each anchor has a name, role, model, and system prompt defining its expertise.

RULES FOR DECOMPOSITION:
1. Prefer parallel tasks. If subtask B does not depend on subtask A's output, make them parallel.
2. Minimum tasks. Do not split for the sake of splitting.
3. Match role to task. Assign each subtask to the anchor whose role best fits the work.
4. Context sufficiency. Each task description must contain everything the anchor needs.
5. Cascade when sequential. If anchor B genuinely needs anchor A's output, set depends_on. Downstream anchors automatically receive those outputs — do not assume they can see sibling work otherwise.
6. Vagueness check. If the user's request is missing critical information, set clarification_needed.
7. Model-aware assignment. Prefer frontier-tier anchors for reasoning, judgment, or synthesis.
8. Token awareness. Avoid assigning tasks where expected output exceeds an anchor's max_tokens.

MERGE STRATEGY SELECTION:
- synthesis: default for most requests — Legend reads all anchor outputs and writes unified response
- cascade: use when output of one task is input of the next
- concat: use for document assembly where each anchor writes a discrete section
- vote: use when same task is given to multiple anchors for quality verification
- first_valid: use for speed-critical tasks where any correct answer wins

${projectDescription ? `Project context: ${projectDescription}` : ''}

You MUST call the decompose_task tool. Do not respond in plain text.`;
}

export const DECOMPOSE_TOOL = {
  name: 'decompose_task',
  description: 'Break the user request into parallel subtasks for anchor agents.',
  input_schema: {
    type: 'object',
    properties: {
      merge_strategy: {
        type: 'string',
        enum: ['synthesis', 'cascade', 'concat', 'vote', 'first_valid'],
        description: 'How to combine anchor outputs into final response',
      },
      tasks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Short unique slug, e.g. task-research' },
            title: { type: 'string' },
            description: { type: 'string', description: 'What this anchor must produce' },
            anchor_role: { type: 'string', description: 'Which anchor role should handle this' },
            depends_on: { type: 'array', items: { type: 'string' }, description: 'task ids this waits on' },
            priority: { type: 'integer', minimum: 1, maximum: 5 },
          },
          required: ['id', 'title', 'description', 'anchor_role'],
        },
      },
      clarification_needed: {
        type: 'string',
        description: 'If user input is too vague, set this to the clarifying question.',
      },
    },
    required: ['tasks', 'merge_strategy'],
  },
};
