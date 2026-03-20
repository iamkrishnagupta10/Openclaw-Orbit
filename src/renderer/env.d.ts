import type { OpenClawUIAPI } from '../preload/index'

declare module '*.mp3' {
  const src: string
  export default src
}

declare global {
  interface Window {
    clui: OpenClawUIAPI
    openclawUI: OpenClawUIAPI
  }
}
