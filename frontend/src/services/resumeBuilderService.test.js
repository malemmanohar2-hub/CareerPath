import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }))
vi.mock('./api', () => ({ default: h }))

import { resumeBuilderService as svc } from './resumeBuilderService'

beforeEach(() => { h.get.mockReset().mockResolvedValue({ data: 'g' }); h.put.mockReset().mockResolvedValue({ data: 'p' }); h.post.mockReset().mockResolvedValue({ data: 'x' }) })

describe('resumeBuilderService', () => {
  it('reads and saves the draft', async () => {
    expect(await svc.get()).toBe('g')
    expect(h.get).toHaveBeenCalledWith('/students/resume-builder')
    expect(await svc.save({ summary: 'a' })).toBe('p')
    expect(h.put).toHaveBeenCalledWith('/students/resume-builder', { summary: 'a' })
  })

  it('prefills and publishes', async () => {
    await svc.prefill()
    expect(h.post).toHaveBeenLastCalledWith('/students/resume-builder/prefill')
    await svc.publish()
    expect(h.post.mock.calls.at(-1)[0]).toBe('/students/resume-builder/publish')
  })

  it('sends improve requests in the contract shape, with a job id as a number or null and a longer timeout', async () => {
    await svc.improve({ kind: 'bullet', text: 'did stuff', context: 'Backend intern', jobId: '3' })
    expect(h.post).toHaveBeenLastCalledWith('/students/resume-builder/improve', { kind: 'bullet', text: 'did stuff', context: 'Backend intern', jobId: 3 }, { timeout: 60000 })
    await svc.improve({ kind: 'summary', text: 'x' })
    expect(h.post.mock.calls.at(-1)[1]).toEqual({ kind: 'summary', text: 'x', jobId: null })
  })

  it('reviews the saved draft, with or without a job', async () => {
    await svc.review('7')
    expect(h.post).toHaveBeenLastCalledWith('/students/resume-builder/review', { jobId: 7 }, { timeout: 60000 })
    await svc.review(null)
    expect(h.post.mock.calls.at(-1)[1]).toEqual({ jobId: null })
    await svc.review('')
    expect(h.post.mock.calls.at(-1)[1]).toEqual({ jobId: null })
  })
})
