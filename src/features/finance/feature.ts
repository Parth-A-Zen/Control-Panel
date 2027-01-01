import type { Feature } from '../../feature.ts'
import { isFinance, type FinanceData } from './rules.ts'

export const finance: Feature<FinanceData> = {
  id: 'finance',
  data: {
    first: {},
    later: { finance: true },
    read({ finance }) {
      if (!isFinance(finance ?? null)) throw new Error('The money is damaged')
      return { finance }
    },
    about: ({ finance }) => (finance ? `${finance.entries.length} in Finance` : ''),
  },
}
