// Made-up content for the layout mockups.
export const TASKS = ['Finish the weather app forecast', 'Send the server quote', 'Log last week’s expenses', 'Update the portfolio page', 'Book the dentist']
export const SKILLS: [string, number][] = [['HTML and CSS', 5], ['JavaScript', 3], ['Databases', 2], ['React', 1]]
export const HABITS: [string, string][] = [['Run', '1101101'], ['Read', '1111011'], ['Sleep by 11', '0110010']]
export const EVENTS = [
  { from: 7, to: 7.75, title: 'Morning run', kind: 'Habit' },
  { from: 9, to: 10.5, title: 'Async and promises', kind: 'Lesson' },
  { from: 11, to: 12, title: 'Server quote call', kind: 'Meeting' },
  { from: 14, to: 16, title: 'Weather app forecast', kind: 'Project' },
  { from: 17, to: 17.75, title: 'Log expenses', kind: 'Money' },
  { from: 20, to: 21, title: 'Read Deep Work, chapter 4', kind: 'Library' },
]
export const at = (h: number) => `${((Math.floor(h) + 11) % 12) + 1}:${String(Math.round((h % 1) * 60)).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`

export const MODULES: Record<string, [string, string, string][]> = {
  Tasks: [[TASKS[0], 'Today', 'The forecast screen is the last part. Five days, with high and low temperatures.'], [TASKS[1], 'Today', 'Waiting on the backup storage answer from the 11 AM call.'], [TASKS[4], 'This week', 'Any afternoon except Thursday.']],
  Calendar: [['Server quote call', '11:00 AM', 'Until 12:00 PM, with two questions ready.'], ['Mock interview', 'Thursday', '5:00 PM, one hour.']],
  Meetings: [['Server quote call', 'Now', 'Ask about backup storage. Ask what happens if we outgrow the plan.'], ['Monthly review', '31 Dec', 'All three of us. Shared notes.']],
  Learning: [['JavaScript', 'Level 3', 'Ready to suggest level 4: one quiz at 85% and six finished lessons.'], ['React', 'Level 1', 'Next lesson: components and props.']],
  Knowledge: [['Promises, explained simply', 'Today', 'A promise is a receipt for a result you do not have yet.'], ['How our sync should work', 'Shared', 'Different fields merge. The latest change wins on the same field.']],
  Library: [['Deep Work', 'Page 96', 'Chapter 4 is planned for tonight.'], ['Learning React', 'Page 40', 'Linked to the React skill.']],
  Career: [['Front-end job by June', '4 of 10', 'Step 5: publish a fourth portfolio project.'], ['Application, Northwind', 'Waiting', 'Sent on 21 December. A reply is due this week.']],
  Portfolio: [['Weather app', 'Draft', 'Goes live when the forecast screen is finished.'], ['Recipe box', 'Live', 'Built with HTML, CSS and JavaScript.']],
  Finance: [['December budget', '₹11,600 left', '₹18,400 of ₹30,000 spent. Food is the largest part.'], ['Course fund', '₹6,000', '₹4,000 to go.']],
}
