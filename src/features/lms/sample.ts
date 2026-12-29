import type { Course, Progress } from './rules.ts'

/** SAMPLE DATA, to design with. Nothing here is saved. Real courses and progress replace this file later. */
export const COURSES: Course[] = [
  {
    id: 'web', title: 'Web pages from scratch', skill: 'HTML and CSS', icon: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14',
    sections: [
      { title: 'The page', lessons: [
        { id: 'what', title: 'What a page is made of', minutes: 6, video: true, text: ['A page is a text file. The browser reads it from top to bottom and draws what it finds.', 'HTML says what each part is. CSS says how it looks. Keeping the two apart is what makes a page easy to change.'] },
        { id: 'text', title: 'Headings and text', minutes: 5, text: ['Headings give a page its outline. Use one main heading, then a level below it for each part.', 'Pick a heading for its place in the outline, never for its size. The size can be changed later.'] },
        { id: 'links', title: 'Links and pictures', minutes: 7, text: ['A link should say where it goes. “Read the opening hours” works on its own; “click here” does not.', 'Every picture that carries meaning needs a short description, for anyone who cannot see it.'] },
      ] },
      { title: 'The look', lessons: [
        { id: 'colour', title: 'Colour and type', minutes: 8, text: ['Start with one typeface, two sizes and three colours. Most pages need little more.', 'Check that the text stands out clearly from what is behind it, in daylight as well as at night.'] },
        { id: 'boxes', title: 'Everything is a box', minutes: 9, video: true, link: { name: 'The box model', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics/Box_model' }, text: [
          'Every part of a page is a rectangle, even when it looks round. Once you can see the boxes, most layout puzzles become simple.',
          'A box has four layers. In the middle is the content. Around it is the padding, which is space inside the box. Then comes the border, and outside that the margin, which keeps other boxes away.',
          'Padding belongs to the box, so the background colour fills it. Margin does not, so it is always see-through. When you want more room, ask which side of the edge it should be on.',
          'By default, the width you set is only the content, and the padding is added on top. Setting box-sizing to border-box makes the width mean the whole box, which is nearly always what you want.',
          'Try it: give every box on a page a thin outline, and look at where the space really comes from.',
        ] },
        { id: 'space', title: 'Using empty space', minutes: 6, text: ['Things that are close together look related. Things far apart look separate. Space does this without a single line or border.', 'Choose a few sizes of gap and use only those. The page will look calmer straight away.'] },
      ] },
      { title: 'The layout', lessons: [
        { id: 'rows', title: 'Rows with flexbox', minutes: 10, video: true, text: ['Flexbox lines things up in one direction, and shares out the space that is left.', 'Use it for a row of buttons, a header, or anything that should sit side by side.'] },
        { id: 'grid', title: 'Grids', minutes: 12, text: ['A grid works in both directions at once. You draw the columns, and the parts fall into place.', 'Let the grid decide how many columns fit, and it will suit any screen.'] },
        { id: 'small', title: 'Small screens', minutes: 8, text: ['Begin with the narrowest screen. It forces you to decide what matters most.', 'Add columns as the room grows, not the other way around.'] },
        { id: 'own', title: 'Build your own page', minutes: 30, text: ['Make one page about something you care about. Keep it to a heading, a picture and three short parts.', 'Show it to someone, and watch where they look first.'] },
      ] },
    ],
  },
  {
    id: 'memory', title: 'Remember what you learn', skill: 'Memory', icon: 'M12 5.500v13M12 6a3 3 0 00-5.700-1A3 3 0 004 9.500a3.500 3.500 0 000 5A3.200 3.200 0 007 19a3 3 0 005-1M12 6a3 3 0 015.700-1A3 3 0 0120 9.500a3.500 3.500 0 010 5A3.200 3.200 0 0117 19a3 3 0 01-5-1',
    sections: [
      { title: 'Why we forget', lessons: [
        { id: 'curve', title: 'The forgetting curve', minutes: 7, video: true, text: ['Most of what we hear fades within days. The fall is steep at first, then slows.', 'Each time you bring something back to mind, it fades more slowly than before.'] },
        { id: 'recall', title: 'Recall beats rereading', minutes: 6, text: ['Reading a page again feels like learning, because it looks familiar. Familiar is not the same as known.', 'Close the book and say what was in it. The effort is the part that works.'] },
      ] },
      { title: 'Making it stick', lessons: [
        { id: 'spacing', title: 'Spread it out', minutes: 6, text: ['Four short sessions on four days beat one long one, for the same total time.', 'Wait until it has just begun to slip, then bring it back.'] },
        { id: 'places', title: 'A palace of places', minutes: 11, text: ['Picture a walk through a place you know well. Leave one thing to remember at each stop.', 'Strange, large and funny pictures last the longest.'] },
        { id: 'sleep', title: 'Sleep on it', minutes: 5, text: ['Sleep is when the day is sorted and stored. A short review before bed goes a long way.', 'Losing sleep to study more usually costs more than it gives.'] },
      ] },
    ],
  },
  {
    id: 'speaking', title: 'Speak so people listen', skill: 'Speaking', icon: 'M12 3.500a3 3 0 013 3V11a3 3 0 01-6 0V6.500a3 3 0 013-3zM5.500 11a6.500 6.500 0 0013 0M12 17.500V21M8.500 21h7',
    sections: [
      { title: 'Before', lessons: [
        { id: 'point', title: 'One clear point', minutes: 5, text: ['Finish this sentence first: “When I sit down, they should remember that…”', 'Everything that does not serve it can go.'] },
        { id: 'open', title: 'A strong start', minutes: 6, text: ['Begin with a story, a question or a surprise. Thanks and introductions can wait.', 'Learn the first two sentences by heart. The rest will follow.'] },
      ] },
      { title: 'During', lessons: [
        { id: 'pause', title: 'The power of a pause', minutes: 4, video: true, text: ['A pause feels long to you and natural to everyone else.', 'Stop before what matters, and again just after it.'] },
        { id: 'nerves', title: 'Working with nerves', minutes: 7, text: ['Nerves and excitement feel the same in the body. Tell yourself it is the second one.', 'Breathe out for longer than you breathe in.'] },
      ] },
    ],
  },
  {
    id: 'investing', title: 'Money that grows', skill: 'Investing', icon: 'M4 19h16M6 15l4-5 4 3 5.500-7.500M15 5h5v5',
    sections: [
      { title: 'First things', lessons: [
        { id: 'why', title: 'Why time matters most', minutes: 8, video: true, text: ['Growth builds on earlier growth, so the early years count for more than they seem to.', 'Starting small now usually beats starting big later.'] },
        { id: 'cushion', title: 'A cushion first', minutes: 5, text: ['Keep a few months of costs somewhere safe before you invest anything.', 'It means you never have to sell at a bad moment.'] },
      ] },
      { title: 'How it works', lessons: [
        { id: 'risk', title: 'Risk and reward', minutes: 9, text: ['Anything that may grow faster may also fall further. No one can offer the first without the second.', 'The right amount of risk is the one that lets you sleep.'] },
        { id: 'spread', title: 'Do not pick just one', minutes: 7, text: ['Spreading money over many companies means that no single one can sink you.', 'A broad fund does this in one step.'] },
        { id: 'costs', title: 'Small costs, big effect', minutes: 6, text: ['A yearly fee of one percent sounds tiny. Over thirty years it can take a quarter of the result.', 'Look for the total cost, and compare.'] },
      ] },
    ],
  },
]

export const PROGRESS: Progress = {
  done: ['web/what', 'web/text', 'web/links', 'web/colour', 'memory/curve', 'speaking/point', 'speaking/open', 'speaking/pause', 'speaking/nerves'],
  recent: ['web/boxes', 'memory/curve', 'speaking/nerves'],
}
