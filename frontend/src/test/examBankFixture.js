// A small question bank in the shape of GET /api/recruiters/question-bank, for tests.

const TOPICS = [
  { topic: 'Quantitative Aptitude', prefix: 'QA', total: 12, hard: 8, subtopics: ['Percentages', 'Time & Work'] },
  { topic: 'Logical Reasoning', prefix: 'LR', total: 8, hard: 5, subtopics: ['Series', 'Seating'] },
  { topic: 'Verbal Ability', prefix: 'VA', total: 6, hard: 4, subtopics: ['Grammar'] },
  { topic: 'Coding & Technical', prefix: 'CT', total: 10, hard: 7, subtopics: ['Output prediction', 'Complexity'] },
]

export function bankQuestion(id, topic, difficulty, over = {}) {
  return {
    id, topic, subtopic: 'General', difficulty, kind: 'SINGLE', marks: 2, prompt: `${topic} question ${id}`,
    options: [{ label: 'Right answer', correct: true }, { label: 'Wrong answer', correct: false }, { label: 'Another wrong answer', correct: false }],
    explanation: `Because of ${id}`, ...over,
  }
}

export function makeBank() {
  const questions = []
  for (const t of TOPICS) {
    for (let i = 1; i <= t.total; i++) {
      const id = `${t.prefix}-${String(i).padStart(3, '0')}`
      questions.push(bankQuestion(id, t.topic, i <= t.hard ? 'HARD' : 'MEDIUM', {
        subtopic: t.subtopics[i % t.subtopics.length], prompt: `${t.topic} question ${i}`,
      }))
    }
  }
  const byId = (id) => questions.find((q) => q.id === id)
  Object.assign(byId('QA-002'), { kind: 'MULTIPLE', options: [{ label: 'First right', correct: true }, { label: 'Second right', correct: true }, { label: 'Wrong', correct: false }] })
  byId('QA-003').prompt = `A long question. ${'It keeps going and going. '.repeat(14)}The end.`
  byId('CT-001').prompt = 'What does this print?\n```python\nprint(len("abc") < 5)\n```'

  // The four templates the backend serves (QuestionBankService.TEMPLATES): ten questions is the norm.
  const templates = [
    { id: 'skill-check', name: 'Skill check', description: '10 questions in 20 minutes: a quick look at aptitude and the technical skills the job asks for.', durationMinutes: 20, passPercent: 50, negativeMarking: 0.25,
      composition: [{ topic: 'Quantitative Aptitude', count: 3 }, { topic: 'Logical Reasoning', count: 2 }, { topic: 'Verbal Ability', count: 1 }, { topic: 'Coding & Technical', count: 4 }] },
    { id: 'technical-skill-check', name: 'Technical skill check', description: '10 coding and technical questions in 15 minutes.', durationMinutes: 15, passPercent: 50, negativeMarking: 0.25,
      composition: [{ topic: 'Coding & Technical', count: 10 }] },
    { id: 'aptitude-check', name: 'Aptitude check', description: '10 aptitude questions in 12 minutes.', durationMinutes: 12, passPercent: 50, negativeMarking: 0.25,
      composition: [{ topic: 'Quantitative Aptitude', count: 5 }, { topic: 'Logical Reasoning', count: 4 }, { topic: 'Verbal Ability', count: 1 }] },
    { id: 'extended-assessment', name: 'Extended assessment', description: '20 questions in 35 minutes for a fuller picture.', durationMinutes: 35, passPercent: 55, negativeMarking: 0.25,
      composition: [{ topic: 'Quantitative Aptitude', count: 6 }, { topic: 'Logical Reasoning', count: 5 }, { topic: 'Verbal Ability', count: 2 }, { topic: 'Coding & Technical', count: 7 }] },
  ]
  return { questions, templates }
}

/** A repeatable stand-in for Math.random. */
export const seeded = (seed = 1) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
