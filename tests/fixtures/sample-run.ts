import type { TeamRun } from '../../types'

/** A run in its fourth phase: three agents done, two engineers working. */
export const sampleRun: TeamRun = {
  startedAt: 0,
  phases: [
    { title: 'Product', roles: ['product-expert'] },
    { title: 'Architect', roles: ['solutions-architect'] },
    { title: 'CTO review', roles: ['cto'] },
    { title: 'Implement', roles: ['frontend-engineer', 'backend-engineer'] },
    { title: 'QA', roles: ['qa-engineer'] },
    { title: 'Sign-off', roles: ['cto'] },
  ],
  estimate: { total: 289_000, low: 173_000, high: 520_000 },
  agents: [
    {
      id: 'a1', role: 'product-expert', phase: 0, model: 'opus', status: 'completed',
      label: '', startedAt: 0, endedAt: 72_000, brief: 'Write the requirements.',
      report: 'Requirements: a settings page.', tokens: 18_000, samples: [0, 6_000, 18_000],
    },
    {
      id: 'a2', role: 'solutions-architect', phase: 1, model: 'sonnet', status: 'completed',
      label: '', startedAt: 72_000, endedAt: 232_000, brief: 'Design it.',
      report: 'Design: one table, two routes.', tokens: 41_000, samples: [0, 20_000, 41_000],
    },
    {
      id: 'a3', role: 'cto', phase: 2, model: 'opus', status: 'completed',
      label: '', startedAt: 232_000, endedAt: 280_000, brief: 'Review the design.',
      report: 'APPROVE', tokens: 12_000, samples: [0, 12_000],
    },
    {
      id: 'a4', role: 'frontend-engineer', phase: 3, model: 'sonnet', status: 'running',
      label: 'writing src/ui/Settings.tsx', startedAt: 280_000, brief: 'Build the UI.',
      tokens: 37_000, samples: [0, 10_000, 25_000, 37_000],
    },
    {
      id: 'a5', role: 'backend-engineer', phase: 3, model: 'kimi-k2', status: 'running',
      label: 'adding /api/settings', startedAt: 280_000, brief: 'Build the API.',
      tokens: 35_000, samples: [0, 8_000, 35_000],
    },
  ],
}
