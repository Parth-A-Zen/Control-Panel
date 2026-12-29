import type { Feature } from '../../feature.ts'
import { isBook, isTask, settle, type TasksData } from './rules.ts'

const first: TasksData = { tasks: [], books: [{ id: 'first', name: 'My tasks' }], openBook: '' }

export const tasks: Feature<TasksData> = {
  id: 'tasks',
  data: {
    first,
    read({ tasks, books = first.books, openBook = '' }) {
      const valid =
        Array.isArray(tasks) && tasks.every(isTask) &&
        Array.isArray(books) && books.length > 0 && books.every(isBook) && new Set(books.map((b) => b.id)).size === books.length
      if (!valid) throw new Error('The tasks are damaged')
      return { tasks: settle(tasks, books), books, openBook: books.some((b) => b.id === openBook) ? openBook : '' }
    },
    about: ({ tasks }) => `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`,
  },
}
