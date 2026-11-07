import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'

// findBy*/waitFor give up after 1 s by default. On a busy machine (for example while the backend tests run) that is
// too tight and makes otherwise correct tests fail at random, so allow a more generous wait. A passing test is not slower.
configure({ asyncUtilTimeout: 4000 })

// jsdom has no ResizeObserver; Recharts' ResponsiveContainer needs one.
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
}

// jsdom has no blob URL support; components that preview files need these.
if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:mock-url'
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => {}
