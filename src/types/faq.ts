// ============================================================================
// Structured Data Model & Markdown Serializer for Interactive Quiz Lab
// ============================================================================

export type FaqQuestionType =
  | 'mcq'
  | 'msq'
  | 'tf'
  | 'ar'
  | 'fib'
  | 'qna'
  | 'case_study'
  | 'coding';

export type FaqDifficulty = 'easy' | 'medium' | 'hard';
export type FaqDifficultyMix = 'balanced' | 'foundation' | 'challenge';

export interface FaqTestCase {
  input: string;
  expectedOutput: string;
  explanation?: string;
}

export interface FaqCaseSubQuestion {
  id: string;
  prompt: string;
  answer: string;
}

export interface FaqOptimalSolution {
  language: string;
  code: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  explanation: string;
}

export interface FaqQuestionItem {
  id: string;
  type: FaqQuestionType;
  difficulty: FaqDifficulty;
  topic: string;
  prompt: string;
  // MCQ, MSQ, A&R options
  options?: string[];
  // MCQ, A&R single zero-based answer index
  correctIndex?: number;
  // MSQ multi zero-based answer indices
  correctIndices?: number[];
  // T/F answer
  correctBoolean?: boolean;
  // A&R assertion & reason statements
  assertion?: string;
  reason?: string;
  // Fill in the Blank expected answers (one per ___ slot) & acceptable variants
  blankAnswers?: string[];
  acceptableAnswers?: string[][];
  // Shared grounded explanation / answer
  explanation?: string;
  // QnA model answer & key takeaways
  answer?: string;
  keyPoints?: string[];
  // Case Study scenario passage & structured sub-questions
  casePassage?: string;
  subQuestions?: FaqCaseSubQuestion[];
  // Coding challenge fields
  codingTitle?: string;
  codingLanguage?: string;
  inputFormat?: string;
  outputFormat?: string;
  operations?: string[];
  constraints?: string[];
  sampleTestCases?: FaqTestCase[];
  hiddenTestCases?: FaqTestCase[];
  starterCode?: string;
  optimalSolution?: FaqOptimalSolution;
  sourceRef?: string;
}

export interface SourceFaqConfig {
  types: FaqQuestionType[];
  count: number;
  difficultyMix: FaqDifficultyMix;
  codingLanguage: string;
}

export interface SourceFaqSession {
  id: string;
  title: string;
  createdAt: number;
  sourceCount: number;
  sourceNames: string[];
  modelUsed?: string;
  config: SourceFaqConfig;
  questions: FaqQuestionItem[];
}

export const FAQ_TYPE_META: Record<
  FaqQuestionType,
  {
    id: FaqQuestionType;
    shortLabel: string;
    label: string;
    description: string;
  }
> = {
  mcq: {
    id: 'mcq',
    shortLabel: 'MCQ',
    label: 'Multiple Choice',
    description: 'Single best option from curated choices',
  },
  msq: {
    id: 'msq',
    shortLabel: 'MSQ',
    label: 'Multi-Select',
    description: 'One or more correct options per prompt',
  },
  tf: {
    id: 'tf',
    shortLabel: 'T / F',
    label: 'True or False',
    description: 'Fast conceptual verification statements',
  },
  ar: {
    id: 'ar',
    shortLabel: 'A & R',
    label: 'Assertion & Reason',
    description: 'Evaluate truth and causal relationship',
  },
  fib: {
    id: 'fib',
    shortLabel: 'Fill Blank',
    label: 'Fill in the Blank',
    description: 'Recall exact terms to complete statements',
  },
  qna: {
    id: 'qna',
    shortLabel: 'QnA',
    label: 'Question & Answer',
    description: 'Broad & deep concept prompts with reveal',
  },
  case_study: {
    id: 'case_study',
    shortLabel: 'Case Study',
    label: 'Case Study',
    description: 'Applied multi-part scenarios across sources',
  },
  coding: {
    id: 'coding',
    shortLabel: 'Coding',
    label: 'Coding Challenge',
    description: 'Problem spec, open IDE & 12 hidden tests',
  },
};

