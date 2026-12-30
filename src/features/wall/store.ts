import { dayKey } from '../../core/dates.ts'
import { lookAfter } from '../../storage/ownFiles.ts'
import { loadSaved } from '../../storage/stateStore.ts'
import { changed } from '../../storage/sync.ts'
import { picturesOf } from './rules.ts'

/** Has the pictures kept for as long as the wall needs them, in the folder too. From the start and on any page, as the wall is always loaded. */
void lookAfter({ folder: 'Achievements', names: () => picturesOf(loadSaved(), dayKey(new Date())) }).catch(() => {}) // nothing is saved yet, or storage is blocked
changed()
