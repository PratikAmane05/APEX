import { getLegendClient } from '../../lib/legend-client.js';

export interface AssignmentResult {
  taskId: string;
  anchorId: string;
  title: string;
  output: string | null;
  priority: number;
  status: string;
  dependsOn?: string[] | null;
}

export async function mergeResults(
  userInput: string,
  assignments: AssignmentResult[],
  strategy: string,
): Promise<string> {
  const successful = assignments.filter((a) => a.status === 'done' && a.output);
  if (successful.length === 0) return 'All anchor tasks failed — no output to merge.';

  switch (strategy) {
    case 'synthesis': {
      const { client, model } = getLegendClient();
      const anchorOutputs = successful
        .map((a) => `### ${a.title}\n${a.output}`)
        .join('\n\n');
      const response = await client.chat.completions.create({
        model,
        max_tokens: 4096,
        messages: [
          { role: 'system', content: 'You are merging the following anchor outputs into one coherent, unified response for the user. Synthesize all outputs — do not just concatenate them.' },
          { role: 'user', content: `Original request: ${userInput}\n\nAnchor outputs:\n${anchorOutputs}` },
        ],
      });
      const raw = response.choices[0]?.message?.content ?? '';
      return raw.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    }

    case 'concat': {
      return successful
        .sort((a, b) => a.priority - b.priority)
        .map((a) => `## ${a.title}\n\n${a.output}`)
        .join('\n\n---\n\n');
    }

    case 'vote': {
      if (successful.length === 1) return successful[0].output!;
      const { client, model } = getLegendClient();
      const options = successful
        .map((a, i) => `--- Option ${i + 1} (${a.title}) ---\n${a.output!.slice(0, 3000)}`)
        .join('\n\n');
      const voteResponse = await client.chat.completions.create({
        model,
        max_tokens: 4096,
        messages: [
          { role: 'system', content: 'You are a judge reviewing multiple agent outputs for the same task. Pick the single best one and reproduce it verbatim — do not summarize, paraphrase, or modify it in any way.' },
          { role: 'user', content: `Original request: ${userInput}\n\nCandidate outputs:\n\n${options}\n\nReturn ONLY the full text of the best option, exactly as written.` },
        ],
      });
      const voted = (voteResponse.choices[0]?.message?.content ?? '')
        .replace(/<think>[\s\S]*?<\/think>/g, '')
        .trim();
      return voted || successful[0].output!;
    }

    case 'cascade': {
      const sinks = successful.filter(
        (a) => !successful.some((other) => (other.dependsOn ?? []).includes(a.taskId)),
      );
      return (sinks.at(-1) ?? successful.at(-1))!.output!;
    }

    case 'first_valid':
      return successful[0].output!;

    default:
      return successful.map((a) => a.output).join('\n\n');
  }
}
