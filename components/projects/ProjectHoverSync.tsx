'use client'

import type { ReactNode } from 'react'
import { projectStore } from './store'

/** Hovering or focusing a project card swings its hologram screen to the front of the 3D carousel. */
export function ProjectHoverSync({ index, id, children }: { index: number; id?: string; children: ReactNode }) {
  const enter = () => projectStore.set({ active: index, hovered: index })
  const leave = () => {
    if (projectStore.get().hovered === index) projectStore.set({ hovered: null })
  }
  return (
    <div id={id} className="h-full scroll-mt-28 rounded-2xl" onPointerEnter={enter} onPointerLeave={leave} onFocus={enter} onBlur={leave}>
      {children}
    </div>
  )
}
