export type Gesture = 'Interact' | 'Cast' | 'Open'

/** Bridge from the scene (where the avatar lives) to DOM-side interaction code. */
export const avatarActions = {
  gesture: null as null | ((name: Gesture, face?: [number, number]) => Promise<void>)
}

/** Play a gesture facing `face` (x, z); resolves at the moment of contact (button press, cast, lid open). */
export function gesture(name: Gesture, face?: [number, number]) {
  return avatarActions.gesture?.(name, face) ?? Promise.resolve()
}
