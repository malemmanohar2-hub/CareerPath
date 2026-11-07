import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import TagInput from './TagInput'

function Harness({ initial = [], max }) {
  const [tags, setTags] = useState(initial)
  return (<><TagInput label="Skills" value={tags} onChange={setTags} max={max} /><output data-testid="out">{tags.join('|')}</output></>)
}

describe('TagInput', () => {
  it('adds a tag on Enter and on comma, trimming and collapsing spaces', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.type(screen.getByLabelText('Skills'), '  Spring   Boot {Enter}')
    await user.type(screen.getByLabelText('Skills'), 'Java,')
    expect(screen.getByTestId('out')).toHaveTextContent('Spring Boot|Java')
  })

  it('ignores duplicates regardless of case', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['Java']} />)
    await user.type(screen.getByLabelText('Skills'), 'java{Enter}')
    expect(screen.getByTestId('out')).toHaveTextContent(/^Java$/)
  })

  it('rejects unsupported characters with a message', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.type(screen.getByLabelText('Skills'), '<b>x</b>{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/letters, numbers/)
    expect(screen.getByTestId('out')).toHaveTextContent(/^$/)
  })

  it('removes a tag with its button and with Backspace on an empty box', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['A', 'B', 'C']} />)
    await user.click(screen.getByRole('button', { name: 'Remove B' }))
    expect(screen.getByTestId('out')).toHaveTextContent('A|C')
    await user.click(screen.getByLabelText('Skills'))
    await user.keyboard('{Backspace}')
    expect(screen.getByTestId('out')).toHaveTextContent(/^A$/)
  })

  it('enforces the maximum number of tags', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['A', 'B']} max={2} />)
    await user.type(screen.getByLabelText('Skills'), 'C{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('At most 2')
    expect(screen.getByTestId('out')).toHaveTextContent('A|B')
  })
})