export function serializeFaqSessionToMarkdown(session: SourceFaqSession): string {
  const lines: string[] = [];
  lines.push(`# ${session.title}`);
  lines.push('');
  lines.push(
    `Generated from ${session.sourceCount} active source${session.sourceCount === 1 ? '' : 's'} · ${session.questions.length} questions`
  );
  lines.push('');

  session.questions.forEach((q, idx) => {
    const typeLabel = FAQ_TYPE_META[q.type]?.label || q.type.toUpperCase();
    const diffLabel = q.difficulty.charAt(0).toUpperCase() + q.difficulty.slice(1);
    lines.push(`## Q${idx + 1}. ${q.codingTitle || q.topic} (${typeLabel} · ${diffLabel})`);
    lines.push('');

    if (q.type === 'ar') {
      if (q.assertion) lines.push(`**Assertion (A):** ${q.assertion}`);
      if (q.reason) lines.push(`**Reason (R):** ${q.reason}`);
      lines.push('');
    } else if (q.type === 'case_study') {
      if (q.casePassage) {
        lines.push(`> ${q.casePassage.replace(/\n/g, '\n> ')}`);
        lines.push('');
      }
      if (q.prompt) {
        lines.push(q.prompt);
        lines.push('');
      }
      q.subQuestions?.forEach((sq, sIdx) => {
        lines.push(`**Part ${sIdx + 1}:** ${sq.prompt}`);
        lines.push('');
        lines.push(`*Answer:* ${sq.answer}`);
        lines.push('');
      });
    } else {
      lines.push(q.prompt);
      lines.push('');
    }

    if ((q.type === 'mcq' || q.type === 'msq' || q.type === 'ar') && q.options?.length) {
      q.options.forEach((opt, oIdx) => {
        const letter = String.fromCharCode(65 + oIdx);
        lines.push(`- **${letter}.** ${opt}`);
      });
      lines.push('');
      if (q.type === 'msq' && q.correctIndices?.length) {
        const letters = q.correctIndices.map((i) => String.fromCharCode(65 + i)).join(', ');
        lines.push(`**Correct Options:** ${letters}`);
      } else if (typeof q.correctIndex === 'number') {
        lines.push(`**Correct Option:** ${String.fromCharCode(65 + q.correctIndex)}`);
      }
      lines.push('');
    }

    if (q.type === 'tf' && typeof q.correctBoolean === 'boolean') {
      lines.push(`**Answer:** ${q.correctBoolean ? 'True' : 'False'}`);
      lines.push('');
    }

    if (q.type === 'fib' && q.blankAnswers?.length) {
      lines.push(
        `**Blank${q.blankAnswers.length > 1 ? 's' : ''}:** ${q.blankAnswers
          .map((ans, bIdx) => (q.blankAnswers!.length > 1 ? `(${bIdx + 1}) ${ans}` : ans))
          .join(' · ')}`
      );
      lines.push('');
    }

    if (q.type === 'qna' && q.answer) {
      lines.push(`**Answer:**\n\n${q.answer}`);
      lines.push('');
      if (q.keyPoints?.length) {
        lines.push('**Key Points:**');
        q.keyPoints.forEach((kp) => lines.push(`- ${kp}`));
        lines.push('');
      }
    }

    if (q.type === 'coding') {
      if (q.operations?.length) {
        lines.push('**Operations to Perform:**');
        q.operations.forEach((op) => lines.push(`- ${op}`));
        lines.push('');
      }
      if (q.inputFormat) lines.push(`**Input Format:** ${q.inputFormat}\n`);
      if (q.outputFormat) lines.push(`**Output Format:** ${q.outputFormat}\n`);
      if (q.sampleTestCases?.length) {
        lines.push('**Sample Test Cases:**');
        q.sampleTestCases.forEach((tc, tIdx) => {
          lines.push(`- Sample ${tIdx + 1}: Input \`${tc.input.replace(/\n/g, ' / ')}\` → Output \`${tc.expectedOutput.replace(/\n/g, ' / ')}\``);
        });
        lines.push('');
      }
      if (q.optimalSolution?.code) {
        lines.push(`**Optimal Solution (${q.optimalSolution.language || q.codingLanguage || 'python'}):**`);
        lines.push('');
        lines.push(`\`\`\`${q.optimalSolution.language || q.codingLanguage || 'python'}`);
        lines.push(q.optimalSolution.code);
        lines.push('```');
        lines.push('');
        if (q.optimalSolution.explanation) {
          lines.push(q.optimalSolution.explanation);
          lines.push('');
        }
      }
    }

    if (q.explanation) {
      lines.push(`**Explanation:** ${q.explanation}`);
      lines.push('');
    }
  });

  return lines.join('\n');
}
