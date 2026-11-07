import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Projects from './Projects'

const h = vi.hoisted(() => ({
  list: [],
  added: [],
  deleted: [],
}))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/studentService', () => ({
  studentService: {
    projects: async () => [...h.list],
    addProject: async (body) => { h.added.push(body); return { id: 99, ...body } },
    updateProject: async () => ({}),
    deleteProject: async (id) => { h.deleted.push(id) },
  },
}))

const project = {
  id: 1, title: 'Campus App', description: 'A useful app.', techStack: 'Java, Spring Boot, MySQL', contribution: 'Built the API',
  githubUrl: 'https://github.com/asha/app', liveUrl: 'https://app.example.com', startDate: null, endDate: null,
}

describe('Projects page', () => {
  beforeEach(() => { h.list = []; h.added.length = 0; h.deleted.length = 0 })

  it('shows an empty state when there are no projects', async () => {
    render(<Projects />)
    expect(await screen.findByText('No projects yet')).toBeInTheDocument()
  })

  it('lists projects with tech badges and safe external links', async () => {
    h.list = [project]
    render(<Projects />)
    expect(await screen.findByText('Campus App')).toBeInTheDocument()
    expect(screen.getByText('Spring Boot')).toBeInTheDocument()
    const repo = screen.getByRole('link', { name: /Repository/ })
    expect(repo).toHaveAttribute('href', 'https://github.com/asha/app')
    expect(repo).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(repo).toHaveAttribute('target', '_blank')
  })

  it('validates the add-project form before calling the server', async () => {
    const user = userEvent.setup()
    render(<Projects />)
    await screen.findByText('No projects yet')
    await user.click(screen.getAllByRole('button', { name: /Add project/ })[0])
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Title is required')).toBeInTheDocument()
    expect(within(dialog).getByText('Description is required')).toBeInTheDocument()
    expect(within(dialog).getByText('List at least one technology')).toBeInTheDocument()
    expect(h.added).toHaveLength(0)
  })

  it('rejects non-http links and html in text fields', async () => {
    const user = userEvent.setup()
    render(<Projects />)
    await screen.findByText('No projects yet')
    await user.click(screen.getAllByRole('button', { name: /Add project/ })[0])
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Project title'), '<b>x</b>')
    await user.type(within(dialog).getByLabelText('Description'), 'ok')
    await user.type(within(dialog).getByLabelText('Technologies used'), 'Java')
    await user.type(within(dialog).getByLabelText('GitHub repository URL (optional)'), 'javascript:alert(1)')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findAllByText(/Must not contain|Must start with/)).not.toHaveLength(0)
    expect(h.added).toHaveLength(0)
  })

  it('submits a valid project with trimmed, null-cleaned values', async () => {
    const user = userEvent.setup()
    render(<Projects />)
    await screen.findByText('No projects yet')
    await user.click(screen.getAllByRole('button', { name: /Add project/ })[0])
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Project title'), '  Portfolio  ')
    await user.type(within(dialog).getByLabelText('Description'), 'Personal site')
    await user.type(within(dialog).getByLabelText('Technologies used'), 'React, Tailwind')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.added).toHaveLength(1))
    expect(h.added[0]).toMatchObject({ title: 'Portfolio', description: 'Personal site', techStack: 'React, Tailwind',
      contribution: null, githubUrl: null, liveUrl: null, startDate: null, endDate: null })
  })

  it('asks for confirmation before deleting', async () => {
    h.list = [project]
    const user = userEvent.setup()
    render(<Projects />)
    await user.click(await screen.findByRole('button', { name: 'Delete Campus App' }))
    const dialog = await screen.findByRole('dialog')
    expect(h.deleted).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(h.deleted).toEqual([1]))
  })
})
