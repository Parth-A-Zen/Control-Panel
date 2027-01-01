import type { Feature } from '../../feature.ts'
import { readCourses, type LmsData } from './rules.ts'

export const lms: Feature<LmsData> = {
  id: 'lms',
  data: {
    first: {},
    later: { courses: true },
    read: ({ courses }) => ({ courses: readCourses(courses) }),
    about: ({ courses }) => (courses?.length ? `${courses.length} ${courses.length === 1 ? 'course' : 'courses'}` : ''),
  },
}
